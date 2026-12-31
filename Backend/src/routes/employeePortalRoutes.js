import express from 'express';
import multer from 'multer';
import path from 'path';
import fs from 'fs';
import crypto from 'crypto';
import { protectEmployee } from '../middleware/employeeAuth.js';
import { mySalaryH, myPayrollsH, myPayrollH, mySlipH, myPaymentsH, myReceiptH } from '../controllers/payrollController.js';
import { uploadMiddleware as docUpload, listMine as docList, addMine as docAdd, updateMine as docUpdate, deleteMine as docDelete, fileMine as docFile } from '../controllers/employeeDocumentController.js';
import * as dung from '../controllers/dungPurchaseController.js';
import * as farm from '../controllers/farmerLogController.js';
import * as ledger from '../controllers/farmerLedgerController.js';
import { dungUploadMiddleware, proofsUploadMiddleware, receiptUploadMiddleware } from '../utils/paymentReceipts.js';
import { simpleRateLimit } from '../middleware/simpleRateLimit.js';
import { logPushRegistrationFailures } from '../middleware/logPushRegistration.js';
import {
  getPublicBrands,
  getPublicDepartments,
  getPublicAdmins,
  registerEmployee,
  loginEmployee,
  forgotPasswordSendCode,
  resetPasswordWithCode,
  logoutEmployee,
  checkOutEmployee,
  checkInEmployee,
  getMe,
  updateMe,
  changeMyPassword,
  getDashboard,
  getMyAttendance,
  getMyAttendanceHistory,
  listMyHolidays,
  listMyTasks,
  getTaskBrief,
  createSelfTask,
  getMyTask,
  startMyTask,
  updateMyTaskProgress,
  commentOnMyTask,
  submitMyTask,
  requestTaskExtension,
  uploadDocument,
  listMyLeaves,
  applyMyLeave,
  cancelMyLeave,
  listMyNotifications,
  markNotificationRead,
  markAllNotificationsRead,
} from '../controllers/employeePortalController.js';
import { myTodayStatus, myHistory, submitMySelfie, registerPushToken, removePushToken, pushTokenStatus, reportPushFailure, sendTestPush, selfieGate } from '../controllers/employeeSelfieController.js';
import { startMyOvertime } from '../controllers/overtimeController.js';
import { MAX_IMAGE_BYTES } from '../services/employeeSelfieService.js';

const router = express.Router();

const MAX_DOC_BYTES = 10 * 1024 * 1024;
const upload = multer({
  storage: multer.diskStorage({
    destination(req, file, cb) {
      const dir = path.join(process.cwd(), 'uploads', 'employee_docs');
      fs.mkdirSync(dir, { recursive: true });
      cb(null, dir);
    },
    filename(req, file, cb) {
      // Server-generated name: the client's file name is never used on disk.
      cb(null, `${Date.now()}-${crypto.randomBytes(6).toString('hex')}${path.extname(file.originalname || '').toLowerCase().slice(0, 8)}`);
    },
  }),
  limits: { fileSize: MAX_DOC_BYTES, files: 1 },
});

// Selfie photos are kept in memory only, validated, then written to the private storage folder by the service.
const selfieUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_IMAGE_BYTES, files: 1, fields: 10 },
  fileFilter: (req, file, cb) => (/^image\/(jpeg|png|webp)$/.test(file.mimetype || '') ? cb(null, true) : cb(new Error('INVALID_IMAGE_TYPE'))),
});
const uploadSelfiePhoto = (req, res, next) =>
  selfieUpload.single('selfie')(req, res, (err) => {
    if (!err) return next();
    const message = err.code === 'LIMIT_FILE_SIZE' ? 'The photo is too large. Please try again.' : err.message === 'INVALID_IMAGE_TYPE' ? 'Only a photo taken with the camera (JPEG, PNG or WEBP) is accepted.' : 'The photo could not be read. Please try again.';
    return res.status(err.code === 'LIMIT_FILE_SIZE' ? 413 : 400).json({ success: false, message });
  });

