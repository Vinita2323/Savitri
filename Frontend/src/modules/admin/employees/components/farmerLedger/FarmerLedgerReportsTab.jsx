import React, { useCallback, useEffect, useState } from 'react';
import { Badge, Card, Empty, Notice, Spinner, inputCls } from '../../../../employee/components/ui';
import { inr } from '../../../../employee/components/FarmerLogUi';

const th = 'px-3 py-2';

/** Financial Reports tab keeping opening balances strictly separate from regular dung purchases & biogas sales. */
export const FarmerLedgerReportsTab = ({ service, brand }) => {
  const [farmers, setFarmers] = useState([]);
  const [filters, setFilters] = useState({ from: '', to: '', farmerId: '', type: '' });
  const [data, setData] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => { service.farmers().then((r) => setFarmers(r.farmers || [])).catch(() => {}); }, [service, brand]);

  const load = useCallback(() => {
    const clean = Object.fromEntries(Object.entries(filters).filter(([, v]) => v));
    return service.farmerReports(clean).then((r) => setData(r.report)).catch((e) => setError(e.message));
  }, [service, filters]);

  useEffect(() => { setData(null); setError(''); load(); }, [load, brand]);

  const setF = (k) => (e) => setFilters((p) => ({ ...p, [k]: e.target.value }));

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end gap-2">
        <label className="text-xs font-semibold text-slate-500">From<input type="date" className={`${inputCls} mt-1`} value={filters.from} onChange={setF('from')} /></label>
        <label className="text-xs font-semibold text-slate-500">To<input type="date" className={`${inputCls} mt-1`} value={filters.to} onChange={setF('to')} /></label>
        <label className="text-xs font-semibold text-slate-500">Farmer<select className={`${inputCls} mt-1`} value={filters.farmerId} onChange={setF('farmerId')}><option value="">All farmers</option>{farmers.map((f) => <option key={f.id} value={f.id}>{f.name}</option>)}</select></label>
        <label className="text-xs font-semibold text-slate-500">Transaction Type
          <select className={`${inputCls} mt-1`} value={filters.type} onChange={setF('type')}>
            <option value="">All types</option>
            <option value="OPENING">Opening Balances</option>
            <option value="DUNG_PURCHASE">Dung Purchases</option>
            <option value="BIOGAS_SALE">Biogas Sales</option>
            <option value="GAS_READING">Meter Readings</option>
            <option value="PAYMENT">Payments</option>
          </select>
        </label>
      </div>

      <Notice type="info">
        Opening balances (previous dues) are tracked in dedicated columns and are <b>never</b> counted again inside regular Dung Purchases or Biogas Sales totals.
      </Notice>

      {error && <Notice type="error">{error}</Notice>}
      {!data && !error && <Spinner />}

      {data && (
        <>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
            <div className="rounded-xl border border-amber-200 bg-amber-50/70 p-3">
              <div className="text-amber-700 font-semibold">Pending Dung Payables</div>
              <div className="text-lg font-extrabold text-amber-900 mt-0.5">{inr(data.totals.pendingDungPayablePaise)}</div>
              <div className="text-[11px] text-amber-700 mt-0.5">Opening: {inr(data.totals.openingDungPaise)}</div>
            </div>
            <div className="rounded-xl border border-sky-200 bg-sky-50/70 p-3">
              <div className="text-sky-700 font-semibold">Pending Biogas Receivables</div>
              <div className="text-lg font-extrabold text-sky-900 mt-0.5">{inr(data.totals.pendingBiogasReceivablePaise)}</div>
              <div className="text-[11px] text-sky-700 mt-0.5">Opening: {inr(data.totals.openingBiogasPaise)}</div>
            </div>
            <div className="rounded-xl border border-slate-200 bg-white p-3">
              <div className="text-slate-600 font-semibold">Regular Totals (Period)</div>
              <div className="text-sm font-bold text-slate-900 mt-1">Dung: {inr(data.totals.dungPurchasesPaise)}</div>
              <div className="text-sm font-bold text-slate-900">Biogas: {inr(data.totals.biogasSalesPaise + data.totals.biogasReadingsPaise)}</div>
            </div>
            <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-3">
              <div className="text-emerald-800 font-semibold">Payments (Period)</div>
              <div className="text-sm font-bold text-emerald-900 mt-1">Collected: {inr(data.totals.paymentsCollectedPaise)}</div>
              <div className="text-sm font-bold text-emerald-900">Paid Out: {inr(data.totals.paymentsMadePaise)}</div>
            </div>
          </div>

          <Card title="Farmer-wise Opening Balances & Outstanding Report">
            {data.farmers.length === 0 ? <Empty>No farmers match the current filters.</Empty> : (
              <div className="overflow-x-auto">
                <table className="w-full text-xs">
                  <thead>
                    <tr className="text-left text-slate-500">
                      <th className={th}>Farmer</th>
                      <th className={`${th} text-right`}>Opening Dung</th>
                      <th className={`${th} text-right`}>Opening Biogas</th>
                      <th className={`${th} text-right`}>Dung Purchases</th>
                      <th className={`${th} text-right`}>Biogas Sales</th>
                      <th className={`${th} text-right`}>Collected</th>
                      <th className={`${th} text-right`}>Paid Out</th>
                      <th className={`${th} text-right`}>Pending Payable</th>
                      <th className={`${th} text-right`}>Pending Recv.</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.farmers.map((r) => (
                      <tr key={r.farmerId} className="border-t border-slate-100">
                        <td className={`${th} font-semibold`}>
                          {r.name}
                          {r.legacyOpeningDuePaise !== 0 && !r.legacyOpeningConverted && (
                            <span className="block mt-0.5"><Badge tone="amber">Legacy: {inr(Math.abs(r.legacyOpeningDuePaise))}</Badge></span>
                          )}
                        </td>
                        <td className={`${th} text-right`}>{inr(r.openingDungPaise)}</td>
                        <td className={`${th} text-right`}>{inr(r.openingBiogasPaise)}</td>
                        <td className={`${th} text-right`}>{inr(r.dungPurchasesPaise)}</td>
                        <td className={`${th} text-right`}>{inr(r.biogasSalesPaise + r.biogasReadingsPaise)}</td>
                        <td className={`${th} text-right text-emerald-700`}>{inr(r.paymentsCollectedPaise)}</td>
                        <td className={`${th} text-right text-amber-700`}>{inr(r.paymentsMadePaise)}</td>
                        <td className={`${th} text-right font-bold text-amber-800`}>{inr(r.pendingDungPayablePaise)}</td>
                        <td className={`${th} text-right font-bold text-sky-800`}>{inr(r.pendingBiogasReceivablePaise)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Card>

          <Card title="Monthly Transaction Summary">
            {data.monthly.length === 0 ? <Empty>No monthly activity in the selected range.</Empty> : (
              <div className="overflow-x-auto">
                <table className="w-full text-xs">
                  <thead>
                    <tr className="text-left text-slate-500">
                      <th className={th}>Month</th>
                      <th className={`${th} text-right`}>Opening Dung</th>
                      <th className={`${th} text-right`}>Opening Biogas</th>
                      <th className={`${th} text-right`}>Dung Purchases</th>
                      <th className={`${th} text-right`}>Biogas Sales + Readings</th>
                      <th className={`${th} text-right`}>Collected</th>
                      <th className={`${th} text-right`}>Paid Out</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.monthly.map((m) => (
                      <tr key={m.month} className="border-t border-slate-100">
                        <td className={`${th} font-semibold`}>{m.month}</td>
                        <td className={`${th} text-right`}>{inr(m.openingDungPaise)}</td>
                        <td className={`${th} text-right`}>{inr(m.openingBiogasPaise)}</td>
                        <td className={`${th} text-right`}>{inr(m.dungPurchasesPaise)}</td>
                        <td className={`${th} text-right`}>{inr(m.biogasSalesPaise + m.biogasReadingsPaise)}</td>
                        <td className={`${th} text-right text-emerald-700`}>{inr(m.paymentsCollectedPaise)}</td>
                        <td className={`${th} text-right text-amber-700`}>{inr(m.paymentsMadePaise)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Card>
        </>
      )}
    </div>
  );
};

export default FarmerLedgerReportsTab;
