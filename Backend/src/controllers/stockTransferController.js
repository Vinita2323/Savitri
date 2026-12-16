/**
 * An admin gives stock from the admin's own store to an associated seller, and can take it back.
 *
 * Sending takes the stock out of the admin's store and waits for the seller. Only when the seller accepts does it reach their
 * catalogue, as an ordinary SellerPurchase (supplier = the admin), so it shows in the seller's Stock Purchases, the admin's
 * "Associated Seller Purchases" and the Super Admin's "Seller Purchases". A product the seller does not have yet is created as a
 * Draft: the seller checks the price and publishes it. A rejected transfer returns the stock to the admin.
 */
import crypto from 'crypto';
import mongoose from 'mongoose';
import Product from '../models/Product.model.js';
import Seller from '../models/Seller.model.js';
import SellerPurchase from '../models/SellerPurchase.model.js';
import StockMovement from '../models/StockMovement.model.js';
import StockTransfer from '../models/StockTransfer.model.js';
import { productEligible } from './adminPurchaseController.js';
import { scopedSellerIds } from './sellerPurchaseController.js';
import { invalidateProductsCache } from './productController.js';
import { emitToRoom } from '../socket/socket.js';

const fail = (res, status, message) => res.status(status).json({ success: false, message });
const isId = (v) => mongoose.Types.ObjectId.isValid(String(v || ''));
const round2 = (n) => Number(Number(n).toFixed(2));
class TransferError extends Error {}

const notify = (sellerId, adminId) => {
  invalidateProductsCache();
  emitToRoom('finance', 'purchase:changed', {});
  emitToRoom(`seller:${String(sellerId)}`, 'purchase:changed', {});
  emitToRoom(`admin:${String(adminId)}`, 'purchase:changed', {});
};

/** Change a product (or variant) stock once for this key. A decrease never goes below zero. Returns the product after, or null. */
const moveStock = (id, variantSku, delta, key) => {
  const filter = { _id: id, stockRefs: { $ne: key } };
  if (variantSku) filter.variants = { $elemMatch: { sku: variantSku, ...(delta < 0 ? { stock: { $gte: -delta } } : {}) } };
  if (delta < 0) filter.stock = { $gte: -delta };
  const inc = variantSku ? { 'variants.$.stock': delta, stock: delta } : { stock: delta };
  return Product.findOneAndUpdate(filter, { $inc: inc, $push: { stockRefs: { $each: [key], $slice: -500 } } }, { new: true, projection: { stock: 1, variants: 1, status: 1 } });
};
const stockOf = (doc, variantSku) => Number((variantSku ? doc.variants.find((v) => v.sku === variantSku)?.stock : doc.stock) ?? 0);

const logMovement = async (req, admin, variantSku, type, change, after, transferId, unitPrice, refKey, note) => {
  try {
    const next = stockOf(after, variantSku);
    await StockMovement.create({
      refKey, product: admin._id, productName: admin.name, sku: variantSku || admin.sku || '', variantSku,
      owner: admin.ownerAdminId ? { kind: 'ADMIN', adminId: admin.ownerAdminId } : { kind: 'PLATFORM', adminId: null },
      type, change, previousStock: next - change, newStock: next, referenceType: 'STOCK_TRANSFER', referenceId: transferId,
      unitCostPaise: Math.round(unitPrice * 100), note, actor: { id: req.user.id, name: req.user.name || '', role: String(req.user.role || '') },
    });
  } catch (err) {
    console.error('[StockTransfer] could not record the movement', transferId, err.message);
  }
};

/** The seller's product that receives the stock; made as a Draft copy when the seller has none. */
const sellerProductFor = async (admin, seller, variantSku, unitPrice) => {
  let mine = await Product.findOne({ sellerId: seller._id, sourceProductId: admin._id });
  if (!mine && admin.sku) mine = await Product.findOne({ sellerId: seller._id, sku: admin.sku });
  if (mine) {
    const variants = (mine.variants || []).filter((v) => v && v.active !== false);
    const hasVariants = Boolean(mine.hasVariants && variants.length);
    if (variantSku ? !variants.some((v) => v.sku === variantSku) : hasVariants) {
      throw new TransferError(`The seller's product "${mine.name}" has different variants. The stock could not be given.`);
    }
    return mine;
  }
  const copy = {};
  ['name', 'category', 'subCategory', 'brand', 'unitValue', 'unitType', 'unit', 'description', 'mainImage', 'galleryImages', 'taxRate', 'hsnCode', 'mrp', 'salePrice', 'sku', 'barcode', 'weight', 'isReturnable', 'returnWindow', 'returnPolicy', 'hasVariants', 'variantOptions']
    .forEach((k) => { if (admin[k] !== undefined) copy[k] = admin[k]; });
  return Product.create({
    ...copy,
    variants: (admin.variants || []).map((v) => ({ ...v, _id: undefined, stock: 0 })),
    stock: 0, purchasePrice: unitPrice, sellerId: seller._id, seller: seller.businessName || seller.ownerName || '',
    sourceProductId: admin._id, homeSections: [], status: 'Draft', isPublished: false, listingStatus: 'inactive',
  });
};

