import React from 'react';
import { SuperAdminHeader } from '../components/SuperAdminHeader';
import { useSuperAdmin } from '../context/SuperAdminContext';
import adminPurchaseService from '../../../services/adminPurchaseService';
import { History } from '../../admin/purchases/PurchaseViews';

/** Super Admin: every Admin's purchases (brand-scoped, read only). Seller purchases stay on the Seller Purchases page. */
export const SuperAdminAdminPurchases = () => {
  const { selectedBrandId, isAllScope, selectedBrand } = useSuperAdmin();
  const brandName = isAllScope ? 'All Brands' : (selectedBrand?.name || 'Selected Brand');
  return (
    <div className="flex min-h-screen flex-col bg-[#f8fafc] font-sans text-slate-800">
      <SuperAdminHeader
        title={`Admin Purchases — ${brandName}`}
        subtitle="Stock bought by admins across their assigned brands. Seller purchases are on the Seller Purchases page."
        titleClassName="m-0 text-xl font-semibold tracking-tight text-[#1A2E0A] sm:text-2xl"
        subtitleClassName="m-0 mt-0.5 text-sm font-normal text-slate-500"
      />
      <div className="w-full flex-1 p-4 sm:p-6" data-testid="sa-admin-purchases">
        <History
          key={selectedBrandId}
          listFn={adminPurchaseService.allAdminPurchases}
          detailFetcher={adminPurchaseService.adminPurchaseDetail}
          showAdmin
          showBrand
          showBrandFilter={isAllScope}
          readOnlyDetail
          exportExcel={adminPurchaseService.exportAdminPurchases}
          invoiceLoaderFor={(id, dl, n) => adminPurchaseService.invoiceBlob(id, dl, n)}
        />
      </div>
    </div>
  );
};

export default SuperAdminAdminPurchases;
