import express from 'express';
import { requireBrandForWrite } from '../utils/restrictedAdmin.js';
import { protect } from '../middleware/authMiddleware.js';
import { resolveBrandScope } from '../middleware/scopeMiddleware.js';
import {
  getOverview,
  listRegistrations,
  getRegistration,
  approveRegistration,
  rejectRegistration,
  resetEmployeePassword,
  previewEmployeeBrand,
  changeBrandOfEmployee,
  setEmployeeBrands,
  listDepartments,
  createDepartment,
  updateDepartment,
  deleteDepartment,
  assignEmployeeDepartment,
  getAttendanceRules,
  saveAttendanceRules,
  getDailyAttendance,
  getEmployeeMonthly,
  getMonthlyAll,
  getWorkSummary,
  getEmployeeWorkDays,
  exportWorkSummary,
  exportEmployeeWorkDays,
  exportAttendance,
  correctAttendance,
  getAttendanceAudit,
  listSubmissions,
  reviewTask,
  decideExtension,
  currentLeaves,
  decideLeave,
  listActivity,
  listAdminAccess,
  updateAdminAccess,
} from '../controllers/employeeAdminController.js';
import * as dung from '../controllers/dungPurchaseController.js';
import * as farm from '../controllers/farmerLogController.js';
import * as ledger from '../controllers/farmerLedgerController.js';
import { receiptUploadMiddleware } from '../utils/paymentReceipts.js';
import { getAutomation, saveAutomation, overtimeRecords, listPermissions, grantPermission, revokePermission } from '../controllers/overtimeController.js';
import { adminOverview, adminEmployeeDetail, adminAlerts, adminAlertsRead, getSelfieSettings, saveSelfieSettings } from '../controllers/employeeSelfieController.js';

const router = express.Router();

// Admin = their assigned brand(s) only (enforced by resolveBrandScope + per-record checks); Super Admin = all brands.
router.use(protect('admin', 'super_admin'));
router.use(resolveBrandScope);
// A validated brand scope always wins over a brandId in the query/body (no forging another brand).
router.use((req, res, next) => {
  if (req.scope && !req.scope.isAll) {
    Object.defineProperty(req, 'query', { value: { ...req.query, brandId: req.scope.brandId }, writable: true, configurable: true });
    if (req.body && typeof req.body === 'object') req.body.brandId = req.scope.brandId;
  }
  next();
});

const superOnly = (req, res, next) =>
  String(req.user?.role || '').replace(/-/g, '_') === 'super_admin'
    ? next()
    : res.status(403).json({ success: false, message: 'Forbidden: Super Admin only' });

router.get('/overview', getOverview);

// ── live selfie monitoring (Admin: own brand(s); Super Admin: everything) ──
router.get('/selfies/overview', adminOverview);
router.get('/selfies/employee/:id', adminEmployeeDetail);
router.get('/selfies/alerts', adminAlerts);
router.post('/selfies/alerts/read', adminAlertsRead);
router.get('/selfies/settings', getSelfieSettings);
router.put('/selfies/settings', saveSelfieSettings);