/** Put held stock back into the admin's store. `key` makes it happen once. */
const returnToAdmin = async (req, t, note) => {
  const admin = await Product.findById(t.adminProduct).lean();
  if (!admin) return false;
  const key = `${t.transferId}:back`;
  const after = await moveStock(admin._id, t.variantSku, t.quantity, key);
  if (after) await logMovement(req, admin, t.variantSku, 'TRANSFER_BACK', t.quantity, after, t.transferId, t.unitPrice, key, note);
  return Boolean(after) || Boolean(await Product.exists({ _id: admin._id, stockRefs: key }));
};

/** Undo one stock change and forget its keys, so the same step can be tried again. */
const undoStep = async (productId, variantSku, delta, key) => {
  await moveStock(productId, variantSku, -delta, `${key}-undo`);
  await Product.updateOne({ _id: productId }, { $pull: { stockRefs: { $in: [key, `${key}-undo`] } } });
};

/** Change the status only if it is still `from`: of two requests at once, one gets null. */
const claim = (filter, from, to, extra = {}) => StockTransfer.findOneAndUpdate({ ...filter, status: from }, { $set: { status: to, ...extra } }, { new: true });

/** Stock given before sellers had to accept exists only as a purchase: list it as an accepted transfer. */
const adoptOld = async (filter) => {
  const old = await SellerPurchase.find({ fromAdminId: { $ne: null }, ...filter }).lean();
  if (!old.length) return;
  const known = new Set(await StockTransfer.find({ transferId: { $in: old.map((p) => p.purchaseId) } }).distinct('transferId'));
  const missing = old.filter((p) => !known.has(p.purchaseId));
  if (!missing.length) return;
  await StockTransfer.insertMany(missing.map((p) => ({
    transferId: p.purchaseId, adminId: p.fromAdminId, adminName: String(p.supplierName || '').replace(/ \(Admin\)$/, ''), sellerId: p.sellerId,
    adminProduct: p.fromAdminProduct, variantSku: p.fromAdminVariantSku || '', variantTitle: p.variantTitle, productName: p.productName, sku: p.sku,
    quantity: p.quantity, unitPrice: p.unitPrice, status: p.status === 'CANCELLED' ? 'TAKEN_BACK' : 'ACCEPTED', sellerProduct: p.product,
    decidedAt: p.createdAt, createdAt: p.createdAt,
  })), { ordered: false }).catch((e) => { if (e?.code !== 11000) throw e; });
};

const shape = (r) => ({
  id: String(r._id), transferId: r.transferId, adminName: r.adminName, sellerName: r.sellerId?.businessName || r.sellerId?.ownerName || '',
  productName: r.productName, sku: r.sku, image: r.image, variantTitle: r.variantTitle, quantity: r.quantity, unitPrice: r.unitPrice,
  amount: round2(r.quantity * r.unitPrice), date: r.createdAt, decidedAt: r.decidedAt, status: r.status, rejectReason: r.rejectReason,
  published: Boolean(r.sellerProduct && r.sellerProduct.isPublished !== false && r.sellerProduct.status === 'Published'),
});

// ───────────────────────── admin ─────────────────────────

