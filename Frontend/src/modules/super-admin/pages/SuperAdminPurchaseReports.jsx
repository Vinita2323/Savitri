import React, { useState } from 'react';
import { Navigate, useParams, useSearchParams } from 'react-router-dom';
import { SuperAdminHeader } from '../components/SuperAdminHeader';
import { useSuperAdmin } from '../context/SuperAdminContext';
import CategorizedPurchaseReport from '../../admin/purchases/CategorizedPurchaseReport';
import CategoryCards from '../components/purchase-reports/CategoryCards';
import CategoryReport from '../components/purchase-reports/CategoryReport';
import { CATEGORIES } from '../components/purchase-reports/shared';

/** Purchase Reports: pick a buyer category, then its purchase list, then one purchase's details. */
export const SuperAdminPurchaseReports = () => {
  const { category: fromPath } = useParams();
  const [params, setParams] = useSearchParams();
  // the chosen category is part of this page's own address (?type=admin), so opening it never depends on another route
  const category = fromPath || params.get('type') || '';
  const { selectedBrand, selectedBrandId } = useSuperAdmin();
  const brandName = selectedBrand?.name || 'All Regions';
  const [view, setView] = useState(params.get('view') === 'heads' ? 'heads' : 'category');

  if (category && !CATEGORIES[category]) return <Navigate to="/super-admin/purchase-reports" replace />;

  const tab = (key, label) => (
    <button
      type="button"
      onClick={() => { setView(key); setParams((p) => { const n = new URLSearchParams(p); if (key === 'heads') n.set('view', 'heads'); else n.delete('view'); return n; }, { replace: true }); }}
      className={`cursor-pointer rounded-lg border-0 px-3.5 py-2 text-[13px] font-bold ${view === key ? 'bg-white text-emerald-800 shadow-xs' : 'bg-transparent text-slate-500 hover:text-slate-800'}`}
    >
      {label}
    </button>
  );

  return (
    <div className="flex min-h-screen flex-col bg-[#f8fafc] font-sans text-slate-800">
      <SuperAdminHeader
        title={`${category ? CATEGORIES[category].reportTitle : 'Purchase Reports'} — ${brandName}`}
        subtitle={category ? CATEGORIES[category].subtitle : 'Admin, Seller and Employee purchases, kept separate.'}
        titleClassName="m-0 text-xl font-semibold tracking-tight text-[#1A2E0A] sm:text-2xl"
        subtitleClassName="m-0 mt-0.5 text-sm font-normal text-slate-500"
      />
      <div className="w-full flex-1 p-4 sm:p-6" data-testid="sa-purchase-reports">
        {category ? (
          <CategoryReport key={category} category={category} brandId={selectedBrandId} />
        ) : (
          <div className="space-y-4">
            <div className="inline-flex gap-1 rounded-xl bg-slate-100 p-1">
              {tab('category', 'By purchaser')}
              {tab('heads', 'By purchase head')}
            </div>
            {view === 'heads' ? <CategorizedPurchaseReport mode="super_admin" brandId={selectedBrandId} /> : <CategoryCards brandId={selectedBrandId} />}
          </div>
        )}
      </div>
    </div>
  );
};

export default SuperAdminPurchaseReports;