// ── public ──
router.get('/public/brands', simpleRateLimit({ windowMs: 60_000, max: 60 }), getPublicBrands);
router.get('/public/departments', simpleRateLimit({ windowMs: 60_000, max: 60 }), getPublicDepartments);
router.get('/public/admins', simpleRateLimit({ windowMs: 60_000, max: 60 }), getPublicAdmins);
router.post('/register', simpleRateLimit({ windowMs: 60_000, max: 8 }), registerEmployee);
router.post('/login', simpleRateLimit({ windowMs: 60_000, max: 20 }), loginEmployee);
// Forgot password (no login): a code by SMS, then a new password. Both limited per address as well as per account.
router.post('/forgot-password', simpleRateLimit({ windowMs: 60_000, max: 5 }), forgotPasswordSendCode);
router.post('/reset-password', simpleRateLimit({ windowMs: 60_000, max: 10 }), resetPasswordWithCode);

// first, so that a refused sign-in or a rate limit on device registration is logged too
router.use('/push-token', logPushRegistrationFailures);

// ── authenticated employee only: everything below is scoped to req.employee, never to an id in the request ──
router.use(protectEmployee);
router.use(selfieGate);

router.post('/logout', logoutEmployee);
router.post('/attendance/check-in', checkInEmployee);
router.post('/attendance/check-out', checkOutEmployee);
router.post('/overtime/start', simpleRateLimit({ windowMs: 60_000, max: 20 }), uploadSelfiePhoto, startMyOvertime);
router.get('/me', getMe);
router.put('/me', updateMe);
router.put('/me/password', changeMyPassword);
router.get('/dashboard', getDashboard);

router.get('/attendance', getMyAttendance);
router.get('/attendance/history', getMyAttendanceHistory);
router.get('/holidays', listMyHolidays);

router.get('/tasks/brief', getTaskBrief);
router.post('/tasks/self', simpleRateLimit({ windowMs: 60_000, max: 20 }), createSelfTask);
router.get('/tasks', listMyTasks);
router.get('/tasks/:id', getMyTask);
router.post('/tasks/:id/start', startMyTask);
router.patch('/tasks/:id/progress', updateMyTaskProgress);
router.post('/tasks/:id/comments', commentOnMyTask);
router.post('/tasks/:id/submit', submitMyTask);
router.post('/tasks/:id/extension', requestTaskExtension);
router.post(
  '/upload',
  simpleRateLimit({ windowMs: 60_000, max: 20 }),
  (req, res, next) =>
    upload.single('file')(req, res, (err) => {
      if (err) {
        return res.status(400).json({ success: false, message: err.code === 'LIMIT_FILE_SIZE' ? 'File is too large (max 10MB).' : 'Upload failed.' });
      }
      return next();
    }),
  uploadDocument
);

router.get('/leaves', listMyLeaves);
router.post('/leaves', applyMyLeave);
router.post('/leaves/:id/cancel', cancelMyLeave);

// ── live selfie verification (photo comes from the in-app camera screen) ──
router.get(['/selfie/status', '/selfie/today-status'], myTodayStatus);
router.get('/selfie/my-history', myHistory);
router.post('/selfie/login', simpleRateLimit({ windowMs: 60_000, max: 20 }), uploadSelfiePhoto, submitMySelfie('LOGIN'));
router.post('/selfie/submit', simpleRateLimit({ windowMs: 60_000, max: 20 }), uploadSelfiePhoto, submitMySelfie('PERIODIC'));
router.post('/push-token', simpleRateLimit({ windowMs: 60_000, max: 30 }), registerPushToken);
router.delete('/push-token', removePushToken);
router.get('/push-token/status', pushTokenStatus);
router.post('/push-token/failure', simpleRateLimit({ windowMs: 60_000, max: 30 }), reportPushFailure);
router.post('/push-test', simpleRateLimit({ windowMs: 60_000, max: 6 }), sendTestPush);

// Salary: an employee only ever reads their own data (the controller never takes an employee id from the request)
router.get('/salary', mySalaryH);
router.get('/salary/payrolls', myPayrollsH);
router.get('/salary/payrolls/:id', myPayrollH);
router.get('/salary/payrolls/:id/slip', mySlipH);
router.get('/salary/payments', myPaymentsH);