export const createTransfer = async (req, res) => {
  try {
    const b = req.body || {};
    const quantity = Number(b.quantity);
    const unitPrice = Number(b.unitPrice);
    const key = String(b.idempotencyKey || '').slice(0, 80);
    if (!isId(b.productId)) return fail(res, 400, 'Choose a product.');
    if (!isId(b.sellerId)) return fail(res, 400, 'Choose a seller.');
    if (!Number.isInteger(quantity) || quantity < 1 || quantity > 1000000) return fail(res, 400, 'Quantity must be a whole number of at least 1.');
    if (!Number.isFinite(unitPrice) || unitPrice < 0 || unitPrice > 10000000) return fail(res, 400, 'Enter the price per unit (0 or more).');
    if (!key) return fail(res, 400, 'The request is incomplete. Please reload the page.');

    const admin = await Product.findById(b.productId).lean();
    if (!(await productEligible(req, admin))) return fail(res, 404, 'This product is not part of your store.');
    const allowed = await scopedSellerIds(req.scope);
    if (allowed && !allowed.some((x) => String(x) === String(b.sellerId))) return fail(res, 404, 'Seller not found.');
    const seller = await Seller.findById(b.sellerId).select('businessName ownerName').lean();
    if (!seller) return fail(res, 404, 'Seller not found.');

    const active = (admin.variants || []).filter((v) => v && v.active !== false);
    let variant = null;
    if (admin.hasVariants && active.length) {
      variant = active.find((v) => v.sku && v.sku === String(b.variantSku || ''));
      if (!variant) return fail(res, 400, 'Choose which variant to give.');
    }
    const variantSku = variant ? variant.sku : '';

    // the same request sent twice gets the same id, so it can never move stock twice
    const transferId = `TRF-${crypto.createHash('sha1').update(`${req.user.id}:${key}`).digest('hex').slice(0, 14).toUpperCase()}`;
    const earlier = await StockTransfer.findOne({ transferId });
    if (earlier) return res.json({ success: true, duplicate: true, message: 'This was already sent.', transfer: earlier });

    const adminAfter = await moveStock(admin._id, variantSku, -quantity, `${transferId}:out`);
    if (!adminAfter) return fail(res, 409, 'You do not have that much stock of this product.');

    let transfer;
    try {
      transfer = await StockTransfer.create({
        transferId, adminId: req.user.id, adminName: req.user.name || 'Admin', sellerId: seller._id, adminProduct: admin._id,
        variantSku, variantTitle: variant ? String(variant.title || '') : '', productName: admin.name, sku: variantSku || admin.sku || '',
        image: admin.mainImage || '', quantity, unitPrice: round2(unitPrice),
      });
    } catch (err) {
      await undoStep(admin._id, variantSku, -quantity, `${transferId}:out`);
      throw err;
    }

    const sellerName = seller.businessName || seller.ownerName || 'seller';
    await logMovement(req, admin, variantSku, 'TRANSFER_OUT', -quantity, adminAfter, transferId, unitPrice, `${transferId}:out`, `Sent to ${sellerName}`);
    notify(seller._id, req.user.id);
    return res.status(201).json({ success: true, message: `${quantity} unit(s) sent to ${sellerName}. Waiting for them to accept.`, transfer });
  } catch (err) {
    console.error('[StockTransfer] create', err);
    return fail(res, 500, 'Could not give the stock. Please try again.');
  }
};

export const listTransfers = async (req, res) => {
  try {
    await adoptOld({ fromAdminId: req.user.id });
    const rows = await StockTransfer.find({ adminId: req.user.id }).sort({ createdAt: -1 }).limit(200)
      .populate('sellerId', 'businessName ownerName').populate('sellerProduct', 'status isPublished').lean();
    return res.json({ success: true, transfers: rows.map(shape) });
  } catch (err) {
    console.error('[StockTransfer] list', err);
    return fail(res, 500, 'Could not load the stock given to sellers.');
  }
};

/** Take the stock back: any time before the seller accepts; afterwards only while the seller still has all of it. */
export const cancelTransfer = async (req, res) => {
  try {
    if (!isId(req.params.id)) return fail(res, 404, 'Record not found.');
    const mine = { _id: req.params.id, adminId: req.user.id };
    if (!(await StockTransfer.exists(mine))) return fail(res, 404, 'Record not found.');

    const waiting = await claim(mine, 'PENDING', 'TAKEN_BACK', { decidedAt: new Date() });
    if (waiting) {
      if (!(await returnToAdmin(req, waiting, 'Taken back before the seller accepted'))) {
        await StockTransfer.updateOne({ _id: waiting._id }, { $set: { status: 'PENDING', decidedAt: null } });
        return fail(res, 409, 'Your product no longer exists, so the stock can not be taken back.');
      }
      notify(waiting.sellerId, req.user.id);
      return res.json({ success: true, message: 'Stock taken back.' });
    }

    const t = await claim(mine, 'ACCEPTED', 'TAKING');
    if (!t) return fail(res, 409, 'This can not be taken back.');
    const reopen = () => StockTransfer.updateOne({ _id: t._id }, { $set: { status: 'ACCEPTED' } });
    if (!(await Product.exists({ _id: t.adminProduct }))) { await reopen(); return fail(res, 409, 'Your product no longer exists, so the stock can not be taken back.'); }
    const taken = await moveStock(t.sellerProduct, t.variantSku, -t.quantity, `${t.transferId}:back-seller`);
    if (!taken) { await reopen(); return fail(res, 409, 'The seller has already sold or removed part of this stock, so it can not be taken back.'); }
    await returnToAdmin(req, t, 'Taken back from the seller');
    await SellerPurchase.updateOne({ purchaseId: t.transferId }, { $set: { status: 'CANCELLED', cancelledAt: new Date(), cancelReason: 'Taken back by the admin' } });
    await StockTransfer.updateOne({ _id: t._id }, { $set: { status: 'TAKEN_BACK', decidedAt: new Date() } });
    notify(t.sellerId, req.user.id);
    return res.json({ success: true, message: 'Stock taken back.' });
  } catch (err) {
    console.error('[StockTransfer] cancel', err);
    return fail(res, 500, 'Could not take the stock back. Please try again.');
  }
};

