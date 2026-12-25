import { markRestrictedAdmin, requireBrandForWrite } from '../utils/restrictedAdmin.js';
import { posBrandGuard } from '../middleware/posBrandGuard.js';
import { sellerPosGuard } from '../middleware/sellerPosGuard.js';
import express from 'express';
import { protect } from '../middleware/authMiddleware.js';
import {
  getPosStores,
  getPosProducts,
  searchPosCustomers,
  createPosCustomer,
  calculatePosBill,
  completeCounterSale,
  createPosDeliveryOrder,
  saveHeldBill,
  getHeldBills,
  deleteHeldBill,
  getPosHistory,
  getPosDashboardSummary,
} from '../controllers/posController.js';

import { resolveBrandScope } from '../middleware/scopeMiddleware.js';

const router = express.Router();

// Admins and the Super Admin work within their brand; a seller works only in their own shop
router.use(protect('admin', 'super_admin', 'super-admin', 'seller'));
const adminOnly = (mw) => (req, res, next) => (req.user.role === 'seller' ? next() : mw(req, res, next));
router.use((req, res, next) => (req.user.role === 'seller' ? sellerPosGuard(req, res, next) : next()));
router.use(adminOnly(resolveBrandScope), adminOnly(markRestrictedAdmin), adminOnly(posBrandGuard));
const brandForWrite = adminOnly(requireBrandForWrite);

// Store & Inventory
router.get('/stores', getPosStores);
router.get('/products', getPosProducts);

// Customer management
router.get('/customers', searchPosCustomers);
router.post('/customers', brandForWrite, createPosCustomer);

// Server-side calculation & validation
router.post('/calculate', calculatePosBill);

// Transactions
router.post('/counter-sale', brandForWrite, completeCounterSale);
router.post('/delivery-order', brandForWrite, createPosDeliveryOrder);

// Held Bills & Drafts
router.get('/hold', getHeldBills);
router.post('/hold', brandForWrite, saveHeldBill);
router.delete('/hold/:id', deleteHeldBill);

// Reports & Audit History
router.get('/history', getPosHistory);
router.get('/dashboard-summary', getPosDashboardSummary);

export default router;
