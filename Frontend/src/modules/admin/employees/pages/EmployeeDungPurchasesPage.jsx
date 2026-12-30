import React, { useCallback, useEffect, useState } from 'react';
import { Camera } from 'lucide-react';
import { useEmployee } from '../context/EmployeeContext';
import { EmployeeHeader } from '../components/EmployeeHeader';
import { employeeManagementService } from '../../../../services/employeeService';
import purchaseManageService from '../../../../services/purchaseManageService';
import PurchaseManageBar from '../../purchases/PurchaseManageBar';
import { ProofViewer } from '../../../employee/components/FarmerLogUi';
import { Badge, Card, Empty, Notice, Spinner, btnDanger, btnGhost, btnPrimary, fmtDate, inputCls } from '../../../employee/components/ui';

const inr = (p) => `₹${((p || 0) / 100).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const num = (n) => Number(n || 0).toLocaleString('en-IN', { maximumFractionDigits: 3 });
const UNIT = { KG: 'kg', QUINTAL: 'quintal', TONNE: 'tonne', CYLINDER: 'cylinder', M3: 'm³' };
const TYPE = { COW: 'Cow', BUFFALO: 'Buffalo', MIXED: 'Mixed', OTHER: 'Other' };
const PAY_TONE = { PAID: 'green', PARTIAL: 'amber', UNPAID: 'red' };
const PAY_LABEL = { PAID: 'Paid', PARTIAL: 'Part paid', UNPAID: 'Unpaid' };
const today = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
const monthStart = () => `${today().slice(0, 7)}-01`;

export const EmployeeDungPurchasesPage = ({ onNavigate }) => {
  const { activeBrandId } = useEmployee();
  const [filters, setFilters] = useState({ from: monthStart(), to: today(), farmer: '', payStatus: '', status: '' });
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [cancel, setCancel] = useState(null);
  const [delTarget, setDelTarget] = useState(null);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [view, setView] = useState(null);
  const [viewing, setViewing] = useState(null);
  const openPhoto = async (p) => {
    setError('');
    try { setViewing({ blob: await employeeManagementService.dungProof(p.id), name: p.proof?.name || `dung-${p.code}` }); } catch (e) { setError(e.message); }
  };
  const openBill = async (p, payment) => {
    setError('');
    try { setViewing({ blob: await employeeManagementService.dungPaymentProof(p.id, payment.id), name: payment.receipt?.name || `bill-${payment.code || p.code}` }); } catch (e) { setError(e.message); }
  };
  const set = (k) => (e) => setFilters((p) => ({ ...p, [k]: e.target.value }));

  const load = useCallback(() => {
    setError('');
    const params = Object.fromEntries(Object.entries(filters).filter(([, v]) => v));
    return employeeManagementService.dungPurchases(params).then(setData).catch((e) => setError(e.message));
  }, [filters]);
  useEffect(() => { setData(null); load(); }, [load, activeBrandId]);
  useEffect(() => { if (data) setView((v) => (v ? data.purchases.find((x) => x.id === v.id) || v : v)); }, [data]);

  const doCancel = async () => {
    setBusy(true);
    try { await employeeManagementService.cancelDungPurchase(cancel.id, reason); setCancel(null); setReason(''); await load(); } catch (e) { setError(e.message); setCancel(null); } finally { setBusy(false); }
  };
  const doDelete = async () => {
    if (!delTarget || !reason.trim()) return;
    setBusy(true); setError('');
    try { await purchaseManageService.remove('dung', delTarget.id, reason.trim()); setDelTarget(null); setReason(''); await load(); } catch (e) { setError(e.message); setDelTarget(null); } finally { setBusy(false); }
  };
  const t = data?.totals;

  return (
    <div className="min-h-screen bg-slate-50 pb-10">
      <EmployeeHeader activeTabName="dung-purchases" onNavigate={onNavigate} />
      <div className="px-4 sm:px-6 pt-6 space-y-5">
        <div>
          <h1 className="m-0 text-xl font-bold text-slate-900">Dung purchases</h1>
          <p className="m-0 text-sm text-slate-500">Dung bought by employees from farmers — what was paid in money and in biogas, and what is still due.</p>
        </div>
        <div className="flex flex-wrap items-end gap-2">
          <label className="text-xs font-semibold text-slate-500">From<input type="date" className={`${inputCls} mt-1`} value={filters.from} onChange={set('from')} /></label>
          <label className="text-xs font-semibold text-slate-500">To<input type="date" className={`${inputCls} mt-1`} value={filters.to} onChange={set('to')} /></label>
          <label className="text-xs font-semibold text-slate-500">Farmer<input className={`${inputCls} mt-1`} value={filters.farmer} onChange={set('farmer')} placeholder="Search name" /></label>
          <label className="text-xs font-semibold text-slate-500">Payment<select className={`${inputCls} mt-1`} value={filters.payStatus} onChange={set('payStatus')}><option value="">All</option><option value="PAID">Paid</option><option value="PARTIAL">Part paid</option><option value="UNPAID">Unpaid</option></select></label>
          <label className="text-xs font-semibold text-slate-500">Status<select className={`${inputCls} mt-1`} value={filters.status} onChange={set('status')}><option value="">All</option><option value="RECORDED">Recorded</option><option value="CANCELLED">Cancelled</option></select></label>
        </div>
        {error && <Notice type="error">{error}</Notice>}
        {!data && !error && <Spinner />}
        {data && (
          <>
            <div className="grid grid-cols-2 md:grid-cols-4 xl:grid-cols-7 gap-3" data-testid="admin-dung-totals">
              {[['Entries', t.entries], ['Dung (kg)', num(t.quantityKg)], ['Total amount', inr(t.amountPaise)], ['Paid in money', inr(t.cashPaidPaise)], ['Biogas returned', inr(t.biogasPaise)], ['Still due', inr(t.balancePaise)], ['Farmers', t.farmers]].map(([k, v]) => (
                <div key={k} className="bg-white border border-slate-200 rounded-2xl p-3.5"><p className="m-0 text-xs font-semibold text-slate-500">{k}</p><p className="m-0 mt-1 text-lg font-bold text-slate-900 truncate">{v}</p></div>
              ))}
            </div>
            {data.truncated && <Notice type="warn">Showing the latest 500 entries. Narrow the dates to see the rest.</Notice>}
            <div className="grid lg:grid-cols-2 gap-5">
              <Card title="By farmer">
                {data.byFarmer.length === 0 ? <Empty>No purchases.</Empty> : (
                  <div className="overflow-x-auto"><table className="w-full text-sm"><thead><tr className="text-left text-xs text-slate-500"><th className="py-2 pr-3">Farmer</th><th className="pr-3 text-right">Kg</th><th className="pr-3 text-right">Amount</th><th className="text-right">Due</th></tr></thead>
                    <tbody>{data.byFarmer.map((g) => <tr key={g.name} className="border-t border-slate-100"><td className="py-2 pr-3 font-semibold text-slate-800">{g.name}</td><td className="pr-3 text-right">{num(g.quantityKg)}</td><td className="pr-3 text-right">{inr(g.amountPaise)}</td><td className={`text-right font-semibold ${g.balancePaise > 0 ? 'text-amber-600' : 'text-emerald-600'}`}>{inr(g.balancePaise)}</td></tr>)}</tbody></table></div>
                )}
              </Card>
              <Card title="By employee">
                {data.byEmployee.length === 0 ? <Empty>No purchases.</Empty> : (
                  <div className="overflow-x-auto"><table className="w-full text-sm"><thead><tr className="text-left text-xs text-slate-500"><th className="py-2 pr-3">Employee</th><th className="pr-3 text-right">Entries</th><th className="pr-3 text-right">Kg</th><th className="text-right">Amount</th></tr></thead>
                    <tbody>{data.byEmployee.map((g) => <tr key={g.name} className="border-t border-slate-100"><td className="py-2 pr-3 font-semibold text-slate-800">{g.name}</td><td className="pr-3 text-right">{g.entries}</td><td className="pr-3 text-right">{num(g.quantityKg)}</td><td className="text-right">{inr(g.amountPaise)}</td></tr>)}</tbody></table></div>
                )}
              </Card>
            </div>
            <Card title="All purchases">
              {data.purchases.length === 0 ? <Empty>No dung purchases for these filters.</Empty> : (
                <div className="overflow-x-auto -mx-5 -my-5"><table className="w-full text-sm" data-testid="admin-dung-table">
                  <thead><tr className="bg-slate-50 text-left text-xs text-slate-500"><th className="px-5 py-3">Date</th><th className="px-3">Code</th><th className="px-3">Employee</th><th className="px-3">Farmer</th><th className="px-3">Dung</th><th className="px-3 text-right">Amount</th><th className="px-3 text-right">Money</th><th className="px-3 text-right">Biogas</th><th className="px-3 text-right">Due</th><th className="px-3">Proof</th><th className="px-3">Status</th><th className="px-3" /></tr></thead>
                  <tbody>{data.purchases.map((p) => (
                    <tr key={p.id} onClick={() => setView(p)} className={`border-t border-slate-100 cursor-pointer hover:bg-slate-50 ${p.status === 'CANCELLED' ? 'opacity-50' : ''}`}>
                      <td className="px-5 py-3 whitespace-nowrap">{fmtDate(`${p.purchaseDate}T12:00:00+05:30`)}</td>
                      <td className="px-3 font-mono text-xs">{p.code}</td>
                      <td className="px-3 whitespace-nowrap">{p.employeeName}</td>
                      <td className="px-3 whitespace-nowrap">{p.farmer.name}{p.farmer.village ? <span className="text-slate-400">, {p.farmer.village}</span> : null}</td>
                      <td className="px-3 whitespace-nowrap">{TYPE[p.dungType]} · {num(p.quantity)} {UNIT[p.unit]} @ {inr(p.ratePaise)}</td>
                      <td className="px-3 text-right font-semibold">{inr(p.amountPaise)}</td>
                      <td className="px-3 text-right">{inr(p.cashPaidPaise)}</td>
                      <td className="px-3 text-right">{p.biogas ? `${num(p.biogas.quantity)} ${UNIT[p.biogas.unit]} (${inr(p.biogas.valuePaise)})` : '—'}</td>
                      <td className="px-3 text-right">{inr(p.balancePaise)}</td>
                      <td className="px-3">{p.proof ? <button type="button" onClick={(e) => { e.stopPropagation(); openPhoto(p); }} className="inline-flex items-center gap-1 text-xs font-semibold text-sky-700 bg-sky-50 border border-sky-200 rounded-lg px-2 py-1 cursor-pointer" data-testid="admin-dung-photo"><Camera className="w-3.5 h-3.5" />Photo</button> : <span className="text-xs text-slate-400">—</span>}</td>
                      <td className="px-3">{p.status === 'CANCELLED' ? <Badge tone="slate">Cancelled</Badge> : <Badge tone={PAY_TONE[p.payStatus]}>{PAY_LABEL[p.payStatus]}</Badge>}</td>
                      <td className="px-3 whitespace-nowrap text-right">{p.status === 'RECORDED' && <button className="text-xs font-semibold text-amber-700 bg-transparent border-0 cursor-pointer mr-2" onClick={(e) => { e.stopPropagation(); setCancel(p); setReason(''); }}>Cancel</button>}<button data-perm="purchases.delete" data-testid="admin-dung-delete" className="text-xs font-semibold text-rose-600 bg-transparent border-0 cursor-pointer" onClick={(e) => { e.stopPropagation(); setDelTarget(p); setReason(''); }}>Delete</button></td>
                    </tr>))}</tbody></table></div>
              )}
            </Card>
          </>
        )}
      </div>
      {view && (
        <div className="fixed inset-0 z-[60] flex justify-end bg-slate-900/40" role="dialog" data-testid="admin-dung-detail" onClick={() => setView(null)}>
          <div className="bg-white w-full max-w-md h-full overflow-y-auto p-5 space-y-4" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between"><p className="m-0 font-bold text-slate-900">{view.code}</p><button className="text-slate-500 bg-transparent border-0 cursor-pointer text-xl" onClick={() => setView(null)} aria-label="Close">×</button></div>
            <div className="flex gap-2 items-center">{view.status === 'CANCELLED' ? <Badge tone="slate">Cancelled</Badge> : <Badge tone={PAY_TONE[view.payStatus]}>{PAY_LABEL[view.payStatus]}</Badge>}<span className="text-xs text-slate-500">{fmtDate(`${view.purchaseDate}T12:00:00+05:30`)}</span></div>
            {[['Purchased by', `${view.employeeName} (${view.employeeCode})`], ['Brand', view.brandName], ['Farmer', view.farmer.name], ['Phone', view.farmer.phone], ['Village', view.farmer.village], ['Dung', `${TYPE[view.dungType]}${view.quality ? ` · ${view.quality.toLowerCase()}` : ''}`], ['Quantity', `${num(view.quantity)} ${UNIT[view.unit]}${view.unit !== 'KG' ? ` (${num(view.quantityKg)} kg)` : ''}`], ['Rate', `${inr(view.ratePaise)} / ${UNIT[view.unit]}`], ['Dung amount', inr(view.amountPaise)], ['Paid in money', inr(view.cashPaidPaise)], ['Biogas returned', view.biogas ? `${num(view.biogas.quantity)} ${UNIT[view.biogas.unit]} @ ${inr(view.biogas.ratePaise)} = ${inr(view.biogas.valuePaise)}` : ''], ['Still due', inr(view.balancePaise)], ['Vehicle', view.vehicleNo], ['Notes', view.notes], ['Cancelled', view.status === 'CANCELLED' ? `${view.cancelReason} (by ${view.cancelledBy})` : '']].filter(([, v]) => v).map(([k, v]) => (
              <div key={k} className="flex justify-between gap-3 text-sm border-b border-slate-100 pb-1.5"><span className="text-slate-500">{k}</span><span className="font-semibold text-slate-800 text-right">{v}</span></div>
            ))}
            {view.proof && (
              <div className="flex justify-between items-center gap-3 text-sm border-b border-slate-100 pb-1.5">
                <span className="text-slate-500">Proof photo</span>
                <button type="button" onClick={() => openPhoto(view)} className="inline-flex items-center gap-1 text-xs font-semibold text-sky-700 bg-sky-50 border border-sky-200 rounded-lg px-2.5 py-1 cursor-pointer"><Camera className="w-3.5 h-3.5" />View photo</button>
              </div>
            )}
            {view.payments?.length > 0 && (
              <div className="space-y-1.5">
                <p className="m-0 text-xs font-bold text-slate-600">Payments &amp; bill proofs</p>
                {view.payments.map((pm) => (
                  <div key={pm.id} className="flex items-center justify-between gap-2 text-xs border-b border-slate-100 pb-1.5">
                    <span className="text-slate-600">{fmtDate(`${pm.paidOn}T12:00:00+05:30`)} · {pm.method}{pm.code ? ` · ${pm.code}` : ''}</span>
                    <span className="flex items-center gap-2 shrink-0">
                      <b className="text-slate-900">{inr(pm.amountPaise)}</b>
                      {pm.receipt && <button type="button" onClick={() => openBill(view, pm)} className="inline-flex items-center gap-1 text-sky-700 font-semibold bg-sky-50 border border-sky-200 rounded px-2 py-0.5 cursor-pointer"><Camera className="w-3 h-3" />Bill</button>}
                    </span>
                  </div>
                ))}
              </div>
            )}
            <PurchaseManageBar kind="dung" id={view.id} onChanged={load} onDeleted={() => { setView(null); load(); }} />
            {view.history.length > 0 && <div><p className="m-0 mb-1 text-xs font-bold text-slate-600">History</p>{view.history.map((h, i) => <p key={i} className="m-0 text-xs text-slate-500">{fmtDate(h.at)} · {h.action.toLowerCase()} · {h.by}{h.note ? ` — ${h.note}` : ''}</p>)}</div>}
          </div>
        </div>
      )}
      {cancel && (
        <div className="fixed inset-0 z-[70] flex items-center justify-center p-4 bg-slate-900/50" role="dialog" data-testid="admin-dung-cancel">
          <div className="bg-white rounded-2xl p-5 w-full max-w-sm space-y-3">
            <p className="m-0 font-bold text-slate-900">Cancel {cancel.code}?</p>
            <p className="m-0 text-sm text-slate-500">{cancel.farmer.name} · {inr(cancel.amountPaise)}. It will no longer count in the totals.</p>
            <input className={inputCls} placeholder="Reason (required)" value={reason} onChange={(e) => setReason(e.target.value)} maxLength={300} />
            <div className="flex gap-2"><button className={`${btnGhost} flex-1`} onClick={() => setCancel(null)}>Back</button><button className={`${btnDanger} flex-1`} disabled={busy || !reason.trim()} onClick={doCancel}>Cancel purchase</button></div>
          </div>
        </div>
      )}
      {delTarget && (
        <div className="fixed inset-0 z-[70] flex items-center justify-center p-4 bg-slate-900/50" role="dialog" data-testid="admin-dung-delete-modal">
          <div className="bg-white rounded-2xl p-5 w-full max-w-sm space-y-3">
            <p className="m-0 font-bold text-slate-900">Delete {delTarget.code} permanently?</p>
            <p className="m-0 text-sm text-slate-500">{delTarget.farmer.name} · {inr(delTarget.amountPaise)}. The purchase and its payment records will be permanently deleted.</p>
            <input className={inputCls} placeholder="Reason (required)" value={reason} onChange={(e) => setReason(e.target.value)} maxLength={300} />
            <div className="flex gap-2"><button className={`${btnGhost} flex-1`} disabled={busy} onClick={() => setDelTarget(null)}>Keep it</button><button className={`${btnDanger} flex-1`} disabled={busy || !reason.trim()} data-testid="admin-dung-delete-confirm" onClick={doDelete}>{busy ? 'Deleting…' : 'Delete permanently'}</button></div>
          </div>
        </div>
      )}
      {viewing && <ProofViewer {...viewing} onClose={() => setViewing(null)} />}
    </div>
  );
};

export default EmployeeDungPurchasesPage;