// Farmers (dung / metered biogas), their monthly sheets, and plant & site expenses
const farmLimit = simpleRateLimit({ windowMs: 60_000, max: 60 });
router.get('/biogas-bill', farm.bill);
router.get('/farmers', farm.farmers);
router.post('/farmers', farmLimit, farm.addFarmer);
router.get('/farmers/:id/sheet', farm.sheet);
// Employee-authorized ledger view, new opening balance entry, and separate-mode FIFO collection
// (Adjustments, legacy balance conversion, and COMBINED settlement remain Admin / Super Admin only.)
router.get('/farmers/:id/ledger', ledger.farmerLedger);
router.get('/farmers/:id/opening-balances', ledger.openingBalances);
router.post('/farmers/:id/opening-balances', farmLimit, receiptUploadMiddleware, ledger.addOpeningBalance);
router.get('/opening-balances/:id/proof', ledger.openingProof);
router.post('/farmers/:id/payments/preview', farmLimit, ledger.previewPayment);
router.post('/farmers/:id/payments/collect', farmLimit, receiptUploadMiddleware, ledger.collectPayment);
router.get('/farmer-payments/:id/proof', ledger.paymentProof);
router.get('/biogas-sales/:id/proof', ledger.biogasSaleProof);
router.post('/farmers/:id/readings', farmLimit, receiptUploadMiddleware, farm.addReading);
router.put('/farmer-readings/:id', farmLimit, receiptUploadMiddleware, farm.editReading);
router.get('/farmer-readings/:id/proof', farm.readingProof);
router.post('/farmers/:id/payments', farmLimit, farm.addPayment);
router.put('/farmer-readings/:id/cancel', farmLimit, farm.cancelReading);
router.put('/farmer-payments/:id/cancel', farmLimit, farm.cancelPayment);
router.get('/expense-options', farm.expenseOptions);
router.post('/expenses/:id/pay', farmLimit, farm.payExpense);
router.get('/expenses/:id/invoice', farm.expenseInvoice);
router.get('/farmers/:id/invoices/:paymentId', farm.farmerInvoice);
router.get('/dung-purchases/:id/payments/:paymentId/invoice', farm.dungInvoice);
router.get('/expense-categories', farm.categories);
router.get('/expenses', farm.expenses);
router.post('/expenses', farmLimit, proofsUploadMiddleware, farm.addExpense);
router.get('/expenses/:id/proof', farm.proof);
router.delete('/expenses/:id', farmLimit, farm.withdrawExpense);

// Dung purchases made by the employee from farmers
router.get('/dung-purchases', dung.myList);
router.get('/dung-purchases/farmers', dung.myFarmers);
router.post('/dung-purchases', simpleRateLimit({ windowMs: 60_000, max: 60 }), dungUploadMiddleware, dung.myCreate);
router.get('/dung-purchases/:id', dung.myGet);
router.get('/dung-purchases/:id/proof', dung.myProof);
router.get('/dung-purchases/:id/payments/:paymentId/proof', dung.myPaymentProof);
router.post('/dung-purchases/:id/settle', simpleRateLimit({ windowMs: 60_000, max: 60 }), receiptUploadMiddleware, dung.mySettle);
router.put('/dung-purchases/:id/cancel', simpleRateLimit({ windowMs: 60_000, max: 30 }), dung.myCancel);

// My documents: the employee's own saved documents plus the ones the company uploaded for them
router.get('/documents', docList);
router.post('/documents', simpleRateLimit({ windowMs: 60_000, max: 20 }), docUpload, docAdd);
router.put('/documents/:id', simpleRateLimit({ windowMs: 60_000, max: 20 }), docUpload, docUpdate);
router.delete('/documents/:id', docDelete);
router.get('/documents/:id/file', docFile);
router.get('/salary/payments/:paymentId/receipt', myReceiptH);

router.get('/notifications', listMyNotifications);
router.post('/notifications/read-all', markAllNotificationsRead);
router.post('/notifications/:id/read', markNotificationRead);

export default router;