// ───────────────────────── seller ─────────────────────────

export const listIncoming = async (req, res) => {
  try {
    await adoptOld({ sellerId: req.user.id });
    const rows = await StockTransfer.find({ sellerId: req.user.id }).sort({ createdAt: -1 }).limit(200).populate('sellerProduct', 'status isPublished').lean();
    return res.json({ success: true, pending: rows.filter((r) => r.status === 'PENDING').length, transfers: rows.map(shape) });
  } catch (err) {
    console.error('[StockTransfer] incoming', err);
    return fail(res, 500, 'Could not load the stock from your admin.');
  }
};

export const acceptTransfer = async (req, res) => {
  try {
    if (!isId(req.params.id)) return fail(res, 404, 'Record not found.');
    const t = await claim({ _id: req.params.id, sellerId: req.user.id }, 'PENDING', 'ACCEPTING');
    if (!t) return fail(res, 409, 'This is no longer waiting. Please refresh the page.');

    let added = null;
    let target;
    try {
      const admin = await Product.findById(t.adminProduct).lean();
      const seller = await Seller.findById(t.sellerId).select('businessName ownerName').lean();
      if (!admin || !seller) throw new TransferError('This product is no longer available from your admin. You can reject it.');
      target = await sellerProductFor(admin, seller, t.variantSku, t.unitPrice);
      added = await moveStock(target._id, t.variantSku, t.quantity, `${t.transferId}:in`);
      if (!added) throw new TransferError('Your stock could not be updated.');
      if (added.status === 'Published') await Product.updateOne({ _id: target._id }, { $set: { listingStatus: 'active' } });
      const newStock = stockOf(added, t.variantSku);
      await SellerPurchase.create({
        purchaseId: t.transferId, sellerId: t.sellerId, product: target._id, productName: target.name, sku: t.variantSku || target.sku || '',
        variantSku: t.variantSku, variantTitle: t.variantTitle, category: target.category || '', unit: target.unit || '',
        quantity: t.quantity, unitPrice: t.unitPrice, totalAmount: round2(t.quantity * t.unitPrice),
        supplierName: `${t.adminName} (Admin)`.slice(0, 120), notes: 'Stock given by your admin', purchaseDate: new Date(),
        stockUpdated: true, previousStock: newStock - t.quantity, newStock, status: 'RECORDED',
        fromAdminId: t.adminId, fromAdminProduct: t.adminProduct, fromAdminVariantSku: t.variantSku,
      });
    } catch (err) {
      if (added) await undoStep(added._id, t.variantSku, t.quantity, `${t.transferId}:in`).catch(() => {});
      await StockTransfer.updateOne({ _id: t._id }, { $set: { status: 'PENDING' } });
      if (err instanceof TransferError) return fail(res, 409, err.message);
      throw err;
    }

    await StockTransfer.updateOne({ _id: t._id }, { $set: { status: 'ACCEPTED', sellerProduct: target._id, decidedAt: new Date() } });
    notify(t.sellerId, t.adminId);
    return res.json({ success: true, message: `Accepted. "${target.name}" is now in your product list.`, productId: String(target._id) });
  } catch (err) {
    console.error('[StockTransfer] accept', err);
    return fail(res, 500, 'Could not accept the stock. Please try again.');
  }
};

export const rejectTransfer = async (req, res) => {
  try {
    if (!isId(req.params.id)) return fail(res, 404, 'Record not found.');
    const reason = String(req.body?.reason || '').trim().slice(0, 300);
    const t = await claim({ _id: req.params.id, sellerId: req.user.id }, 'PENDING', 'REJECTED', { decidedAt: new Date(), rejectReason: reason });
    if (!t) return fail(res, 409, 'This is no longer waiting. Please refresh the page.');
    await returnToAdmin(req, t, 'Rejected by the seller');
    notify(t.sellerId, t.adminId);
    return res.json({ success: true, message: 'Rejected. The stock has gone back to your admin.' });
  } catch (err) {
    console.error('[StockTransfer] reject', err);
    return fail(res, 500, 'Could not reject the stock. Please try again.');
  }
};
