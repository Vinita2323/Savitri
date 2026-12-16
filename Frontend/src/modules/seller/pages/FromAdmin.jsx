import React, { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { sellerPurchaseService } from '../../../services/sellerPurchaseService';
import { subscribeRealtime } from '../../../services/financeSocket';

const inr = (v) => `₹${Number(v || 0).toLocaleString('en-IN')}`;
const day = (v) => new Date(v).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
const STATUS = { PENDING: 'Waiting for you', ACCEPTING: 'Being accepted', ACCEPTED: 'Accepted', REJECTED: 'Rejected', TAKING: 'Being taken back', TAKEN_BACK: 'Taken back by admin' };

/** Stock sent by the seller's admin. Accepting it adds it to the seller's products; rejecting it returns it to the admin. */
const FromAdmin = () => {
  const navigate = useNavigate();
  const [rows, setRows] = useState(null);
  const [busyId, setBusyId] = useState('');
  const [msg, setMsg] = useState('');
  const [error, setError] = useState('');

  const load = useCallback(() => sellerPurchaseService.fromAdmin()
    .then((r) => setRows(r.transfers || []))
    .catch((e) => setError(e.response?.data?.message || 'Could not load the stock from your admin.')), []);
  useEffect(() => { load(); }, [load]);
  useEffect(() => subscribeRealtime('seller', ['purchase:changed'], load), [load]);

  const act = async (t, accept) => {
    if (!accept && !window.confirm(`Reject ${t.quantity} unit(s) of "${t.productName}"? The stock will go back to your admin.`)) return;
    setBusyId(t.id); setMsg(''); setError('');
    try {
      const res = accept ? await sellerPurchaseService.acceptFromAdmin(t.id) : await sellerPurchaseService.rejectFromAdmin(t.id);
      setMsg(res.message);
    } catch (e) {
      setError(e.response?.data?.message || 'Something went wrong. Please try again.');
    } finally {
      await load();
      setBusyId('');
    }
  };

  return (
    <div className="w-full space-y-6 font-sans">
      <div>
        <h1 className="text-2xl font-semibold text-slate-900 tracking-tight">Stock from Admin</h1>
        <p className="text-sm text-slate-500 mt-1">Accept stock to add it to your Products. A new product arrives as Draft: set its price and publish it.</p>
      </div>

      {msg && (
        <div className="bg-emerald-50 border border-emerald-200 text-emerald-800 rounded-xl p-4 text-sm flex flex-wrap items-center justify-between gap-3">
          <span>{msg}</span>
          <button type="button" onClick={() => navigate('/seller/products')} className="bg-emerald-600 text-white text-xs font-semibold py-2 px-3 rounded-lg border-none cursor-pointer">Go to Products</button>
        </div>
      )}
      {error && <div className="bg-rose-50 border border-rose-200 text-rose-800 rounded-xl p-4 text-sm">{error}</div>}

      <div className="rounded-xl overflow-hidden shadow-sm border border-slate-200 bg-white">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="bg-slate-50 text-slate-500 text-xs uppercase tracking-wider">
                <th className="px-5 py-3">Product</th><th className="px-4 py-3">From</th><th className="px-4 py-3">Date</th><th className="px-4 py-3 text-right">Quantity</th><th className="px-4 py-3 text-right">Price / unit</th><th className="px-4 py-3 text-right">Amount</th><th className="px-4 py-3">Status</th><th className="px-5 py-3" />
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-slate-700">
              {!rows && !error && <tr><td colSpan={8} className="text-center py-8 text-slate-500">Loading…</td></tr>}
              {rows?.length === 0 && <tr><td colSpan={8} className="text-center py-8 text-slate-400">Your admin has not sent you any stock yet.</td></tr>}
              {rows?.map((t) => (
                <tr key={t.id}>
                  <td className="px-5 py-3">
                    <div className="flex items-center gap-3">
                      {t.image && <img src={t.image} alt="" className="w-10 h-10 rounded-lg object-cover border border-slate-200" />}
                      <div><span className="font-semibold text-slate-900">{t.productName}{t.variantTitle ? ` (${t.variantTitle})` : ''}</span><span className="block text-xs text-slate-400">{t.sku}</span></div>
                    </div>
                  </td>
                  <td className="px-4 py-3">{t.adminName}</td>
                  <td className="px-4 py-3 whitespace-nowrap">{day(t.date)}</td>
                  <td className="px-4 py-3 text-right font-semibold">{t.quantity}</td>
                  <td className="px-4 py-3 text-right">{inr(t.unitPrice)}</td>
                  <td className="px-4 py-3 text-right font-semibold">{inr(t.amount)}</td>
                  <td className="px-4 py-3">{STATUS[t.status] || t.status}</td>
                  <td className="px-5 py-3 text-right whitespace-nowrap">
                    {t.status === 'PENDING' && (
                      <div className="flex justify-end gap-2">
                        <button type="button" disabled={Boolean(busyId)} onClick={() => act(t, true)} className="bg-[#ff7526] hover:bg-[#e65507] text-white text-xs font-semibold py-2 px-3 rounded-lg border-none cursor-pointer disabled:opacity-60">{busyId === t.id ? 'Please wait…' : 'Accept'}</button>
                        <button type="button" disabled={Boolean(busyId)} onClick={() => act(t, false)} className="bg-white text-rose-600 text-xs font-semibold py-2 px-3 rounded-lg border border-rose-200 cursor-pointer disabled:opacity-60">Reject</button>
                      </div>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};

export default FromAdmin;
