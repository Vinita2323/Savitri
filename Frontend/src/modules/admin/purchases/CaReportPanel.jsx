import React, { useMemo, useState } from 'react';
import { FileSpreadsheet, FileText, Loader2, ShieldCheck } from 'lucide-react';
import API from '../../../services/api';

const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const presets = () => {
  const now = new Date(); const y = now.getFullYear(); const m = now.getMonth();
  const fyStart = m >= 3 ? y : y - 1;
  const q = Math.floor(m / 3);
  return {
    this_month: ['This month', iso(new Date(y, m, 1)), iso(now)],
    last_month: ['Last month', iso(new Date(y, m - 1, 1)), iso(new Date(y, m, 0))],
    quarter: ['This quarter', iso(new Date(y, q * 3, 1)), iso(now)],
    fy: [`This financial year (${fyStart}-${String(fyStart + 1).slice(2)})`, `${fyStart}-04-01`, iso(now)],
    last_fy: [`Last financial year (${fyStart - 1}-${String(fyStart).slice(2)})`, `${fyStart - 1}-04-01`, `${fyStart}-03-31`],
    month: ['Choose a month', null, null],
    custom: ['Custom dates', null, null],
  };
};

/** One place to hand the books to the CA: every purchase in a period as a styled Excel workbook or a PDF. */
export default function CaReportPanel({ brandId = '' }) {
  const P = useMemo(presets, []);
  const [preset, setPreset] = useState('fy');
  const [from, setFrom] = useState(P.fy[1]);
  const [to, setTo] = useState(P.fy[2]);
  const [month, setMonth] = useState(iso(new Date()).slice(0, 7));
  const [kind, setKind] = useState('all');
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');

  const applyMonth = (v) => {
    setMonth(v);
    if (!/^\d{4}-\d{2}$/.test(v)) return;
    const [y, m] = v.split('-').map(Number);
    setFrom(`${v}-01`); setTo(iso(new Date(y, m, 0)));
  };
  const pick = (k) => { setPreset(k); if (k === 'month') applyMonth(month); else if (P[k][1]) { setFrom(P[k][1]); setTo(P[k][2]); } };

  const download = async (format) => {
    setError('');
    if (!from || !to) return setError('Choose the start and end date.');
    if (from > to) return setError('The start date is after the end date.');
    setBusy(format);
    try {
      const res = await API.get('/purchase-manage/register', { params: { from, to, kind, format, ...(brandId ? { brandId } : {}) }, responseType: 'blob' });
      const url = URL.createObjectURL(res.data);
      const a = document.createElement('a');
      a.href = url; a.download = preset === 'month' ? `purchase-report_${month}.${format}` : `purchase-register_${from}_to_${to}.${format}`;
      document.body.appendChild(a); a.click(); a.remove(); URL.revokeObjectURL(url);
    } catch (e) {
      let msg = 'Could not create the report. Please try again.';
      try { const t = await e.response?.data?.text?.(); if (t) msg = JSON.parse(t).message || msg; } catch { /* keep default */ }
      setError(msg);
    } finally { setBusy(''); }
  };

  const field = 'w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-[13px] text-slate-800';
  return (
    <section className="rounded-2xl border border-indigo-100 bg-gradient-to-br from-indigo-50 via-white to-sky-50 p-4 sm:p-5" data-testid="ca-report-panel">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 className="m-0 text-[15px] font-extrabold text-slate-900">Purchase register for your CA</h3>
          <p className="m-0 mt-0.5 text-[12.5px] text-slate-500">Every purchase with supplier, invoice, GST, payments and balance due, ready to share.</p>
        </div>
        <span className="inline-flex items-center gap-1.5 rounded-full bg-white px-2.5 py-1 text-[11.5px] font-semibold text-slate-600 border border-slate-200"><ShieldCheck size={13} className="text-emerald-600" /> Cancelled purchases are left out</span>
      </div>

      <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <label className="block text-[12px] font-semibold text-slate-600">Period
          <select className={`${field} mt-1`} value={preset} onChange={(e) => pick(e.target.value)}>{Object.entries(P).map(([k, v]) => <option key={k} value={k}>{v[0]}</option>)}</select>
        </label>
        {preset === 'month' ? (
          <label className="block text-[12px] font-semibold text-slate-600 sm:col-span-2">Month
            <input type="month" className={`${field} mt-1`} value={month} onChange={(e) => applyMonth(e.target.value)} />
          </label>
        ) : (
          <>
            <label className="block text-[12px] font-semibold text-slate-600">From
              <input type="date" className={`${field} mt-1`} value={from} max={to || undefined} onChange={(e) => { setPreset('custom'); setFrom(e.target.value); }} />
            </label>
            <label className="block text-[12px] font-semibold text-slate-600">To
              <input type="date" className={`${field} mt-1`} value={to} min={from || undefined} onChange={(e) => { setPreset('custom'); setTo(e.target.value); }} />
            </label>
          </>
        )}
        <label className="block text-[12px] font-semibold text-slate-600">Include
          <select className={`${field} mt-1`} value={kind} onChange={(e) => setKind(e.target.value)}>
            <option value="all">All purchases</option><option value="admin">Admin purchases</option><option value="seller">Seller purchases</option><option value="dung">Dung purchases</option>
          </select>
        </label>
      </div>

      <div className="mt-4 flex flex-wrap items-center gap-2.5">
        <button type="button" disabled={!!busy} onClick={() => download('xlsx')} className="inline-flex items-center gap-2 rounded-xl border-0 bg-emerald-600 px-4 py-2.5 text-[13px] font-bold text-white cursor-pointer hover:bg-emerald-700 disabled:opacity-60">
          {busy === 'xlsx' ? <Loader2 size={16} className="animate-spin" /> : <FileSpreadsheet size={16} />} Download Excel
        </button>
        <button type="button" disabled={!!busy} onClick={() => download('pdf')} className="inline-flex items-center gap-2 rounded-xl border-0 bg-indigo-600 px-4 py-2.5 text-[13px] font-bold text-white cursor-pointer hover:bg-indigo-700 disabled:opacity-60">
          {busy === 'pdf' ? <Loader2 size={16} className="animate-spin" /> : <FileText size={16} />} Download PDF
        </button>
        <span className="text-[12px] text-slate-500">Excel has 8 sheets: summary, register, item details, supplier, head and month totals, GST and payments.</span>
      </div>
      {error && <p className="m-0 mt-3 rounded-lg bg-rose-50 px-3 py-2 text-[12.5px] font-semibold text-rose-700">{error}</p>}
    </section>
  );
}
