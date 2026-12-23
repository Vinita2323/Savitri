import React, { useState } from 'react';
import { SuperAdminHeader } from '../components/SuperAdminHeader';
import PurchaseForm from '../../admin/purchases/PurchaseForm';
import MyStock from '../../admin/purchases/MyStock';
import { History, PurchaseDetail } from '../../admin/purchases/PurchaseViews';
import { Notice } from '../../employee/components/ui';
import { fmtMoney } from '../../admin/purchases/purchaseUi';

const TABS = [['new', 'Add purchase'], ['history', 'My purchases'], ['stock', 'My stock']];

/** Super Admin: buy stock for the platform's own store (the same form an Admin uses). Stock goes up as soon as the purchase is saved. */
export const SuperAdminAddPurchase = () => {
  const [tab, setTab] = useState('new');
  const [saved, setSaved] = useState(null);
  const [openId, setOpenId] = useState(null);
  const [version, setVersion] = useState(0);
  const bump = () => setVersion((v) => v + 1);
  return (
    <div className="flex min-h-screen flex-col bg-[#f8fafc] font-sans text-slate-800">
      <SuperAdminHeader
        title="Add Purchase / Stock"
        subtitle="Record stock you buy for the platform's own products. The product's stock is updated when you save."
        titleClassName="m-0 text-xl font-semibold tracking-tight text-[#1A2E0A] sm:text-2xl"
        subtitleClassName="m-0 mt-0.5 text-sm font-normal text-slate-500"
      />
      <div className="w-full flex-1 p-4 sm:p-6 space-y-5" data-testid="sa-add-purchase">
        <div className="flex flex-wrap gap-1.5">
          {TABS.map(([k, l]) => (
            <button key={k} type="button" data-testid={`sa-pm-tab-${k}`} aria-pressed={tab === k} onClick={() => { setTab(k); setSaved(null); }} className={`px-4 py-2 rounded-xl text-sm font-bold border cursor-pointer ${tab === k ? 'bg-emerald-600 text-white border-emerald-600' : 'bg-white text-slate-600 border-slate-200 hover:border-slate-300'}`}>{l}</button>
          ))}
        </div>

        {tab === 'new' && (saved ? (
          <div className="space-y-3" data-testid="pm-saved">
            <Notice type="success">{saved.duplicate ? 'This purchase was already recorded earlier, so nothing was added again.' : 'Purchase recorded and stock updated.'} <b data-testid="pm-saved-id">{saved.purchase.purchaseId}</b> · {fmtMoney(saved.purchase.finalPaise)}</Notice>
            <div className="flex flex-wrap gap-2">
              <button type="button" className="px-4 py-2 rounded-xl text-sm font-bold border border-slate-200 bg-white cursor-pointer" onClick={() => setOpenId(saved.purchase.id)}>View details</button>
              <button type="button" data-testid="pm-another" className="px-4 py-2 rounded-xl text-sm font-bold bg-emerald-600 text-white border-0 cursor-pointer" onClick={() => setSaved(null)}>Add another purchase</button>
              <button type="button" className="px-4 py-2 rounded-xl text-sm font-bold border border-slate-200 bg-white cursor-pointer" onClick={() => { setSaved(null); setTab('stock'); }}>See my stock</button>
            </div>
          </div>
        ) : <PurchaseForm onSaved={(purchase, duplicate) => { setSaved({ purchase, duplicate }); bump(); }} />)}
        {tab === 'history' && <History version={version} onChanged={bump} />}
        {tab === 'stock' && <MyStock key={version} />}
        {openId && <PurchaseDetail id={openId} onClose={() => setOpenId(null)} onChanged={bump} />}
      </div>
    </div>
  );
};

export default SuperAdminAddPurchase;
