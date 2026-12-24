import express from 'express';
import { protect } from '../middleware/authMiddleware.js';
import { resolveBrandScope } from '../middleware/scopeMiddleware.js';
import * as c from '../controllers/vendorController.js';
import { simpleRateLimit } from '../middleware/simpleRateLimit.js';
import { vendorDocUploadMiddleware } from '../utils/vendorDocuments.js';

const router = express.Router();
router.use(protect('admin', 'super_admin'));
router.use(resolveBrandScope);

router.get('/', c.listVendors);
router.post('/', c.createVendor);
router.get('/:id', c.getVendor);
router.put('/:id', c.updateVendor);
router.delete('/:id', c.deleteVendor);
router.post('/:id/documents', simpleRateLimit({ windowMs: 60_000, max: 40 }), vendorDocUploadMiddleware, c.addDocument);
router.get('/:id/documents/:docId', c.getDocument);
router.delete('/:id/documents/:docId', c.deleteDocument);

export default router;
