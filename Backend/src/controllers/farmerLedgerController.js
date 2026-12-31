import fs from 'fs';
import { LogError } from '../services/farmerLogService.js';
import * as ledger from '../services/farmerLedgerService.js';
import { receiptPath } from '../utils/paymentReceipts.js';

const wrap = (fn) => async (req, res) => {
  try {
    return await fn(req, res);
  } catch (err) {
    if (err instanceof LogError) return res.status(err.status).json({ success: false, message: err.message });
    if (err?.code === 11000) return res.status(409).json({ success: false, message: 'Duplicate entry detected.' });
    console.error('[FarmerLedger]', err);
    return res.status(500).json({ success: false, message: 'Something went wrong. Please try again.' });
  }
};

const who = (req) => (req.employee
  ? {
      employee: req.employee,
      activeBrandId: req.activeBrandId || req.employee.brandId,
      activeBrandName: req.activeBrandName || req.employee.brandName,
      actor: { id: String(req.employee._id), name: req.employee.fullName || '', role: 'employee' },
    }
  : {
      scope: req.scope,
      actor: { id: String(req.user?.id || ''), name: req.user?.name || '', role: String(req.user?.role || '') },
    });

const enforceEmployeeMode = (req) => {
  if (req.employee && String(req.body?.mode || '').toUpperCase() === 'COMBINED') {
    throw new LogError(403, 'Combined settlement requires Admin or Super Admin authorization. Use Biogas Receivable or Dung Payable separately.');
  }
};

const streamProof = (doc, res, missingMsg) => {
  const file = receiptPath(doc?.proof?.key);
  if (!doc?.proof?.key || !file || !fs.existsSync(file)) {
    return res.status(404).json({ success: false, message: missingMsg });
  }
  res.setHeader('Content-Type', doc.proof.mime);
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Cache-Control', 'private, no-store');
  return fs.createReadStream(file).pipe(res);
};

// Opening Balances
export const openingBalances = wrap(async (req, res) =>
  res.json({ success: true, ...(await ledger.listOpeningBalances(who(req), req.params.id)) })
);
export const addOpeningBalance = wrap(async (req, res) =>
  res.status(201).json({ success: true, ...(await ledger.createOpeningBalance(who(req), req.params.id, req.body || {}, req.file)) })
);
export const convertLegacyOpening = wrap(async (req, res) =>
  res.status(201).json({ success: true, ...(await ledger.convertLegacyOpeningBalance(who(req), req.params.id, req.body || {})) })
);
export const adjustOpening = wrap(async (req, res) =>
  res.json({ success: true, ...(await ledger.adjustOpeningBalance(who(req), req.params.id, req.body || {})) })
);
export const openingProof = wrap(async (req, res) =>
  streamProof(await ledger.loadOpeningProof(who(req), req.params.id), res, 'No document attached to this opening balance.')
);

// Biogas Sales
export const biogasSales = wrap(async (req, res) =>
  res.json({ success: true, ...(await ledger.listBiogasSales(who(req), req.query)) })
);
export const addBiogasSale = wrap(async (req, res) =>
  res.status(201).json({ success: true, ...(await ledger.createBiogasSale(who(req), req.body || {}, req.file)) })
);
export const cancelBiogasSale = wrap(async (req, res) =>
  res.json({ success: true, ...(await ledger.cancelBiogasSale(who(req), req.params.id, req.body?.reason)) })
);
export const biogasSaleProof = wrap(async (req, res) =>
  streamProof(await ledger.loadBiogasSaleProof(who(req), req.params.id), res, 'No receipt attached to this biogas sale.')
);

// FIFO Payment Collection & Preview
export const previewPayment = wrap(async (req, res) => {
  enforceEmployeeMode(req);
  return res.json({ success: true, preview: await ledger.previewPayment(who(req), req.params.id, req.body || {}) });
});
export const collectPayment = wrap(async (req, res) => {
  enforceEmployeeMode(req);
  return res.status(201).json({ success: true, ...(await ledger.collectPayment(who(req), req.params.id, req.body || {}, req.file)) });
});
export const paymentProof = wrap(async (req, res) =>
  streamProof(await ledger.loadPaymentProof(who(req), req.params.id), res, 'No proof attached to this payment.')
);

// Ledger & Reports
export const farmerLedger = wrap(async (req, res) =>
  res.json({ success: true, ledger: await ledger.getFarmerLedger(who(req), req.params.id, req.query) })
);
export const ledgerReports = wrap(async (req, res) =>
  res.json({ success: true, report: await ledger.getLedgerReports(who(req), req.query) })
);
