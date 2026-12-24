import React, { useCallback } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Leaf, ShieldCheck, Store } from 'lucide-react';
import { inputCls, todayIST } from '../../../employee/components/ui';

export const CATEGORIES = {
  admin: { title: 'Admin Purchases', reportTitle: 'Admin Purchase Report', role: 'Admin', icon: ShieldCheck, subtitle: 'Purchases made by Admins (including Super Admin) for their own store.', card: 'border-indigo-200 hover:border-indigo-400', chip: 'bg-indigo-50 text-indigo-700', quantityLabel: 'Total quantity' },
  seller: { title: 'Seller Purchases', reportTitle: 'Seller Purchase Report', role: 'Seller', icon: Store, subtitle: 'Stock purchases recorded by Sellers.', card: 'border-orange-200 hover:border-orange-400', chip: 'bg-orange-50 text-orange-700', quantityLabel: 'Total quantity' },
  employee: { title: 'Employee Purchases', reportTitle: 'Employee Purchase Report', role: 'Employee', icon: Leaf, subtitle: 'Dung purchased from farmers by Employees.', card: 'border-emerald-200 hover:border-emerald-400', chip: 'bg-emerald-50 text-emerald-700', quantityLabel: 'Total quantity (kg)' },
};

export const inr = (v) => new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 2 }).format(Number(v) || 0);
export const num = (v) => (Number(v) || 0).toLocaleString('en-IN', { maximumFractionDigits: 3 });
export const dmy = (d) => (d ? new Date(`${d}T00:00:00`).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' }) : '—');

const DAY = 86400000;
const iso = (t) => new Date(t).toISOString().slice(0, 10);

export const RANGES = { today: 'Today', yesterday: 'Yesterday', this_week: 'This week', this_month: 'This month', last_month: 'Last month', custom: 'Custom range', all: 'All time' };

/** Calendar days in India; weeks start on Monday. */
export const datesFor = (range, from, to) => {
  const today = todayIST();
  const t = Date.parse(`${today}T00:00:00Z`);
  const [y, m] = today.split('-').map(Number);
  switch (range) {
    case 'today': return { from: today, to: today };
    case 'yesterday': return { from: iso(t - DAY), to: iso(t - DAY) };
    case 'this_week': return { from: iso(t - ((new Date(t).getUTCDay() + 6) % 7) * DAY), to: today };
    case 'this_month': return { from: `${today.slice(0, 7)}-01`, to: today };
    case 'last_month': return { from: iso(Date.UTC(y, m - 2, 1)), to: iso(Date.UTC(y, m - 1, 0)) };
    case 'custom': return { from, to };
    default: return { from: '', to: '' };
  }
};

/** The date filter lives in the address bar, so it carries over from the cards to a report and survives a refresh. */
export const useDateFilter = () => {
  const [params, setParams] = useSearchParams();
  const range = RANGES[params.get('range')] ? params.get('range') : 'this_month';
  const { from, to } = datesFor(range, params.get('from') || '', params.get('to') || '');
  const change = useCallback((patch) => setParams((p) => {
    const next = new URLSearchParams(p);
    Object.entries(patch).forEach(([k, v]) => (v ? next.set(k, v) : next.delete(k)));
    return next;
  }, { replace: true }), [setParams]);
  const invalid = Boolean(from && to && from > to);
  const dateQuery = new URLSearchParams(range === 'custom' ? { range, from, to } : { range }).toString();
  return { range, from, to, change, invalid, dateQuery };
};

export const DateFilter = ({ filter }) => {
  const { range, from, to, change, invalid } = filter;
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap gap-1.5" role="group" aria-label="Date range">
        {Object.entries(RANGES).map(([key, label]) => (
          <button
            key={key}
            type="button"
            aria-pressed={range === key}
            onClick={() => change(key === 'custom' ? { range: key, from, to } : { range: key, from: '', to: '' })}
            className={`cursor-pointer rounded-full border px-3 py-1.5 text-[12.5px] font-semibold ${range === key ? 'border-emerald-600 bg-emerald-600 text-white' : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'}`}
          >
            {label}
          </button>
        ))}
      </div>
      {range === 'custom' && (
        <div className="flex flex-wrap items-center gap-2">
          <label className="text-[12px] font-semibold text-slate-600">From <input type="date" className={`${inputCls} mt-1`} value={from} onChange={(e) => change({ from: e.target.value })} /></label>
          <label className="text-[12px] font-semibold text-slate-600">To <input type="date" className={`${inputCls} mt-1`} value={to} onChange={(e) => change({ to: e.target.value })} /></label>
        </div>
      )}
      {invalid && <p className="m-0 text-[12.5px] font-semibold text-rose-600">The start date is after the end date.</p>}
    </div>
  );
};
