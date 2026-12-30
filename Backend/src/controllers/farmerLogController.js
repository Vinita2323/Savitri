import fs from 'fs';
import * as svc from '../services/farmerLogService.js';
import { renderInvoice } from '../services/farmerInvoicePdf.js';
import { billExcel, sheetExcel, sheetPdf } from '../services/farmerSheetExport.js';
import { receiptPath } from '../utils/paymentReceipts.js';

const wrap = (fn) => async (req, res) => {
  try { return await fn(req, res); } catch (err) {
    if (err instanceof svc.LogError) return res.status(err.status).json({ success: false, message: err.message });
    if (err?.code === 11000) return res.status(409).json({ success: false, message: 'This entry was already saved.' });
    console.error('[FarmerLog]', err);
    return res.status(500).json({ success: false, message: 'Something went wrong. Please try again.' });
  }
};

// Whose data: the portal is an employee (their brand), the management API an admin (the selected brand scope)
const who = (req) => (req.employee
  ? { employee: req.employee, activeBrandId: req.activeBrandId || req.employee.brandId, activeBrandName: req.activeBrandName || req.employee.brandName, actor: { id: String(req.employee._id), name: req.employee.fullName || '', role: 'employee' } }
  : { scope: req.scope, actor: { id: String(req.user?.id || ''), name: req.user?.name || '', role: String(req.user?.role || '') } });

export const farmers = wrap(async (req, res) => res.json({ success: true, farmers: await svc.listFarmers(who(req), req.query) }));
export const addFarmer = wrap(async (req, res) => res.status(201).json({ success: true, farmer: await svc.createFarmer(who(req), req.body || {}) }));
export const editFarmer = wrap(async (req, res) => res.json({ success: true, farmer: await svc.updateFarmer(who(req), req.params.id, req.body || {}) }));
export const removeFarmer = wrap(async (req, res) => res.json({ success: true, ...(await svc.deleteFarmer(who(req), req.params.id)) }));
export const addReading = wrap(async (req, res) => res.status(201).json({ success: true, reading: await svc.addReading(who(req), req.params.id, req.body || {}, req.file) }));
export const editReading = wrap(async (req, res) => res.json({ success: true, reading: await svc.updateReading(who(req), req.params.id, req.body || {}, req.file) }));
export const readingProof = wrap(async (req, res) => {
  const r = await svc.loadReading(who(req), req.params.id);
  const file = receiptPath(r.proof?.key);
  if (!r.proof?.key || !file || !fs.existsSync(file)) return res.status(404).json({ success: false, message: 'No meter image is attached to this reading.' });
  res.setHeader('Content-Type', r.proof.mime);
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Cache-Control', 'private, no-store');
  return fs.createReadStream(file).pipe(res);
});
export const addPayment = wrap(async (req, res) => res.status(201).json({ success: true, ...(await svc.addPayment(who(req), req.params.id, req.body || {})) }));
export const cancelReading = wrap(async (req, res) => res.json({ success: true, ...(await svc.cancelReading(who(req), req.params.id, req.body?.reason)) }));
export const cancelPayment = wrap(async (req, res) => res.json({ success: true, ...(await svc.cancelPayment(who(req), req.params.id, req.body?.reason)) }));

export const bill = wrap(async (req, res) => {
  const data = await svc.monthlyBill(who(req), req.query);
  if (req.query.format !== 'xlsx') return res.json({ success: true, bill: data });
  res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  res.setHeader('Content-Disposition', `attachment; filename="biogas-bill-${data.month}.xlsx"`);
  return res.send(await billExcel(data));
});
export const saveBillHeader = wrap(async (req, res) => res.json({ success: true, header: await svc.saveBillHeader(who(req), req.body || {}) }));

export const sheet = wrap(async (req, res) => {
  const data = await svc.farmerSheet(who(req), req.params.id, req.query.month);
  const format = String(req.query.format || '');
  if (format !== 'pdf' && format !== 'xlsx') return res.json({ success: true, sheet: data });
  const name = `farmer-${data.farmer.name.replace(/[^A-Za-z0-9]+/g, '-')}-${data.month}.${format}`;
  res.setHeader('Content-Type', format === 'pdf' ? 'application/pdf' : 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  res.setHeader('Content-Disposition', `attachment; filename="${name}"`);
  return res.send(await (format === 'pdf' ? sheetPdf(data) : sheetExcel(data)));
});

const sendInvoice = async (res, data) => {
  const pdf = await renderInvoice(data);
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `attachment; filename="invoice-${data.number}.pdf"`);
  res.setHeader('Cache-Control', 'private, no-store');
  return res.end(pdf);
};
export const payExpense = wrap(async (req, res) => res.json({ success: true, expense: await svc.payExpense(who(req), req.params.id, req.body || {}) }));
export const expenseInvoice = wrap(async (req, res) => sendInvoice(res, await svc.expenseInvoice(who(req), req.params.id)));
export const farmerInvoice = wrap(async (req, res) => sendInvoice(res, await svc.farmerInvoice(who(req), req.params.id, req.params.paymentId)));
export const dungInvoice = wrap(async (req, res) => sendInvoice(res, await svc.dungEntryInvoice(who(req), req.params.id, req.params.paymentId)));

export const expenses = wrap(async (req, res) => res.json({ success: true, ...(await svc.listExpenses(who(req), req.query)) }));
export const categories = wrap(async (req, res) => res.json({ success: true, categories: await svc.listCategories(who(req)) }));
export const addCategory = wrap(async (req, res) => res.status(201).json({ success: true, category: await svc.createCategory(req.body || {}) }));
export const editCategory = wrap(async (req, res) => res.json({ success: true, category: await svc.updateCategory(req.params.key, req.body || {}) }));
export const expenseOptions = wrap(async (req, res) => res.json({ success: true, ...(await svc.expenseOptions(who(req), req.query)) }));
export const addExpense = wrap(async (req, res) => res.status(201).json({ success: true, expense: await svc.createExpense(who(req), req.body || {}, req.files) }));
export const withdrawExpense = wrap(async (req, res) => res.json({ success: true, ...(await svc.withdrawExpense(who(req), req.params.id)) }));
export const approveExpense = wrap(async (req, res) => res.json({ success: true, expense: await svc.decideExpense(who(req), req.params.id, 'APPROVED') }));
export const rejectExpense = wrap(async (req, res) => res.json({ success: true, expense: await svc.decideExpense(who(req), req.params.id, 'REJECTED', req.body?.reason) }));
export const removeExpense = wrap(async (req, res) => res.json({ success: true, ...(await svc.deleteExpense(who(req), req.params.id)) }));
export const proof = wrap(async (req, res) => {
  const x = await svc.loadExpense(who(req), req.params.id);
  const one = svc.proofsOf(x)[Number(req.query.n) || 0];
  const file = receiptPath(one?.key);
  if (!one?.key || !file || !fs.existsSync(file)) return res.status(404).json({ success: false, message: 'The proof file is not available.' });
  res.setHeader('Content-Type', one.mime);
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Cache-Control', 'private, no-store');
  return fs.createReadStream(file).pipe(res);
});
