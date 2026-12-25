import React, { lazy, Suspense } from 'react';
import { Routes, Route, Navigate } from 'react-router-dom';
import ProtectedRoute from '../../../components/ProtectedRoute';
import PageSkeleton from '../../../components/PageSkeleton';
import SellerLayout from '../components/layout/SellerLayout';
// import SellerMembershipGate from '../components/SellerMembershipGate';

const Dashboard = lazy(() => import('../pages/Dashboard'));
const SellerLogin = lazy(() => import('../pages/auth/SellerLogin'));
const SellerRegister = lazy(() => import('../pages/auth/SellerRegister'));
const SellerUnderReview = lazy(() => import('../pages/auth/SellerUnderReview'));
const Products = lazy(() => import('../pages/Products'));
const AddProduct = lazy(() => import('../pages/AddProduct'));
const BulkUpload = lazy(() => import('../pages/BulkUpload'));
const Orders = lazy(() => import('../pages/Orders'));
const Inventory = lazy(() => import('../pages/Inventory'));
const Purchases = lazy(() => import('../pages/Purchases'));
const FromAdmin = lazy(() => import('../pages/FromAdmin'));
const Dispatch = lazy(() => import('../pages/Dispatch'));
const Customers = lazy(() => import('../pages/Customers'));
const Reports = lazy(() => import('../pages/Reports'));
const Settings = lazy(() => import('../pages/Settings'));
const Wallet = lazy(() => import('../pages/Wallet'));
const Return = lazy(() => import('../pages/Return'));
// const SellerMembership = lazy(() => import('../pages/SellerMembership'));
const SellerPolicyPage = lazy(() => import('../pages/SellerPolicyPage'));
const SellerSupport = lazy(() => import('../pages/SellerSupport'));
const SellerReferral = lazy(() => import('../pages/SellerReferral'));
const PosBillingPage = lazy(() => import('../../admin/pos-billing/pages/PosBillingPage'));
const PosHistoryPage = lazy(() => import('../../admin/pos-billing/pages/PosHistoryPage').then((m) => ({ default: m.PosHistoryPage })));

const SellerRoutes = () => {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Routes>
        {/* Public Auth & Policy Routes */}
        <Route path="login" element={<SellerLogin />} />
        <Route path="register" element={<SellerRegister />} />
        <Route path="under-review" element={<SellerUnderReview />} />
        <Route path="terms" element={<SellerPolicyPage />} />
        <Route path="privacy" element={<SellerPolicyPage />} />
        <Route path="support" element={<SellerSupport />} />
        <Route path="faqs" element={<SellerSupport />} />
        
        {/* Protected Layout Routes */}
        <Route element={<ProtectedRoute role="seller" redirectPath="/seller/login" />}>
          {/* Membership gate disabled — sellers can access panel without membership */}
          {/* <Route element={<SellerMembershipGate />}> */}
          <Route element={<SellerLayout />}>
            <Route path="dashboard" element={<Dashboard />} />
            <Route path="orders" element={<Orders />} />
            <Route path="pos" element={<PosBillingPage />} />
            <Route path="pos/history" element={<PosHistoryPage />} />
            {/* Category & Subcategory routes disabled for Sellers in Multi-vendor setup */}
            <Route path="category" element={<Navigate to="/seller/dashboard" replace />} />
            <Route path="categories" element={<Navigate to="/seller/dashboard" replace />} />
            <Route path="subcategory" element={<Navigate to="/seller/dashboard" replace />} />
            <Route path="subcategories" element={<Navigate to="/seller/dashboard" replace />} />
            
            {/* Product Group */}
            <Route path="product/add" element={<AddProduct />} />
            <Route path="products/add" element={<AddProduct />} />
            <Route path="products/bulk-upload" element={<BulkUpload />} />
            <Route path="product/bulk-upload" element={<BulkUpload />} />
            <Route path="product/edit/:id" element={<AddProduct />} />
            <Route path="products/edit/:id" element={<AddProduct />} />
            <Route path="taxes" element={<Navigate to="/seller/dashboard" replace />} />
            <Route path="products" element={<Products />} />
            <Route path="product/list" element={<Products />} />
            <Route path="stock-management" element={<Inventory />} />
            <Route path="inventory" element={<Inventory />} />
            <Route path="purchases" element={<Purchases />} />
            <Route path="from-admin" element={<FromAdmin />} />

            {/* Finance & CRM */}
            <Route path="wallet" element={<Wallet />} />
            <Route path="refer-earn" element={<SellerReferral />} />
            <Route path="referral" element={<SellerReferral />} />
            <Route path="reports" element={<Reports />} />
            <Route path="reports/sales" element={<Reports />} />
            <Route path="return" element={<Return />} />
            <Route path="returns" element={<Return />} />
            
            {/* Other modules */}
            <Route path="dispatch" element={<Dispatch />} />
            <Route path="customers" element={<Customers />} />
            <Route path="settings" element={<Settings />} />
            <Route path="help" element={<SellerSupport />} />
            
            {/* Redirect root to dashboard */}
            <Route index element={<Navigate to="dashboard" replace />} />
            <Route path="*" element={<Navigate to="dashboard" replace />} />
          </Route>
          {/* </Route> */}
        </Route>

        {/* Membership page commented out — redirect to dashboard */}
        <Route element={<ProtectedRoute role="seller" redirectPath="/seller/login" />}>
          <Route path="membership" element={<Navigate to="/seller/dashboard" replace />} />
        </Route>
      </Routes>
    </Suspense>
  );
};

export default SellerRoutes;
