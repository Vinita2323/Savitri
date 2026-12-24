import mongoose from 'mongoose';
import fs from 'fs';
import { MAX_VENDOR_DOCS, removeVendorDoc, saveVendorDoc, vendorDocPath } from '../utils/vendorDocuments.js';
import Vendor, { VENDOR_DOC_TYPES, VENDOR_TYPES } from '../models/Vendor.model.js';
import AdminPurchase from '../models/AdminPurchase.model.js';
import { newCode } from '../services/payrollSalary.js';

const fail = (res, status, message) => res.status(status).json({ success: false, message });
const isId = (v) => mongoose.Types.ObjectId.isValid(String(v || ''));
const esc = (s) => String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const isSuper = (req) => String(req.user?.role || '').replace(/-/g, '_') === 'super_admin';
const squash = (v, max) => String(v ?? '').trim().replace(/\s+/g, ' ').slice(0, max);
export const nameKey = (n) => squash(n, 120).toLowerCase();
const actorOf = (req) => ({ id: req.user?.id || null, name: req.user?.name || req.user?.email || '', role: String(req.user?.role || '') });

let ready = null;
const ensureIndexes = () => { if (!ready) ready = Vendor.createIndexes().catch((e) => { ready = null; throw e; }); return ready; };

const scopeBrand = (req) => (req.scope && !req.scope.isAll ? String(req.scope.brandId || '') : '');
/** Vendors a request may see: its own brand's and the ones shared by every brand. Consolidated scope sees all. */
export const vendorFilter = (req) => {
  const b = scopeBrand(req);
  return b ? { brandId: { $in: [b, ''] } } : {};
};
/** The purchases whose totals belong on a vendor: Super Admin counts every admin's, an admin only their own. */
const purchaseFilter = (req) => {
  const f = { status: 'RECORDED' };
  if (!isSuper(req)) f.adminId = new mongoose.Types.ObjectId(String(req.user.id));
  const b = scopeBrand(req);
  if (b) f.brandId = { $in: [b, '', null] };
  return f;
};

const shape = (v, stats) => ({
  id: String(v._id), vendorCode: v.vendorCode, name: v.name, brandId: v.brandId || '', vendorType: v.vendorType, category: v.category || '',
  isImportant: Boolean(v.isImportant), status: v.status, contactPerson: v.contactPerson || '', phone: v.phone || '', altPhone: v.altPhone || '',
  email: v.email || '', website: v.website || '', address: v.address || '', city: v.city || '', state: v.state || '', pincode: v.pincode || '',
  gstin: v.gstin || '', pan: v.pan || '', bank: { accountName: v.bank?.accountName || '', accountNumber: v.bank?.accountNumber || '', ifsc: v.bank?.ifsc || '', bankName: v.bank?.bankName || '', branch: v.bank?.branch || '', upi: v.bank?.upi || '' },
  paymentTerms: v.paymentTerms || '', creditDays: v.creditDays || 0, creditLimitPaise: v.creditLimitPaise || 0, rating: v.rating || 0, notes: v.notes || '',
  documents: (v.documents || []).map((d) => ({ id: String(d._id), type: d.type, name: d.name, mime: d.mime, size: d.size, uploadedBy: d.uploadedBy || '', uploadedAt: d.uploadedAt })),
  createdBy: v.createdBy?.name || '', createdAt: v.createdAt, updatedAt: v.updatedAt,
  stats: stats || { purchases: 0, totalPaise: 0, paidPaise: 0, duePaise: 0, lastPurchaseAt: null },
});

const statsMap = async (req, keys) => {
  const rows = await AdminPurchase.aggregate([
    { $match: purchaseFilter(req) },
    { $group: { _id: { $toLower: { $trim: { input: '$supplierName' } } }, purchases: { $sum: 1 }, total: { $sum: '$finalPaise' }, paid: { $sum: '$paidPaise' }, last: { $max: '$purchaseDate' } } },
    ...(keys ? [{ $match: { _id: { $in: keys } } }] : []),
  ]);
  return new Map(rows.map((r) => [r._id, { purchases: r.purchases, totalPaise: r.total, paidPaise: r.paid, duePaise: Math.max(0, r.total - r.paid), lastPurchaseAt: r.last }]));
};