router.get('/registrations', listRegistrations);
router.get('/registrations/:id', getRegistration);
router.post('/registrations/:id/approve', approveRegistration);
router.post('/registrations/:id/reject', rejectRegistration);
router.post('/employees/:id/reset-password', resetEmployeePassword);
router.get('/biogas-bill', farm.bill);
router.put('/biogas-bill/header', farm.saveBillHeader);
router.get('/farmers', farm.farmers);
router.put('/farmers/:id', farm.editFarmer);
router.delete('/farmers/:id', farm.removeFarmer);
router.get('/farmers/:id/sheet', farm.sheet);
// Opening balances / previous dues, biogas sales, FIFO payment collection & ledger reports
router.get('/farmers/:id/opening-balances', ledger.openingBalances);
router.post('/farmers/:id/opening-balances', receiptUploadMiddleware, ledger.addOpeningBalance);
router.post('/farmers/:id/opening-balances/convert-legacy', ledger.convertLegacyOpening);
router.post('/opening-balances/:id/adjust', ledger.adjustOpening);
router.get('/opening-balances/:id/proof', ledger.openingProof);
router.get('/biogas-sales', ledger.biogasSales);
router.post('/biogas-sales', receiptUploadMiddleware, ledger.addBiogasSale);
router.put('/biogas-sales/:id/cancel', ledger.cancelBiogasSale);
router.get('/biogas-sales/:id/proof', ledger.biogasSaleProof);
router.post('/farmers/:id/payments/preview', ledger.previewPayment);
router.post('/farmers/:id/payments/collect', receiptUploadMiddleware, ledger.collectPayment);
router.get('/farmer-payments/:id/proof', ledger.paymentProof);
router.get('/farmers/:id/ledger', ledger.farmerLedger);
router.get('/farmer-reports', ledger.ledgerReports);
router.put('/farmer-readings/:id/cancel', farm.cancelReading);
router.put('/farmer-readings/:id', receiptUploadMiddleware, farm.editReading);
router.get('/farmer-readings/:id/proof', farm.readingProof);
router.put('/farmer-payments/:id/cancel', farm.cancelPayment);
router.get('/expense-categories', farm.categories);
router.post('/expense-categories', superOnly, farm.addCategory);
router.put('/expense-categories/:key', superOnly, farm.editCategory);
router.get('/expenses', farm.expenses);
router.get('/expenses/:id/invoice', farm.expenseInvoice);
router.get('/farmers/:id/invoices/:paymentId', farm.farmerInvoice);
router.get('/expenses/:id/proof', farm.proof);
router.put('/expenses/:id/approve', farm.approveExpense);
router.put('/expenses/:id/reject', farm.rejectExpense);
router.delete('/expenses/:id', farm.removeExpense);
router.get('/dung-purchases', dung.adminList);
router.get('/dung-purchases/:id', dung.adminGet);
router.get('/dung-purchases/:id/proof', dung.adminProof);
router.get('/dung-purchases/:id/payments/:paymentId/proof', dung.adminPaymentProof);
router.put('/dung-purchases/:id/cancel', dung.adminCancel);
router.get('/employees/:id/brand-change', superOnly, previewEmployeeBrand);
router.post('/employees/:id/brand-change', superOnly, changeBrandOfEmployee);
router.put('/employees/:id/brands', superOnly, setEmployeeBrands);
router.put('/employees/:id/department', assignEmployeeDepartment);

router.get('/departments', listDepartments);
router.post('/departments', requireBrandForWrite, createDepartment);
router.put('/departments/:id', requireBrandForWrite, updateDepartment);
router.delete('/departments/:id', deleteDepartment);

router.get('/attendance-rules', getAttendanceRules);
router.put('/attendance-rules', requireBrandForWrite, saveAttendanceRules);

router.get('/attendance-automation', getAutomation);
router.put('/attendance-automation', requireBrandForWrite, saveAutomation);
router.get('/overtime/records', overtimeRecords);
router.get('/overtime/permissions', listPermissions);
router.post('/overtime/permissions', grantPermission);
router.delete('/overtime/permissions/:id', revokePermission);

router.get('/attendance/daily', getDailyAttendance);
router.get('/attendance/monthly', getMonthlyAll);
router.get('/attendance/export', exportAttendance);
router.get('/attendance/work-summary', getWorkSummary);
router.get('/attendance/work-summary/export', exportWorkSummary);
router.get('/attendance/work-summary/:id/export', exportEmployeeWorkDays);
router.get('/attendance/work-summary/:id', getEmployeeWorkDays);
router.get('/attendance/employee/:id', getEmployeeMonthly);
router.post('/attendance/correct', correctAttendance);
router.post('/attendance/:id/correct', correctAttendance);
router.get('/attendance/:id/audit', getAttendanceAudit);

router.get('/task-submissions', listSubmissions);
router.post('/tasks/:id/review', reviewTask);
router.post('/tasks/:id/extensions/:requestId', decideExtension);

router.get('/leaves/current', currentLeaves);
router.post('/leaves/:id/decision', decideLeave);

router.get('/activity', listActivity);

router.get('/admin-access', superOnly, listAdminAccess);
router.put('/admin-access/:id', superOnly, updateAdminAccess);

export default router;
