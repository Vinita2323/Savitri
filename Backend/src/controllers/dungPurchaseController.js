import fs from 'fs';
import * as svc from '../services/dungPurchaseService.js';
import { getSiteRates } from '../services/farmerLogService.js';
import { receiptPath } from '../utils/paymentReceipts.js';

const wrap = (fn) => async (req, res) => {
  try { return await fn(req, res); } catch (err) {
    if (err instanceof svc.DungError) return res.status(err.status).json({ success: false, message: err.message });
    if (err?.code === 11000) return res.status(409).json({ success: false, message: 'This entry was already saved.' });
    console.error('[DungPurchase]', err);
    return res.status(500).json({ success: false, message: 'Something went wrong. Please try again.' });
  }
};
const actorOf = (req) => ({ name: req.user?.name || req.employee?.fullName || '', role: String(req.user?.role || '') });

// employee
const scopedEmployee = (req) => {
  if (!req.employee) return req.employee;
  const activeBrandId = req.activeBrandId || req.employee.brandId;
  const activeBrandName = req.activeBrandName || req.employee.brandName;
  if (activeBrandId === req.employee.brandId) return req.employee;
  const base = typeof req.employee.toObject === 'function' ? req.employee.toObject() : { ...req.employee };
  return { ...base, brandId: activeBrandId, brandName: activeBrandName };
};
export const myList = wrap(async (req, res) => res.json({ success: true, ...(await svc.listMine({ employee: scopedEmployee(req), query: req.query })) }));
export const myFarmers = wrap(async (req, res) => {
  const emp = scopedEmployee(req);
  const [farmers, standardRates] = await Promise.all([
    svc.myFarmers(emp),
    getSiteRates(emp?.brandId || ''),
  ]);
  return res.json({ success: true, farmers, standardRates });
});
export const myCreate = wrap(async (req, res) => {
  const file = req.files?.receipt?.[0] || req.file || null;
  const billFile = req.files?.billProof?.[0] || null;
  const r = await svc.createDungPurchase({ employee: scopedEmployee(req), body: req.body || {}, file, billFile });
  return res.status(r.duplicate ? 200 : 201).json({ success: true, ...r });
});
const streamProof = (res, doc) => {
  const file = receiptPath(doc?.proof?.key);
  if (!doc?.proof?.key || !file || !fs.existsSync(file)) return res.status(404).json({ success: false, message: 'No image is attached to this dung record.' });
  res.setHeader('Content-Type', doc.proof.mime);
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Cache-Control', 'private, no-store');
  return fs.createReadStream(file).pipe(res);
};
export const myProof = wrap(async (req, res) => streamProof(res, await svc.loadProofDoc({ id: req.params.id, ownerId: req.employee._id })));
export const myPaymentProof = wrap(async (req, res) => streamProof(res, await svc.loadPaymentProof({ id: req.params.id, paymentId: req.params.paymentId, ownerId: req.employee._id })));
export const myGet = wrap(async (req, res) => res.json({ success: true, purchase: await svc.getMine({ employee: req.employee, id: req.params.id }) }));
export const mySettle = wrap(async (req, res) => res.json({ success: true, purchase: await svc.settleMine({ employee: req.employee, id: req.params.id, body: req.body || {}, file: req.file || null }) }));
export const myCancel = wrap(async (req, res) => res.json({ success: true, purchase: await svc.cancelPurchase({ id: req.params.id, reason: req.body?.reason, actor: actorOf(req), ownerId: req.employee._id }) }));

// admin
export const adminList = wrap(async (req, res) => res.json({ success: true, ...(await svc.adminList({ scope: req.scope, query: req.query })) }));
export const adminGet = wrap(async (req, res) => res.json({ success: true, purchase: await svc.adminGet({ scope: req.scope, id: req.params.id }) }));
export const adminCancel = wrap(async (req, res) => res.json({ success: true, purchase: await svc.cancelPurchase({ id: req.params.id, reason: req.body?.reason, actor: actorOf(req), scope: req.scope }) }));
export const adminProof = wrap(async (req, res) => streamProof(res, await svc.loadProofDoc({ id: req.params.id, scope: req.scope })));
export const adminPaymentProof = wrap(async (req, res) => streamProof(res, await svc.loadPaymentProof({ id: req.params.id, paymentId: req.params.paymentId, scope: req.scope })));