/** Validate the body; returns { error } or { doc }. */
const readBody = (b = {}) => {
  const name = squash(b.name, 120);
  if (!name) return { error: 'Enter the vendor name.' };
  const phone = squash(b.phone, 20);
  if (phone && !/^[0-9+\-\s()]{6,20}$/.test(phone)) return { error: 'Enter a valid phone number.' };
  const altPhone = squash(b.altPhone, 20);
  if (altPhone && !/^[0-9+\-\s()]{6,20}$/.test(altPhone)) return { error: 'Enter a valid alternate phone number.' };
  const email = squash(b.email, 120).toLowerCase();
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return { error: 'Enter a valid email address.' };
  const gstin = squash(b.gstin, 15).toUpperCase();
  if (gstin && !/^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/.test(gstin)) return { error: 'GSTIN looks wrong. It has 15 letters and digits, like 07ABCDE1234F1Z5.' };
  const pan = squash(b.pan, 10).toUpperCase();
  if (pan && !/^[A-Z]{5}[0-9]{4}[A-Z]$/.test(pan)) return { error: 'PAN looks wrong. It should look like ABCDE1234F.' };
  const ifsc = squash(b.bank?.ifsc, 11).toUpperCase();
  if (ifsc && !/^[A-Z]{4}0[A-Z0-9]{6}$/.test(ifsc)) return { error: 'IFSC looks wrong. It should look like SBIN0001234.' };
  const pin = squash(b.pincode, 10);
  if (pin && !/^[0-9]{4,10}$/.test(pin)) return { error: 'Enter a valid pincode.' };
  const credit = b.creditLimit === '' || b.creditLimit == null ? 0 : Number(b.creditLimit);
  if (!Number.isFinite(credit) || credit < 0) return { error: 'Credit limit must be a positive amount.' };
  const rating = Math.min(5, Math.max(0, Math.round(Number(b.rating) || 0)));
  return {
    doc: {
      name, nameKey: nameKey(name),
      vendorType: VENDOR_TYPES.includes(b.vendorType) ? b.vendorType : 'Supplier',
      category: squash(b.category, 80), isImportant: Boolean(b.isImportant),
      status: String(b.status || 'ACTIVE').toUpperCase() === 'INACTIVE' ? 'INACTIVE' : 'ACTIVE',
      contactPerson: squash(b.contactPerson, 100), phone, altPhone, email, website: squash(b.website, 160),
      address: squash(b.address, 250), city: squash(b.city, 80), state: squash(b.state, 80), pincode: pin, gstin, pan,
      bank: { accountName: squash(b.bank?.accountName, 100), accountNumber: squash(b.bank?.accountNumber, 30), ifsc, bankName: squash(b.bank?.bankName, 100), branch: squash(b.bank?.branch, 100), upi: squash(b.bank?.upi, 80) },
      paymentTerms: squash(b.paymentTerms, 120), creditDays: Math.min(365, Math.max(0, Math.round(Number(b.creditDays) || 0))),
      creditLimitPaise: Math.round(credit * 100), rating, notes: String(b.notes || '').trim().slice(0, 1000),
    },
  };
};

export const listVendors = async (req, res) => {
  try {
    await ensureIndexes();
    const q = req.query || {};
    const f = { ...vendorFilter(req) };
    if (q.status === 'ACTIVE' || q.status === 'INACTIVE') f.status = q.status;
    if (q.important === '1') f.isImportant = true;
    if (q.type && VENDOR_TYPES.includes(q.type)) f.vendorType = q.type;
    const s = squash(q.search, 80);
    if (s) { const rx = new RegExp(esc(s), 'i'); f.$and = [{ $or: [{ name: rx }, { vendorCode: rx }, { phone: rx }, { contactPerson: rx }, { category: rx }, { city: rx }, { gstin: rx }] }]; }
    const [rows, stats, all] = await Promise.all([
      Vendor.find(f).sort({ isImportant: -1, name: 1 }).limit(500).lean(),
      statsMap(req),
      Vendor.find(vendorFilter(req)).select('status isImportant').lean(),
    ]);
    const vendors = rows.map((v) => shape(v, stats.get(v.nameKey)));
    if (q.sort === 'spend') vendors.sort((a, b) => b.stats.totalPaise - a.stats.totalPaise);
    else if (q.sort === 'due') vendors.sort((a, b) => b.stats.duePaise - a.stats.duePaise);
    const summary = {
      total: all.length, active: all.filter((v) => v.status === 'ACTIVE').length, important: all.filter((v) => v.isImportant).length,
      duePaise: vendors.reduce((n, v) => n + v.stats.duePaise, 0),
    };
    return res.json({ success: true, vendors, summary, types: VENDOR_TYPES });
  } catch (err) {
    console.error('[Vendor] list', err);
    return fail(res, 500, 'Could not load the vendors.');
  }
};

