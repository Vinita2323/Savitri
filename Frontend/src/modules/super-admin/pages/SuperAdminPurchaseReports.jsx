import React from 'react';
import { SuperAdminHeader } from '../components/SuperAdminHeader';
import { useSuperAdmin } from '../context/SuperAdminContext';
import CategorizedPurchaseReport from '../../admin/purchases/CategorizedPurchaseReport';

export const SuperAdminPurchaseReports = () => {
  const { selectedBrand, selectedBrandId } = useSuperAdmin();
  const brandName = selectedBrand?.name || 'All Regions';

  return (
    <div className="flex min-h-screen flex-col bg-[#f8fafc] font-sans text-slate-800">
      <SuperAdminHeader
        title={`Purchase Reports — ${brandName}`}
        subtitle="Category-wise, subcategory-wise, and product-wise purchase quantities and amounts across Admin and Seller purchases."
        titleClassName="m-0 text-xl font-semibold tracking-tight text-[#1A2E0A] sm:text-2xl"
        subtitleClassName="m-0 mt-0.5 text-sm font-normal text-slate-500"
      />
      <div className="w-full flex-1 p-4 sm:p-6" data-testid="sa-purchase-reports">
        <CategorizedPurchaseReport mode="super_admin" brandId={selectedBrandId} />
      </div>
    </div>
  );
};

export default SuperAdminPurchaseReports;
