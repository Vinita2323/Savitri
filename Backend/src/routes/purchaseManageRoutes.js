import express from 'express';
import { protect } from '../middleware/authMiddleware.js';
import { resolveBrandScope } from '../middleware/scopeMiddleware.js';
import { simpleRateLimit } from '../middleware/simpleRateLimit.js';
import { purchaseRegister } from '../controllers/purchaseRegisterController.js';
import * as c from '../controllers/purchaseManageController.js';
import { receiptUploadMiddleware } from '../utils/paymentReceipts.js';

const router = express.Router();
// Admin / Super Admin only. What an admin may do is decided by the permission rules (purchases.edit / delete / manage);
// the Super Admin can do everything. Every record is checked against the brand scope.
router.use(protect('admin', 'super_admin'));
router.use(resolveBrandScope);

router.get('/register', purchaseRegister);
router.get('/:kind/:id', c.get);
router.put('/:kind/:id', simpleRateLimit({ windowMs: 60_000, max: 60 }), c.edit);
router.delete('/:kind/:id', simpleRateLimit({ windowMs: 60_000, max: 30 }), c.remove);
router.post('/:kind/:id/pay', simpleRateLimit({ windowMs: 60_000, max: 60 }), receiptUploadMiddleware, c.pay);
router.post('/:kind/:id/payments/:paymentId/reverse', simpleRateLimit({ windowMs: 60_000, max: 30 }), c.reverse);
router.get('/:kind/:id/payments/:paymentId/slip', c.slip);
router.get('/:kind/:id/payments/:paymentId/receipt', c.receipt);

export default router;
