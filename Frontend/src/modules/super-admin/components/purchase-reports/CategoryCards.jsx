import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight } from 'lucide-react';
import { superAdminService } from '../../../../services/superAdminService';
import { Notice, Spinner, btnGhost } from '../../../employee/components/ui';
import { CATEGORIES, DateFilter, inr, num, useDateFilter } from './shared';

export default function CategoryCards({ brandId }) {
  const filter = useDateFilter();
  const { from, to, invalid, dateQuery } = filter;
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [reload, setReload] = useState(0);

  useEffect(() => {
    if (invalid) return undefined;
    let live = true;
    setData(null); setError('');
    superAdminService.getPurchaseRecordSummary({ from, to, brandId })
      .then((r) => { if (live) setData(r.categories); })
      .catch((e) => { if (live) setError(e.response?.data?.message || 'Could not load the purchase summary.'); });
    return () => { live = false; };
  }, [from, to, brandId, invalid, reload]);

  return (
    <div className="space-y-4">
      <DateFilter filter={filter} />
      {error && <Notice type="error">{error} <button type="button" className={`${btnGhost} ml-2`} onClick={() => setReload((n) => n + 1)}>Try again</button></Notice>}
      {!data && !error && !invalid && <Spinner />}
      {data && !invalid && (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
          {Object.entries(CATEGORIES).map(([key, c]) => {
            const s = data[key];
            return (
              <Link key={key} to={`/super-admin/purchase-reports?type=${key}&${dateQuery}`} data-testid={`pr-card-${key}`} className={`block rounded-2xl border-2 bg-white p-5 no-underline shadow-xs transition hover:-translate-y-0.5 hover:shadow-md ${c.card}`}>
                <div className="flex items-center justify-between gap-2">
                  <span className="flex items-center gap-2.5 text-[15px] font-extrabold text-slate-900"><span className={`flex h-9 w-9 items-center justify-center rounded-xl ${c.chip}`}><c.icon size={17} /></span>{c.title}</span>
                  <ArrowRight size={17} className="text-slate-400" />
                </div>
                <p className="m-0 mt-4 text-[11px] font-semibold uppercase tracking-wide text-slate-400">Total purchase amount</p>
                <p className="m-0 mt-0.5 text-2xl font-black text-slate-900">{inr(s.totalAmount)}</p>
                <dl className="m-0 mt-4 grid grid-cols-3 gap-2 border-t border-slate-100 pt-3">
                  {[['Transactions', s.totalPurchases], ['Products', s.totalProducts], [key === 'employee' ? 'Quantity (kg)' : 'Quantity', s.totalQuantity]].map(([l, v]) => (
                    <div key={l}><dt className="text-[11px] font-semibold text-slate-400">{l}</dt><dd className="m-0 text-[15px] font-bold text-slate-800">{num(v)}</dd></div>
                  ))}
                </dl>
              </Link>
            );
          })}
        </div>
      )}
    </div>
  );
}
