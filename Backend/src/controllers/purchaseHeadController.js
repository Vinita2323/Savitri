import mongoose from 'mongoose';
import PurchaseHead from '../models/PurchaseHead.model.js';
import PurchaseSubHead from '../models/PurchaseSubHead.model.js';
import AdminPurchase from '../models/AdminPurchase.model.js';
import SellerPurchase from '../models/SellerPurchase.model.js';

let indexesReady = null;
export const ensurePurchaseHeadIndexes = () => {
  if (!indexesReady) {
    indexesReady = Promise.all([PurchaseHead.createIndexes(), PurchaseSubHead.createIndexes()]).catch((e) => {
      indexesReady = null;
      throw e;
    });
  }
  return indexesReady;
};

const isId = (v) => mongoose.Types.ObjectId.isValid(String(v || ''));
const fail = (res, status, message) => res.status(status).json({ success: false, message });
const actorOf = (req) => ({
  id: req.user?.id || null,
  name: req.user?.name || req.user?.email || '',
  role: String(req.user?.role || ''),
});
const cleanText = (v, max) => String(v || '').trim().replace(/\s+/g, ' ').slice(0, max);
const normalizeStatus = (v, fallback = 'ACTIVE') => {
  const s = String(v || fallback).trim().toUpperCase();
  return s === 'INACTIVE' ? 'INACTIVE' : 'ACTIVE';
};

/**
 * Validate a Head + Sub-Head pair submitted when recording an Admin or Seller purchase.
 * Ensures both exist, are ACTIVE, and the Sub-Head belongs to the selected Head.
 */
export const validateActiveHeadPair = async (headId, subHeadId) => {
  if (!isId(headId)) return { ok: false, message: 'Select a Purchase Head (category).' };
  if (!isId(subHeadId)) return { ok: false, message: 'Select a Purchase Sub-Head (subcategory).' };

  const [head, subHead] = await Promise.all([
    PurchaseHead.findById(headId).select('name status').lean(),
    PurchaseSubHead.findById(subHeadId).select('name headId status').lean(),
  ]);

  if (!head) return { ok: false, message: 'The selected Purchase Head was not found.' };
  if (head.status !== 'ACTIVE') return { ok: false, message: `Purchase Head "${head.name}" is inactive.` };
  if (!subHead) return { ok: false, message: 'The selected Purchase Sub-Head was not found.' };
  if (String(subHead.headId) !== String(head._id)) {
    return { ok: false, message: `"${subHead.name}" does not belong to Purchase Head "${head.name}".` };
  }
  if (subHead.status !== 'ACTIVE') return { ok: false, message: `Purchase Sub-Head "${subHead.name}" is inactive.` };

  return { ok: true, head, subHead };
};

const shapeHead = (h, subs, usageMap) => ({
  id: String(h._id),
  name: h.name,
  slug: h.slug || '',
  code: h.code || '',
  description: h.description || '',
  status: h.status,
  createdBy: h.createdBy || null,
  updatedBy: h.updatedBy || null,
  createdAt: h.createdAt,
  updatedAt: h.updatedAt,
  purchaseCount: usageMap ? usageMap.headCounts.get(String(h._id)) || 0 : undefined,
  subHeads: subs.map((s) => ({
    id: String(s._id),
    headId: String(s.headId),
    name: s.name,
    slug: s.slug || '',
    code: s.code || '',
    description: s.description || '',
    status: s.status,
    createdBy: s.createdBy || null,
    updatedBy: s.updatedBy || null,
    createdAt: s.createdAt,
    updatedAt: s.updatedAt,
    purchaseCount: usageMap ? usageMap.subCounts.get(String(s._id)) || 0 : undefined,
  })),
});

const loadUsageCounts = async () => {
  const [adminHeads, sellerHeads, adminSubs, sellerSubs] = await Promise.all([
    AdminPurchase.aggregate([{ $match: { purchaseHead: { $ne: null } } }, { $group: { _id: '$purchaseHead', n: { $sum: 1 } } }]),
    SellerPurchase.aggregate([{ $match: { purchaseHead: { $ne: null } } }, { $group: { _id: '$purchaseHead', n: { $sum: 1 } } }]),
    AdminPurchase.aggregate([{ $match: { purchaseSubHead: { $ne: null } } }, { $group: { _id: '$purchaseSubHead', n: { $sum: 1 } } }]),
    SellerPurchase.aggregate([{ $match: { purchaseSubHead: { $ne: null } } }, { $group: { _id: '$purchaseSubHead', n: { $sum: 1 } } }]),
  ]);

  const headCounts = new Map();
  for (const r of [...adminHeads, ...sellerHeads]) {
    const k = String(r._id);
    headCounts.set(k, (headCounts.get(k) || 0) + r.n);
  }
  const subCounts = new Map();
  for (const r of [...adminSubs, ...sellerSubs]) {
    const k = String(r._id);
    subCounts.set(k, (subCounts.get(k) || 0) + r.n);
  }
  return { headCounts, subCounts };
};

