import React from 'react';
import { SuperAdminHeader } from '../components/SuperAdminHeader';
import VendorsPage from '../../admin/vendors/VendorsPage';

export const SuperAdminVendors = () => (
  <div className="flex min-h-screen flex-col bg-[#f8fafc] font-sans text-slate-800">
    <SuperAdminHeader
      title="Vendors"
      subtitle="Your important suppliers, their contact and payment details, and what you have bought from them."
      titleClassName="m-0 text-xl font-semibold tracking-tight text-[#1A2E0A] sm:text-2xl"
      subtitleClassName="m-0 mt-0.5 text-sm font-normal text-slate-500"
    />
    <div className="w-full flex-1" data-testid="sa-vendors">
      <VendorsPage />
    </div>
  </div>
);

export default SuperAdminVendors;
