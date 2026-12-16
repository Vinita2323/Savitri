import express from 'express';
import { protect } from '../middleware/authMiddleware.js';
import {
  ensurePurchaseHeadIndexes,
  listPurchaseHeads,
  createPurchaseHead,
  updatePurchaseHead,
  deletePurchaseHead,
  createPurchaseSubHead,
  updatePurchaseSubHead,
  deletePurchaseSubHead,
} from '../controllers/purchaseHeadController.js';

const router = express.Router();

router.use(async (req, res, next) => {
  try {
    await ensurePurchaseHeadIndexes();
    next();
  } catch (e) {
    next(e);
  }
});

// Dropdowns & management list (Sellers read active only; Admins/Super Admins can pass includeInactive=1)
router.get('/', protect('admin', 'super_admin', 'seller'), listPurchaseHeads);

// Sub-Head routes must appear before /:id
router.put('/sub-heads/:id', protect('admin', 'super_admin'), updatePurchaseSubHead);
router.delete('/sub-heads/:id', protect('admin', 'super_admin'), deletePurchaseSubHead);
router.post('/:headId/sub-heads', protect('admin', 'super_admin'), createPurchaseSubHead);

// Head CRUD (Super Admin & Admin)
router.post('/', protect('admin', 'super_admin'), createPurchaseHead);
router.put('/:id', protect('admin', 'super_admin'), updatePurchaseHead);
router.delete('/:id', protect('admin', 'super_admin'), deletePurchaseHead);

export default router;
