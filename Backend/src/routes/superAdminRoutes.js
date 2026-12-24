import { getDashboardOverview } from '../controllers/superAdminOverviewController.js';
import express from 'express';
import { protect } from '../middleware/authMiddleware.js';
import { resolveBrandScope } from '../middleware/scopeMiddleware.js';
import {
  getFinancialDashboardStats,
  getLedgerTransactions,
  getPayoutRequests,
  getPayoutRequestById,
  approvePayout,
  rejectPayout,
  processPayout,
  getSellerSettlements,
  getCaptainSettlements,
  createFinancialAdjustment,
  getFinancialAdjustments,
  getRefunds,
  processRefund,
  getAuditLogs,
  getFinancialReports,
  getSuperAdminStores,
  getSuperAdminStoreById,
  getSuperAdminInventory,
  adjustSuperAdminInventoryStock,
  getSuperAdminDeliveryPartners,
} from '../controllers/superAdminFinancialController.js';
import {
  listSellerCommissions,
  getCommissionHistory,
  setSellerCommission,
  resetSellerCommission,
  getSellerCommissionHistory,
} from '../controllers/sellerCommissionController.js';

import {
  getSuperAdminSellerPurchases,
  exportSuperAdminSellerPurchases,
  getSuperAdminSellerPurchaseReport,
} from '../controllers/sellerPurchaseController.js';
import {
  getSuperAdminCategorizedPurchaseReport,
  exportSuperAdminCategorizedPurchaseReport,
} from '../controllers/purchaseReportController.js';

import {
  getPurchaseRecordSummary,
  listPurchaseRecords,
  getPurchaseRecord,
  exportPurchaseRecord,
  exportPurchaseRecords,
} from '../controllers/purchaseCategoryReportController.js';

const router = express.Router();

// Strict security: Most routes REQUIRE super_admin role
const superAdminAuth = protect('super_admin');
// Payout & refund routes also accessible by admin role
const payoutAuth = protect('admin', 'super_admin');

// Attach brand & region scope resolution to all super-admin endpoints
// Authenticate first so brand authorization can see the user; routes below add stricter role checks.
router.use(protect('admin', 'super_admin'));
router.use(resolveBrandScope);

// Financial Dashboard (accessible by admin + super_admin)
router.get('/dashboard/metrics', payoutAuth, getFinancialDashboardStats);
router.get('/dashboard/overview', superAdminAuth, getDashboardOverview);

// Central Transaction Ledger
router.get('/transactions', superAdminAuth, getLedgerTransactions);

// Payout Management (accessible by admin + super_admin)
router.get('/payouts', payoutAuth, getPayoutRequests);
router.get('/payouts/:id', payoutAuth, getPayoutRequestById);
router.put('/payouts/:id/approve', payoutAuth, approvePayout);
router.put('/payouts/:id/reject', payoutAuth, rejectPayout);
router.put('/payouts/:id/process', payoutAuth, processPayout);

// Seller purchases (restocks recorded by sellers), brand scoped
router.get('/seller-purchases/export', superAdminAuth, exportSuperAdminSellerPurchases);
router.get('/seller-purchases/report', superAdminAuth, getSuperAdminSellerPurchaseReport);
router.get('/seller-purchases', superAdminAuth, getSuperAdminSellerPurchases);

// Purchase-wise reports, kept separate per buyer: admin / seller / employee
router.get('/purchase-records/summary', superAdminAuth, getPurchaseRecordSummary);
router.get('/purchase-records/:category/export', superAdminAuth, exportPurchaseRecords);
router.get('/purchase-records/:category/:id/export', superAdminAuth, exportPurchaseRecord);
router.get('/purchase-records/:category/:id', superAdminAuth, getPurchaseRecord);
router.get('/purchase-records/:category', superAdminAuth, listPurchaseRecords);

// Categorized purchase reports (Admin + Seller purchases by Head, Sub-Head and Product)
router.get('/purchase-reports/export', superAdminAuth, exportSuperAdminCategorizedPurchaseReport);
router.get('/purchase-reports', superAdminAuth, getSuperAdminCategorizedPurchaseReport);

// Settlements
router.get('/settlements/sellers', superAdminAuth, getSellerSettlements);
router.get('/settlements/captains', superAdminAuth, getCaptainSettlements);

// Commission Authority
// Seller commissions: Admin and Super Admin both manage them (brand scope enforced in the controller)
router.get('/commissions', payoutAuth, listSellerCommissions);
router.get('/commissions/history', payoutAuth, getCommissionHistory);
router.put('/sellers/:sellerId/commission', payoutAuth, setSellerCommission);
router.post('/sellers/:sellerId/commission/reset', payoutAuth, resetSellerCommission);
router.get('/sellers/:sellerId/commission/history', payoutAuth, getSellerCommissionHistory);

// Financial Adjustments
router.get('/financial-adjustments', superAdminAuth, getFinancialAdjustments);
router.post('/financial-adjustments', superAdminAuth, createFinancialAdjustment);

// Refunds (accessible by admin + super_admin)
router.get('/refunds', payoutAuth, getRefunds);
router.put('/refunds/:id/process', payoutAuth, processRefund);

// Financial Reports
router.get('/reports', superAdminAuth, getFinancialReports);

// Financial Audit Logs
router.get('/audit-logs', superAdminAuth, getAuditLogs);

// Operations & Inventory (Brand/Region Scoped)
router.get('/stores', payoutAuth, getSuperAdminStores);
router.get('/stores/:id', payoutAuth, getSuperAdminStoreById);
router.get('/inventory', payoutAuth, getSuperAdminInventory);
router.post('/inventory/adjust', superAdminAuth, adjustSuperAdminInventoryStock);
router.get('/delivery-partners', payoutAuth, getSuperAdminDeliveryPartners);

export default router;
