import * as svc from '../services/purchaseManageService.js';
import { renderPurchasePaymentSlip } from '../services/purchaseSlipPdf.js';

const wrap = (fn) => async (req, res) => {
  try { return await fn(req, res); } catch (err) {
    if (err instanceof svc.ManageError) return res.status(err.status).json({ success: false, message: err.message });
    console.error('[purchase-manage]', err);
    return res.status(500).json({ success: false, message: 'Something went wrong. Please try again.' });
  }
};
export const get = wrap(async (req, res) => res.json({ success: true, purchase: await svc.getPurchase({ kind: req.params.kind, id: req.params.id, scope: req.scope }) }));
export const edit = wrap(async (req, res) => res.json({ success: true, purchase: await svc.editPurchase({ req, kind: req.params.kind, id: req.params.id, body: req.body || {} }) }));
export const remove = wrap(async (req, res) => res.json({ success: true, ...(await svc.deletePurchase({ req, kind: req.params.kind, id: req.params.id, reason: req.body?.reason || req.query?.reason })) }));
export const pay = wrap(async (req, res) => res.status(201).json({ success: true, ...(await svc.payPurchase({ req, kind: req.params.kind, id: req.params.id, body: req.body || {}, file: req.file })) }));
export const reverse = wrap(async (req, res) => res.json({ success: true, purchase: await svc.reversePayment({ req, kind: req.params.kind, id: req.params.id, paymentId: req.params.paymentId, reason: req.body?.reason }) }));
export const receipt = wrap(async (req, res) => {
  const r = await svc.receiptFile({ kind: req.params.kind, id: req.params.id, paymentId: req.params.paymentId, scope: req.scope });
  res.setHeader('Content-Type', r.mime); res.setHeader('Content-Disposition', `inline; filename="${r.name}"`); res.setHeader('Cache-Control', 'private, no-store'); res.setHeader('X-Content-Type-Options', 'nosniff');
  return res.sendFile(r.file);
});
export const slip = wrap(async (req, res) => {
  const d = await svc.slipData({ kind: req.params.kind, id: req.params.id, paymentId: req.params.paymentId, scope: req.scope });
  const buf = await renderPurchasePaymentSlip(d);
  res.setHeader('Content-Type', 'application/pdf'); res.setHeader('Content-Disposition', `attachment; filename="payment-slip-${d.payment.code}.pdf"`); res.setHeader('Cache-Control', 'private, no-store');
  return res.end(buf);
});
