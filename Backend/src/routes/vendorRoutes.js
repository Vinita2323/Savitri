import express from 'express';
import { protect } from '../middleware/authMiddleware.js';
import { resolveBrandScope } from '../middleware/scopeMiddleware.js';
import * as c from '../controllers/vendorController.js';

const router = express.Router();
router.use(protect('admin', 'super_admin'));
router.use(resolveBrandScope);

router.get('/', c.listVendors);
router.post('/', c.createVendor);
router.get('/:id', c.getVendor);
router.put('/:id', c.updateVendor);
router.delete('/:id', c.deleteVendor);

export default router;
