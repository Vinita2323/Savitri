import { protect } from '../middleware/authMiddleware.js';
import { optionalAuth } from '../middleware/optionalAuth.js';
import { resolveBrandScope } from '../middleware/scopeMiddleware.js';
import express from 'express';
import {
  getSupportSettings,
  getAdminSupportSettings,
  updateSupportSettings,
  resetBrandSupportSettings,
} from '../controllers/supportController.js';

const router = express.Router();

// public: a signed-in seller / captain gets their own brand's contacts
router.get('/', optionalAuth, getSupportSettings);

// Admin: "All Brands" edits the platform defaults, a selected brand edits that brand's seller / captain contacts
router.get('/admin', protect('admin', 'super_admin'), resolveBrandScope, getAdminSupportSettings);
router.put('/', protect('admin', 'super_admin'), resolveBrandScope, updateSupportSettings);
router.delete('/', protect('admin', 'super_admin'), resolveBrandScope, resetBrandSupportSettings);

export default router;
