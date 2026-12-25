/**
 * POS for a seller: a counter at their own shop. They see and bill only their own products, held bills and sales.
 * The store on a bill is taken from their account, never from the request. Delivery orders are not allowed here:
 * an order raised by the seller would enter platform fulfilment and seller payouts.
 */
import mongoose from 'mongoose';
import Seller from '../models/Seller.model.js';
import Product from '../models/Product.model.js';
import PosSale from '../models/PosSale.model.js';

const isId = (v) => mongoose.Types.ObjectId.isValid(String(v || ''));
const deny = (res, message) => res.status(403).json({ success: false, code: 'SELLER_FORBIDDEN', message });

export const sellerPosGuard = async (req, res, next) => {
  try {
    const seller = isId(req.user?.id)
      ? await Seller.findById(req.user.id).select('businessName ownerName phone address city gstNumber status accountStatus warehouseLocation storeLogo state').lean()
      : null;
    if (!seller || ![seller.status, seller.accountStatus].includes('approved')) return deny(res, 'POS is available after your seller account is approved.');

    req.posSeller = seller;
    req.posSellerIds = [seller._id];

    if (req.path === '/delivery-order') return deny(res, 'Delivery orders can not be created from the seller POS.');

    const items = Array.isArray(req.body?.items) ? req.body.items : [];
    const productIds = [...new Set(items.map((it) => String(it?.productId || it?.product?._id || it?.product || '')))];
    if (items.length) {
      // both field names must agree, so a bill can not be checked against one product and take stock from another
      if (!productIds.every(isId) || items.some((it) => it?.productId && it?.product && String(it.productId) !== String(it.product?._id || it.product))) return deny(res, 'A product on this bill is not yours.');
      const mine = await Product.countDocuments({ _id: { $in: productIds }, $or: [{ sellerId: seller._id }, { seller: { $in: [seller._id, String(seller._id)] } }] });
      if (mine !== productIds.length) return deny(res, 'A product on this bill is not yours.');
    }

    if (req.method === 'POST' && ['/counter-sale', '/hold'].includes(req.path)) {
      req.body.store = {
        storeId: String(seller._id),
        storeName: seller.businessName || seller.ownerName || 'My store',
        phone: seller.phone || '',
        address: seller.warehouseLocation?.storeAddress || seller.address || '',
        gstin: seller.gstNumber || '',
      };
    }
    if (req.method === 'POST' && req.path === '/hold' && req.body?.id) {
      const existing = isId(req.body.id) ? await PosSale.findById(req.body.id).select('store status').lean() : null;
      if (existing && (String(existing.store?.storeId) !== String(seller._id) || !['HELD', 'DRAFT'].includes(existing.status))) return deny(res, 'That bill can not be changed.');
    }
    return next();
  } catch (error) {
    return next(error);
  }
};
