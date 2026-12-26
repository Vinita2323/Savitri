import * as svc from '../services/dungPurchaseService.js';
import { getSiteRates } from '../services/farmerLogService.js';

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
export const myList = wrap(async (req, res) => res.json({ success: true, ...(await svc.listMine({ employee: req.employee, query: req.query })) }));
export const myFarmers = wrap(async (req, res) => {
  const [farmers, standardRates] = await Promise.all([
    svc.myFarmers(req.employee),
    getSiteRates(req.employee?.brandId || ''),
  ]);
  return res.json({ success: true, farmers, standardRates });
});
export const myCreate = wrap(async (req, res) => { const r = await svc.createDungPurchase({ employee: req.employee, body: req.body || {} }); return res.status(r.duplicate ? 200 : 201).json({ success: true, ...r }); });
export const myGet = wrap(async (req, res) => res.json({ success: true, purchase: await svc.getMine({ employee: req.employee, id: req.params.id }) }));
export const mySettle = wrap(async (req, res) => res.json({ success: true, purchase: await svc.settleMine({ employee: req.employee, id: req.params.id, body: req.body || {} }) }));
export const myCancel = wrap(async (req, res) => res.json({ success: true, purchase: await svc.cancelPurchase({ id: req.params.id, reason: req.body?.reason, actor: actorOf(req), ownerId: req.employee._id }) }));

// admin
export const adminList = wrap(async (req, res) => res.json({ success: true, ...(await svc.adminList({ scope: req.scope, query: req.query })) }));
export const adminGet = wrap(async (req, res) => res.json({ success: true, purchase: await svc.adminGet({ scope: req.scope, id: req.params.id }) }));
export const adminCancel = wrap(async (req, res) => res.json({ success: true, purchase: await svc.cancelPurchase({ id: req.params.id, reason: req.body?.reason, actor: actorOf(req), scope: req.scope }) }));