export const getVendor = async (req, res) => {
  try {
    if (!isId(req.params.id)) return fail(res, 404, 'Vendor not found.');
    const v = await Vendor.findOne({ _id: req.params.id, ...vendorFilter(req) }).lean();
    if (!v) return fail(res, 404, 'Vendor not found.');
    const [stats, recent] = await Promise.all([
      statsMap(req, [v.nameKey]),
      AdminPurchase.find({ ...purchaseFilter(req), supplierName: new RegExp(`^\\s*${esc(v.name).replace(/\s+/g, '\\s+')}\\s*$`, 'i') })
        .sort({ purchaseDate: -1 }).limit(15)
        .select('purchaseId purchaseDate invoiceNumber finalPaise paidPaise paymentStatus purchaseHeadName').lean(),
    ]);
    return res.json({
      success: true,
      vendor: shape(v, stats.get(v.nameKey)),
      purchases: recent.map((p) => ({ id: String(p._id), purchaseId: p.purchaseId, date: p.purchaseDate, invoiceNumber: p.invoiceNumber || '', totalPaise: p.finalPaise || 0, paidPaise: p.paidPaise || 0, paymentStatus: p.paymentStatus, head: p.purchaseHeadName || '' })),
    });
  } catch (err) {
    console.error('[Vendor] get', err);
    return fail(res, 500, 'Could not load the vendor.');
  }
};

export const createVendor = async (req, res) => {
  try {
    await ensureIndexes();
    const r = readBody(req.body);
    if (r.error) return fail(res, 400, r.error);
    const brandId = scopeBrand(req);
    if (await Vendor.exists({ nameKey: r.doc.nameKey, brandId: { $in: brandId ? [brandId, ''] : [''] } })) return fail(res, 409, `A vendor named "${r.doc.name}" is already in your list.`);
    const v = await Vendor.create({ ...r.doc, vendorCode: newCode('VND'), brandId, createdBy: actorOf(req) });
    return res.status(201).json({ success: true, message: 'Vendor added.', vendor: shape(v.toObject()) });
  } catch (err) {
    if (err?.code === 11000) return fail(res, 409, 'This vendor is already in your list.');
    console.error('[Vendor] create', err);
    return fail(res, 500, 'Could not add the vendor.');
  }
};

export const updateVendor = async (req, res) => {
  try {
    if (!isId(req.params.id)) return fail(res, 404, 'Vendor not found.');
    const v = await Vendor.findOne({ _id: req.params.id, ...vendorFilter(req) });
    if (!v) return fail(res, 404, 'Vendor not found.');
    const r = readBody({ ...v.toObject(), ...req.body, bank: { ...(v.bank?.toObject?.() || {}), ...(req.body?.bank || {}) }, creditLimit: req.body?.creditLimit ?? v.creditLimitPaise / 100 });
    if (r.error) return fail(res, 400, r.error);
    if (r.doc.nameKey !== v.nameKey && (await Vendor.exists({ _id: { $ne: v._id }, nameKey: r.doc.nameKey, brandId: { $in: [v.brandId, ''] } }))) return fail(res, 409, `A vendor named "${r.doc.name}" is already in your list.`);
    Object.assign(v, r.doc);
    v.updatedBy = { id: actorOf(req).id, name: actorOf(req).name };
    await v.save();
    const stats = await statsMap(req, [v.nameKey]);
    return res.json({ success: true, message: 'Vendor saved.', vendor: shape(v.toObject(), stats.get(v.nameKey)) });
  } catch (err) {
    if (err?.code === 11000) return fail(res, 409, 'A vendor with this name is already in your list.');
    console.error('[Vendor] update', err);
    return fail(res, 500, 'Could not save the vendor.');
  }
};

