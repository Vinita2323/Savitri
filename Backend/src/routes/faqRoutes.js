import { protect } from '../middleware/authMiddleware.js';
import { optionalAuth } from '../middleware/optionalAuth.js';
import { resolveBrandScope } from '../middleware/scopeMiddleware.js';
import express from 'express';
import {
  getPublicFaqs,
  getAdminFaqs,
  createFaq,
  updateFaq,
  deleteFaq
} from '../controllers/faqController.js';

const router = express.Router();

// Public: platform FAQs, plus the signed-in seller's / captain's own brand FAQs
router.get('/', optionalAuth, getPublicFaqs);

// Admin: "All Brands" manages the platform-wide FAQs, a selected brand manages that brand's own
const admin = [protect('admin', 'super_admin'), resolveBrandScope];
router.get('/admin', ...admin, getAdminFaqs);
router.post('/', ...admin, createFaq);
router.put('/:id', ...admin, updateFaq);
router.delete('/:id', ...admin, deleteFaq);

export default router;