/**
 * GET /api/purchase-heads
 * Sellers always receive ACTIVE heads & sub-heads only.
 * Admins / Super Admins may pass ?includeInactive=1 and ?withCounts=1 for management screens.
 */
export const listPurchaseHeads = async (req, res, next) => {
  try {
    const role = String(req.user?.role || '').toLowerCase();
    const isStaff = role === 'admin' || role === 'super_admin';
    const includeInactive = isStaff && (req.query.includeInactive === '1' || req.query.includeInactive === 'true');
    const withCounts = isStaff && (req.query.withCounts === '1' || req.query.withCounts === 'true');
    const search = cleanText(req.query.search, 80).toLowerCase();

    const headFilter = includeInactive ? {} : { status: 'ACTIVE' };
    const subFilter = includeInactive ? {} : { status: 'ACTIVE' };

    const [heads, subs, usageMap] = await Promise.all([
      PurchaseHead.find(headFilter).sort({ name: 1 }).lean(),
      PurchaseSubHead.find(subFilter).sort({ name: 1 }).lean(),
      withCounts ? loadUsageCounts() : Promise.resolve(null),
    ]);

    const subsByHead = new Map();
    for (const s of subs) {
      const k = String(s.headId);
      if (!subsByHead.has(k)) subsByHead.set(k, []);
      subsByHead.get(k).push(s);
    }

    let result = heads.map((h) => shapeHead(h, subsByHead.get(String(h._id)) || [], usageMap));
    if (search) {
      result = result.filter(
        (h) =>
          h.name.toLowerCase().includes(search) ||
          h.code.toLowerCase().includes(search) ||
          h.subHeads.some((s) => s.name.toLowerCase().includes(search) || s.code.toLowerCase().includes(search))
      );
    }

    return res.json({ success: true, heads: result });
  } catch (err) {
    return next(err);
  }
};

/** POST /api/purchase-heads */
export const createPurchaseHead = async (req, res, next) => {
  try {
    const b = req.body || {};
    const name = cleanText(b.name, 80);
    if (!name) return fail(res, 400, 'Purchase Head name is required.');
    const code = cleanText(b.code, 24).toUpperCase();
    const description = cleanText(b.description, 250);
    const status = normalizeStatus(b.status);
    const actor = actorOf(req);

    const head = await PurchaseHead.create({
      name,
      normalizedName: name.toLowerCase(),
      code,
      description,
      status,
      createdBy: actor,
      updatedBy: actor,
    });

    return res.status(201).json({ success: true, message: 'Purchase Head created.', head: shapeHead(head.toObject(), [], null) });
  } catch (err) {
    if (err?.code === 11000) return fail(res, 409, 'A Purchase Head with this name already exists.');
    return next(err);
  }
};

/** PUT /api/purchase-heads/:id */
export const updatePurchaseHead = async (req, res, next) => {
  try {
    if (!isId(req.params.id)) return fail(res, 404, 'Purchase Head not found.');
    const head = await PurchaseHead.findById(req.params.id);
    if (!head) return fail(res, 404, 'Purchase Head not found.');

    const b = req.body || {};
    const prevName = head.name;
    if (b.name !== undefined) {
      const name = cleanText(b.name, 80);
      if (!name) return fail(res, 400, 'Purchase Head name cannot be empty.');
      head.name = name;
      head.normalizedName = name.toLowerCase();
    }
    if (b.code !== undefined) head.code = cleanText(b.code, 24).toUpperCase();
    if (b.description !== undefined) head.description = cleanText(b.description, 250);
    if (b.status !== undefined) head.status = normalizeStatus(b.status, head.status);
    head.updatedBy = actorOf(req);

    await head.save();

    if (head.name !== prevName) {
      await Promise.all([
        AdminPurchase.updateMany({ purchaseHead: head._id }, { $set: { purchaseHeadName: head.name } }),
        SellerPurchase.updateMany({ purchaseHead: head._id }, { $set: { purchaseHeadName: head.name } }),
      ]);
    }

    const subs = await PurchaseSubHead.find({ headId: head._id }).sort({ name: 1 }).lean();
    return res.json({ success: true, message: 'Purchase Head updated.', head: shapeHead(head.toObject(), subs, null) });
  } catch (err) {
    if (err?.code === 11000) return fail(res, 409, 'A Purchase Head with this name already exists.');
    return next(err);
  }
};