/** Vendors with purchases are never deleted (the history must stay readable): they can be made inactive instead. */
export const deleteVendor = async (req, res) => {
  try {
    if (!isId(req.params.id)) return fail(res, 404, 'Vendor not found.');
    const v = await Vendor.findOne({ _id: req.params.id, ...vendorFilter(req) });
    if (!v) return fail(res, 404, 'Vendor not found.');
    const used = await AdminPurchase.exists({ supplierName: new RegExp(`^\\s*${esc(v.name).replace(/\s+/g, '\\s+')}\\s*$`, 'i') });
    if (used) return fail(res, 409, 'This vendor has purchases recorded, so it cannot be deleted. Mark it inactive instead.');
    await v.deleteOne();
    await Promise.all((v.documents || []).map((d) => removeVendorDoc(d.key)));
    return res.json({ success: true, message: 'Vendor deleted.' });
  } catch (err) {
    console.error('[Vendor] delete', err);
    return fail(res, 500, 'Could not delete the vendor.');
  }
};

// ───────────── documents ─────────────
/** The vendor, only if this request may see it. */
const findVendor = (req) => (isId(req.params.id) ? Vendor.findOne({ _id: req.params.id, ...vendorFilter(req) }).lean() : null);

/** POST /:id/documents (multipart: file, type) */
export const addDocument = async (req, res) => {
  try {
    const v = await findVendor(req);
    if (!v) return fail(res, 404, 'Vendor not found.');
    if (!req.file) return fail(res, 400, 'Choose a file to upload.');
    if (!VENDOR_DOC_TYPES.includes(req.body?.type)) return fail(res, 400, 'Choose what the document is.');
    const tooMany = () => fail(res, 409, `A vendor can have at most ${MAX_VENDOR_DOCS} documents. Remove one first.`);
    if ((v.documents || []).length >= MAX_VENDOR_DOCS) return tooMany();
    const file = await saveVendorDoc(req.file);
    if (!file) return fail(res, 400, 'Only PDF, JPG, PNG, WEBP, DOC or DOCX files are accepted. This file is not one of them.');
    let saved = null;
    try {
      saved = await Vendor.findOneAndUpdate(
        { _id: v._id, [`documents.${MAX_VENDOR_DOCS - 1}`]: { $exists: false } },
        { $push: { documents: { ...file, type: req.body.type, uploadedBy: actorOf(req).name, uploadedAt: new Date() } } },
        { new: true }
      ).lean();
    } finally {
      if (!saved) await removeVendorDoc(file.key); // nothing recorded: keep no file
    }
    if (!saved) return tooMany();
    return res.status(201).json({ success: true, message: 'Document uploaded.', documents: shape(saved).documents });
  } catch (err) {
    console.error('[Vendor] add document', err);
    return fail(res, 500, 'Could not upload the document.');
  }
};

/** GET /:id/documents/:docId */
export const getDocument = async (req, res) => {
  try {
    const v = await findVendor(req);
    const d = (v?.documents || []).find((x) => String(x._id) === String(req.params.docId));
    const file = d ? vendorDocPath(d.key) : null;
    if (!file || !fs.existsSync(file)) return fail(res, 404, 'Document not found.');
    res.setHeader('Content-Type', d.mime);
    res.setHeader('Content-Disposition', `inline; filename="${d.name}"`);
    res.setHeader('Cache-Control', 'private, no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    return res.sendFile(file);
  } catch (err) {
    console.error('[Vendor] get document', err);
    return fail(res, 500, 'Could not open the document.');
  }
};

/** DELETE /:id/documents/:docId */
export const deleteDocument = async (req, res) => {
  try {
    const v = await findVendor(req);
    const d = (v?.documents || []).find((x) => String(x._id) === String(req.params.docId));
    if (!d) return fail(res, 404, 'Document not found.');
    const saved = await Vendor.findOneAndUpdate({ _id: v._id }, { $pull: { documents: { _id: d._id } } }, { new: true }).lean();
    await removeVendorDoc(d.key);
    return res.json({ success: true, message: 'Document removed.', documents: shape(saved).documents });
  } catch (err) {
    console.error('[Vendor] delete document', err);
    return fail(res, 500, 'Could not remove the document.');
  }
};
