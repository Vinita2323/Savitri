import mongoose from 'mongoose';
import AdminPurchase from '../models/AdminPurchase.model.js';
import { markRestrictedAdmin, requireBrandForWrite } from '../utils/restrictedAdmin.js';
import { isBrandAuthorizedForUser } from '../middleware/scopeMiddleware.js';
import express from 'express';
import { protect } from '../middleware/authMiddleware.js';
import { resolveBrandScope } from '../middleware/scopeMiddleware.js';
import { simpleRateLimit } from '../middleware/simpleRateLimit.js';
import * as c from '../controllers/adminPurchaseController.js';
import * as t from '../controllers/stockTransferController.js';
import { getAdminCategorizedPurchaseReport, exportAdminCategorizedPurchaseReport } from '../controllers/purchaseReportController.js';

const router = express.Router();

// Admin or Super Admin only. The brand scope is resolved from the verified token and database;
// an admin id or seller id in the request is never trusted.
router.use(protect('admin', 'super_admin'));
router.use(resolveBrandScope);
router.use(markRestrictedAdmin);
// one own purchase by id: a restricted admin only while its brand is still assigned to them
const ownBrandPurchase = async (req, res, next) => {
  try {
    if (!req.restricted || !mongoose.Types.ObjectId.isValid(req.params.id)) return next();
    const p = await AdminPurchase.findById(req.params.id).select('brandId adminId').lean();
    if (!p) return next();
    if (p.brandId && !(await isBrandAuthorizedForUser(req.user, p.brandId))) return res.status(404).json({ success: false, message: 'Purchase not found.' });
    if (!p.brandId && String(p.adminId) !== String(req.user.id)) return res.status(404).json({ success: false, message: 'Purchase not found.' });
    return next();
  } catch (e) { return next(e); }
};
router.use(async (req, res, next) => { try { await c.ensurePurchaseIndexes(); next(); } catch (e) { next(e); } });

// My store (the signed-in admin's own purchases)
router.get('/dashboard', c.adminPurchaseDashboard);
router.get('/reports/categorized/export', exportAdminCategorizedPurchaseReport);
router.get('/reports/categorized', getAdminCategorizedPurchaseReport);
router.get('/products', c.listEligibleProducts);
router.post('/products', requireBrandForWrite, simpleRateLimit({ windowMs: 60_000, max: 30 }), c.quickAddProduct);
router.get('/stock-updates', c.listStockUpdates);
router.get('/suppliers', c.listMySuppliers); // before '/:id'
router.post('/invoice', simpleRateLimit({ windowMs: 60_000, max: 60 }), c.invoiceUploadMiddleware, c.uploadInvoice);
router.post('/proof', simpleRateLimit({ windowMs: 60_000, max: 40 }), c.invoiceUploadMiddleware, c.uploadProofPhoto);

// Give stock from the admin's own store to an associated seller, and take it back (before '/:id')
router.get('/transfers', t.listTransfers);
router.post('/transfers', requireBrandForWrite, simpleRateLimit({ windowMs: 60_000, max: 60 }), t.createTransfer);
router.put('/transfers/:id/cancel', requireBrandForWrite, simpleRateLimit({ windowMs: 60_000, max: 60 }), t.cancelTransfer);

// Associated sellers' own purchases: READ ONLY (there is deliberately no write route here)
router.get('/sellers', c.listAssociatedSellers);
router.get('/sellers/purchases', c.listAssociatedSellerPurchases);
router.get('/sellers/purchases/:id', c.getAssociatedSellerPurchase);
router.get('/sellers/summary', c.sellerWiseSummary);

// Super Admin: every admin's purchases
router.get('/all', c.superListAdminPurchases);
router.get('/all/export', c.superExportAdminPurchases); // before '/all/:id'
router.get('/all/:id', c.superGetAdminPurchase);

router.get('/', c.listMyAdminPurchases);
router.post('/', requireBrandForWrite, simpleRateLimit({ windowMs: 60_000, max: 60 }), c.createAdminPurchase);
router.get('/:id', ownBrandPurchase, c.getAdminPurchase);
router.put('/:id/cancel', simpleRateLimit({ windowMs: 60_000, max: 60 }), ownBrandPurchase, c.cancelAdminPurchase);
router.get('/:id/invoice', ownBrandPurchase, c.downloadInvoice);
router.get('/:id/invoice/:n', ownBrandPurchase, c.downloadInvoice);
router.get('/:id/proof/:n', ownBrandPurchase, c.downloadProofPhoto);

export default router;
