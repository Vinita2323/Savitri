import React from 'react';
import { SuperAdminHeader } from '../components/SuperAdminHeader';
import { useSuperAdmin } from '../context/SuperAdminContext';
import AllOrdersView from '../../../components/AllOrdersView';

export const SuperAdminOrders = () => {
  const { selectedBrand, selectedBrandId, isAllScope } = useSuperAdmin();
  const brandName = isAllScope ? 'All Brands' : (selectedBrand?.name || 'Selected Brand');

  return (
    <div className="flex min-h-screen flex-col bg-[#f8fafc] font-sans text-slate-800">
      <SuperAdminHeader
        showBack
        title={`All Orders — ${brandName}`}
        subtitle={
          isAllScope
            ? 'Consolidated customer orders across every authorized brand. Use the Brand Filter below or switch brand in the sidebar.'
            : `Complete read-only view of customer orders belonging to ${brandName}.`
        }
        titleClassName="m-0 text-xl font-semibold tracking-tight text-[#1A2E0A] sm:text-2xl"
        subtitleClassName="m-0 mt-0.5 text-sm font-normal text-slate-500"
      />
      <div className="w-full flex-1 p-4 sm:p-6">
        <AllOrdersView
          brandKey={selectedBrandId}
          brandLabel={brandName}
          showBrandFilter={isAllScope}
        />
      </div>
    </div>
  );
};

export default SuperAdminOrders;