/** DELETE /api/purchase-heads/:id */
export const deletePurchaseHead = async (req, res, next) => {
  try {
    if (!isId(req.params.id)) return fail(res, 404, 'Purchase Head not found.');
    const headId = new mongoose.Types.ObjectId(String(req.params.id));
    const head = await PurchaseHead.findById(headId).lean();
    if (!head) return fail(res, 404, 'Purchase Head not found.');

    const [subCount, adminCount, sellerCount] = await Promise.all([
      PurchaseSubHead.countDocuments({ headId }),
      AdminPurchase.countDocuments({ purchaseHead: headId }),
      SellerPurchase.countDocuments({ purchaseHead: headId }),
    ]);

    if (subCount > 0) {
      return fail(res, 409, 'Remove or delete all Sub-Heads under this Purchase Head first, or set it to Inactive.');
    }
    if (adminCount + sellerCount > 0) {
      return fail(res, 409, 'This Purchase Head is linked to existing purchases. Set it to Inactive instead.');
    }

    await PurchaseHead.deleteOne({ _id: headId });
    return res.json({ success: true, message: 'Purchase Head deleted.' });
  } catch (err) {
    return next(err);
  }
};

/** POST /api/purchase-heads/:headId/sub-heads */
export const createPurchaseSubHead = async (req, res, next) => {
  try {
    const headId = req.params.headId || req.body?.headId;
    if (!isId(headId)) return fail(res, 404, 'Purchase Head not found.');
    const head = await PurchaseHead.findById(headId).select('name').lean();
    if (!head) return fail(res, 404, 'Purchase Head not found.');

    const b = req.body || {};
    const name = cleanText(b.name, 80);
    if (!name) return fail(res, 400, 'Purchase Sub-Head name is required.');
    const code = cleanText(b.code, 24).toUpperCase();
    const description = cleanText(b.description, 250);
    const status = normalizeStatus(b.status);
    const actor = actorOf(req);

    const sub = await PurchaseSubHead.create({
      headId: head._id,
      name,
      normalizedName: name.toLowerCase(),
      code,
      description,
      status,
      createdBy: actor,
      updatedBy: actor,
    });

    return res.status(201).json({
      success: true,
      message: 'Purchase Sub-Head created.',
      subHead: {
        id: String(sub._id),
        headId: String(sub.headId),
        name: sub.name,
        slug: sub.slug,
        code: sub.code,
        description: sub.description,
        status: sub.status,
      },
    });
  } catch (err) {
    if (err?.code === 11000) return fail(res, 409, 'This Sub-Head already exists under the selected Purchase Head.');
    return next(err);
  }
};

/** PUT /api/purchase-heads/sub-heads/:id */
export const updatePurchaseSubHead = async (req, res, next) => {
  try {
    if (!isId(req.params.id)) return fail(res, 404, 'Purchase Sub-Head not found.');
    const sub = await PurchaseSubHead.findById(req.params.id);
    if (!sub) return fail(res, 404, 'Purchase Sub-Head not found.');

    const b = req.body || {};
    const prevName = sub.name;
    if (b.name !== undefined) {
      const name = cleanText(b.name, 80);
      if (!name) return fail(res, 400, 'Purchase Sub-Head name cannot be empty.');
      sub.name = name;
      sub.normalizedName = name.toLowerCase();
    }
    if (b.code !== undefined) sub.code = cleanText(b.code, 24).toUpperCase();
    if (b.description !== undefined) sub.description = cleanText(b.description, 250);
    if (b.status !== undefined) sub.status = normalizeStatus(b.status, sub.status);
    sub.updatedBy = actorOf(req);

    await sub.save();

    if (sub.name !== prevName) {
      await Promise.all([
        AdminPurchase.updateMany({ purchaseSubHead: sub._id }, { $set: { purchaseSubHeadName: sub.name } }),
        SellerPurchase.updateMany({ purchaseSubHead: sub._id }, { $set: { purchaseSubHeadName: sub.name } }),
      ]);
    }

    return res.json({
      success: true,
      message: 'Purchase Sub-Head updated.',
      subHead: {
        id: String(sub._id),
        headId: String(sub.headId),
        name: sub.name,
        slug: sub.slug,
        code: sub.code,
        description: sub.description,
        status: sub.status,
      },
    });
  } catch (err) {
    if (err?.code === 11000) return fail(res, 409, 'This Sub-Head already exists under the selected Purchase Head.');
    return next(err);
  }
};

/** DELETE /api/purchase-heads/sub-heads/:id */
export const deletePurchaseSubHead = async (req, res, next) => {
  try {
    if (!isId(req.params.id)) return fail(res, 404, 'Purchase Sub-Head not found.');
    const subId = new mongoose.Types.ObjectId(String(req.params.id));
    const sub = await PurchaseSubHead.findById(subId).lean();
    if (!sub) return fail(res, 404, 'Purchase Sub-Head not found.');

    const [adminCount, sellerCount] = await Promise.all([
      AdminPurchase.countDocuments({ purchaseSubHead: subId }),
      SellerPurchase.countDocuments({ purchaseSubHead: subId }),
    ]);

    if (adminCount + sellerCount > 0) {
      return fail(res, 409, 'This Purchase Sub-Head is linked to existing purchases. Set it to Inactive instead.');
    }

    await PurchaseSubHead.deleteOne({ _id: subId });
    return res.json({ success: true, message: 'Purchase Sub-Head deleted.' });
  } catch (err) {
    return next(err);
  }
};
