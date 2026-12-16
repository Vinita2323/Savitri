import React from 'react';
import { SuperAdminHeader } from '../components/SuperAdminHeader';
import PurchaseHeadsManager from '../../admin/purchases/PurchaseHeadsManager';

export const SuperAdminPurchaseHeads = () => (
  <div className="flex min-h-screen flex-col bg-[#f8fafc] font-sans text-slate-800">
    <SuperAdminHeader
      title="Purchase Heads & Sub-Heads"
      subtitle="Create and manage Purchase Heads (categories) and Sub-Heads (subcategories) used across Admin and Seller purchases."
      titleClassName="m-0 text-xl font-semibold tracking-tight text-[#1A2E0A] sm:text-2xl"
      subtitleClassName="m-0 mt-0.5 text-sm font-normal text-slate-500"
    />
    <div className="w-full flex-1 p-4 sm:p-6" data-testid="sa-purchase-heads">
      <PurchaseHeadsManager />
    </div>
  </div>
);

export default SuperAdminPurchaseHeads;
