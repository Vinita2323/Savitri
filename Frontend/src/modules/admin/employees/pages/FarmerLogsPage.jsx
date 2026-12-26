import React, { useCallback, useEffect, useState } from 'react';
import { useEmployee } from '../context/EmployeeContext';
import { EmployeeHeader } from '../components/EmployeeHeader';
import { adminFarmerService as service } from '../../../../services/farmerLogService';
import { Badge, Card, Empty, Field, Notice, Spinner, btnDanger, btnGhost, btnPrimary, inputCls, todayIST } from '../../../employee/components/ui';
import BiogasBill from '../../../employee/components/BiogasBill';
import { Balance, InvoiceButton, EXPENSE_TONE, FarmerSheet, Modal, ProofViewer, TYPE_LABEL, day, inr, num } from '../../../employee/components/FarmerLogUi';

const th = 'px-3 py-2';

/** Super Admin: the one list of expense categories employees choose from, for all brands. */
const Categories = () => {
  const [list, setList] = useState(null);
  const [name, setName] = useState('');
  const [editing, setEditing] = useState(null); // { key, label }
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const load = useCallback(() => service.categories().then((r) => setList(r.categories)).catch((e) => setError(e.message)), []);
  useEffect(() => { load(); }, [load]);
  const run = async (fn) => { setBusy(true); setError(''); try { await fn(); await load(); } catch (e) { setError(e.message); } setBusy(false); };
  const add = (e) => { e.preventDefault(); run(async () => { await service.addCategory(name); setName(''); }); };
  const rename = (e) => { e.preventDefault(); run(async () => { await service.editCategory(editing.key, { label: editing.label }); setEditing(null); }); };

  return (
    <Card title="Expense categories (all brands)">
      <div className="flex flex-col gap-3 max-w-xl">
        {error && <Notice type="error">{error}</Notice>}
        <form onSubmit={add} className="flex gap-2">
          <input className={inputCls} value={name} onChange={(e) => setName(e.target.value)} maxLength={60} placeholder="New category, e.g. Transport" data-testid="category-name" />
          <button type="submit" className={`${btnPrimary} whitespace-nowrap`} disabled={busy || !name.trim()} data-testid="category-add">Add category</button>
        </form>
        {!list && !error && <Spinner />}
        {(list || []).map((c) => (
          <div key={c.key} className="flex flex-wrap items-center justify-between gap-2 py-2 border-b border-slate-100" data-testid="category-row">
            {editing?.key === c.key ? (
              <form onSubmit={rename} className="flex gap-2 flex-1">
                <input className={inputCls} value={editing.label} onChange={(e) => setEditing({ ...editing, label: e.target.value })} maxLength={60} autoFocus data-testid="category-rename" />
                <button type="submit" className={btnPrimary} disabled={busy}>Save</button>
                <button type="button" className={btnGhost} onClick={() => setEditing(null)}>Cancel</button>
              </form>
            ) : (
              <>
                <span className={`text-sm font-semibold ${c.active ? 'text-slate-800' : 'text-slate-400'}`}>{c.label}{!c.active && <span className="ml-2"><Badge tone="slate">Hidden</Badge></span>}</span>
                {c.fixed ? <span className="text-xs text-slate-400">Always available</span> : (
                  <span className="flex gap-2">
                    <button type="button" className={btnGhost} onClick={() => setEditing({ key: c.key, label: c.label })} data-testid="category-edit">Rename</button>
                    <button type="button" className={btnGhost} disabled={busy} onClick={() => run(() => service.editCategory(c.key, { active: !c.active }))} data-testid="category-toggle">{c.active ? 'Hide' : 'Show'}</button>
                  </span>
                )}
              </>
            )}
          </div>
        ))}
        <p className="m-0 text-xs text-slate-500">A hidden category can no longer be chosen. Expenses already saved under it keep it.</p>
      </div>
    </Card>
  );
};

const Expenses = ({ brand }) => {
  const [filters, setFilters] = useState({ month: todayIST().slice(0, 7), category: '', status: '' });
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [viewing, setViewing] = useState(null); // { blob, name }
  const [categories, setCategories] = useState([]);
  useEffect(() => { service.categories().then((r) => setCategories(r.categories)).catch((e) => setError(e.message)); }, []);
  const [reject, setReject] = useState(null);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setFilters((p) => ({ ...p, [k]: e.target.value }));
  const load = useCallback(() => service.expenses(Object.fromEntries(Object.entries(filters).filter(([, v]) => v))).then(setData).catch((e) => setError(e.message)), [filters]);
  useEffect(() => { setData(null); setError(''); load(); }, [load, brand]);
  const run = async (fn) => { setBusy(true); setError(''); try { await fn(); } catch (e) { setError(e.message); } setBusy(false); };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end gap-2">
        <label className="text-xs font-semibold text-slate-500">Month<input type="month" className={`${inputCls} mt-1`} value={filters.month} onChange={set('month')} /></label>
        <label className="text-xs font-semibold text-slate-500">Category<select className={`${inputCls} mt-1`} value={filters.category} onChange={set('category')}><option value="">All</option>{categories.map((c) => <option key={c.key} value={c.key}>{c.label}{c.active ? '' : ' (hidden)'}</option>)}</select></label>
        <label className="text-xs font-semibold text-slate-500">Status<select className={`${inputCls} mt-1`} value={filters.status} onChange={set('status')}><option value="">All</option><option value="PENDING">Waiting</option><option value="APPROVED">Approved</option><option value="REJECTED">Rejected</option></select></label>
      </div>
      {error && <Notice type="error">{error}</Notice>}
      {!data && !error && <Spinner />}
      {data && (
        <Card title={`Approved ${inr(data.totals.approvedPaise)} · Waiting ${inr(data.totals.pendingPaise)}`}>
          {data.expenses.length === 0 ? <Empty>No expenses.</Empty> : (
            <div className="overflow-x-auto"><table className="w-full text-sm">
              <thead><tr className="text-left text-xs text-slate-500">{['Date', 'Employee', 'Brand', 'Category', 'Details', 'Amount', 'Payment', 'Proof', 'Status'].map((h) => <th key={h} className={th}>{h}</th>)}</tr></thead>
              <tbody>{data.expenses.map((x) => (
                <tr key={x.id} className="border-t border-slate-100" data-testid="expense-row">
                  <td className={`${th} whitespace-nowrap`}>{day(x.date)}</td><td className={th}>{x.employeeName}<span className="block text-xs text-slate-400">{x.employeeCode}</span></td><td className={th}>{x.brandName}{x.sellerName && <span className="block text-xs text-slate-500">Seller: {x.sellerName}</span>}</td><td className={th}>{x.categoryLabel}</td>
                  <td className={th}>{x.note || '—'}{x.rejectReason && <span className="block text-xs text-rose-600">{x.rejectReason}</span>}</td>
                  <td className={`${th} font-bold whitespace-nowrap`}>{inr(x.amountPaise)}</td>
                  <td className={`${th} whitespace-nowrap`}>{x.payment ? <><span className="block text-xs font-semibold text-emerald-700">Paid {day(x.payment.paidOn)}</span><InvoiceButton load={() => service.expenseInvoice(x.id)} name={x.payment.code} /></> : <span className="text-xs font-semibold text-amber-700">Not paid</span>}</td>
                  <td className={th}><span className="flex flex-wrap gap-1">{x.proofs.map((p, n) => <button key={n} type="button" className={btnGhost} data-testid="view-proof" title={p.name} onClick={() => run(async () => setViewing({ blob: await service.proof(x.id, n), name: p.name }))}>{x.proofs.length > 1 ? n + 1 : 'View'}</button>)}</span></td>
                  <td className={th}>{x.status === 'PENDING' ? (
                    <span className="flex gap-2">
                      <button type="button" className={btnPrimary} disabled={busy} data-testid="approve" onClick={() => run(async () => { await service.decideExpense(x.id, 'approve'); await load(); })}>Approve</button>
                      <button type="button" className={btnDanger} disabled={busy} onClick={() => { setReject(x); setReason(''); }}>Reject</button>
                    </span>
                  ) : <Badge tone={EXPENSE_TONE[x.status]}>{x.status === 'APPROVED' ? 'Approved' : 'Rejected'}{x.decidedBy && ` · ${x.decidedBy}`}</Badge>}</td>
                </tr>
              ))}</tbody>
            </table></div>
          )}
        </Card>
      )}
      {viewing && <ProofViewer {...viewing} onClose={() => setViewing(null)} />}
      {reject && (
        <Modal title={`Reject ${inr(reject.amountPaise)} expense`} onClose={() => setReject(null)}>
          <div className="flex flex-col gap-3">
            <Field label="Reason *"><input className={inputCls} value={reason} onChange={(e) => setReason(e.target.value)} maxLength={300} /></Field>
            <button type="button" className={btnDanger} disabled={busy || !reason.trim()} onClick={() => run(async () => { await service.decideExpense(reject.id, 'reject', reason); setReject(null); await load(); })}>Reject expense</button>
          </div>
        </Modal>
      )}
    </div>
  );
};

const EditFarmer = ({ farmer, onClose }) => {
  const [f, setF] = useState({ type: farmer.type, phone: farmer.phone, village: farmer.village, meterNo: farmer.meterNo, gasRate: String(farmer.gasRatePaise / 100), active: farmer.active, openingReading: '', oldDue: String(Math.abs(farmer.openingDuePaise) / 100), oldDueBy: farmer.openingDuePaise < 0 ? 'COMPANY' : 'FARMER' });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setF((p) => ({ ...p, [k]: e.target.value }));
  const newGas = farmer.type === 'DUNG' && f.type !== 'DUNG';
  const save = async (e) => {
    e.preventDefault(); setBusy(true); setError('');
    const { openingReading, ...body } = f;
    try { await service.editFarmer(farmer.id, newGas ? { ...body, openingReading } : body); onClose(true); } catch (err) { setError(err.message); setBusy(false); }
  };
  return (
    <Modal title={`Edit ${farmer.name}`} onClose={() => onClose(false)}>
      <form onSubmit={save} className="flex flex-col gap-3">
        {error && <Notice type="error">{error}</Notice>}
        <Field label="Type"><select className={inputCls} value={f.type} onChange={set('type')}>{Object.entries(TYPE_LABEL).map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Phone"><input className={inputCls} value={f.phone} onChange={set('phone')} /></Field>
          <Field label="Village"><input className={inputCls} value={f.village} onChange={set('village')} /></Field>
          <Field label="Meter number"><input className={inputCls} value={f.meterNo} onChange={set('meterNo')} /></Field>
          <Field label="Gas rate per unit (₹)"><input className={inputCls} inputMode="decimal" value={f.gasRate} onChange={set('gasRate')} /></Field>
          <Field label="Old due amount (₹)"><input className={inputCls} inputMode="decimal" value={f.oldDue} onChange={set('oldDue')} /></Field>
          <Field label="Who owes it?"><select className={inputCls} value={f.oldDueBy} onChange={set('oldDueBy')}><option value="FARMER">Farmer owes us</option><option value="COMPANY">We owe the farmer</option></select></Field>
          {newGas && <Field label="Present meter reading *"><input className={inputCls} inputMode="decimal" value={f.openingReading} onChange={set('openingReading')} /></Field>}
        </div>
        <p className="m-0 text-xs text-slate-500">A new rate applies to readings saved from now on.</p>
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={f.active} onChange={(e) => setF((p) => ({ ...p, active: e.target.checked }))} /> Active</label>
        <button type="submit" className={btnPrimary} disabled={busy}>{busy ? 'Saving…' : 'Save'}</button>
      </form>
    </Modal>
  );
};

const Farmers = ({ brand }) => {
  const [farmers, setFarmers] = useState(null);
  const [error, setError] = useState('');
  const [open, setOpen] = useState(null);
  const load = useCallback(() => service.farmers().then((r) => setFarmers(r.farmers)).catch((e) => setError(e.message)), []);
  useEffect(() => { setFarmers(null); setError(''); load(); }, [load, brand]);

  return (
    <>
      {error && <Notice type="error">{error}</Notice>}
      {!farmers && !error && <Spinner />}
      {farmers && farmers.length > 0 && <BiogasBill service={service} canEdit brands={[...new Map(farmers.map((f) => [f.brandId, f.brandName])).entries()]} />}
      {farmers && (
        <Card title={`Farmers (${farmers.length})`}>
          {farmers.length === 0 ? <Empty>No farmers yet. Employees add them in the Employee app.</Empty> : (
            <div className="overflow-x-auto"><table className="w-full text-sm">
              <thead><tr className="text-left text-xs text-slate-500">{['Farmer', 'Brand', 'Type', 'Meter', 'Gas rate', 'Balance', ''].map((h) => <th key={h} className={th}>{h}</th>)}</tr></thead>
              <tbody>{farmers.map((f) => (
                <tr key={f.id} className="border-t border-slate-100" data-testid="farmer-row">
                  <td className={`${th} font-semibold`}>{f.name}<span className="block text-xs font-normal text-slate-400">{[f.village, f.phone].filter(Boolean).join(' · ')}</span></td><td className={th}>{f.brandName}</td>
                  <td className={th}><Badge tone={f.active ? 'blue' : 'slate'}>{f.active ? TYPE_LABEL[f.type] : 'Stopped'}</Badge></td>
                  <td className={th}>{f.type === 'DUNG' ? '—' : num(f.lastReading)}</td><td className={th}>{f.type === 'DUNG' ? '—' : inr(f.gasRatePaise)}</td>
                  <td className={`${th} whitespace-nowrap`}><Balance paise={f.balancePaise} /></td>
                  <td className={`${th} whitespace-nowrap`}><button type="button" className={btnGhost} onClick={() => setOpen({ kind: 'sheet', farmer: f })} data-testid="open-sheet">Monthly sheet</button> <button type="button" className={btnGhost} onClick={() => setOpen({ kind: 'edit', farmer: f })}>Edit</button></td>
                </tr>
              ))}</tbody>
            </table></div>
          )}
        </Card>
      )}
      {open?.kind === 'sheet' && <Modal wide title={`${open.farmer.name} · monthly sheet`} onClose={() => setOpen(null)}><FarmerSheet service={service} farmerId={open.farmer.id} canCancel onChanged={load} /></Modal>}
      {open?.kind === 'edit' && <EditFarmer farmer={open.farmer} onClose={(saved) => { setOpen(null); if (saved) load(); }} />}
    </>
  );
};

export const FarmerLogsPage = ({ onNavigate }) => {
  const { activeBrandId } = useEmployee();
  const [tab, setTab] = useState('expenses');
  const superAdmin = window.location.pathname.startsWith('/super-admin');
  const tabs = [['expenses', 'Site expenses'], ['farmers', 'Farmers'], ...(superAdmin ? [['categories', 'Categories']] : [])];
  return (
    <div className="min-h-screen bg-slate-50 pb-10">
      <EmployeeHeader activeTabName="farmer-logs" onNavigate={onNavigate} />
      <div className="px-4 sm:px-6 pt-6 space-y-5">
        <div>
          <h1 className="m-0 text-xl font-bold text-slate-900">Purchases &amp; Farmer Logs</h1>
          <p className="m-0 text-sm text-slate-500">Site expenses waiting for approval, and each farmer's monthly dung and gas sheet.</p>
        </div>
        <div className="inline-flex gap-1 p-1 bg-slate-100 rounded-xl">
          {tabs.map(([v, label]) => (
            <button key={v} type="button" onClick={() => setTab(v)} data-testid={`tab-${v}`} className={`px-5 py-2 text-sm font-semibold rounded-lg border-0 cursor-pointer ${tab === v ? 'bg-white text-emerald-700 shadow-sm' : 'bg-transparent text-slate-600'}`}>{label}</button>
          ))}
        </div>
        {tab === 'expenses' && <Expenses brand={activeBrandId} />}
        {tab === 'farmers' && <Farmers brand={activeBrandId} />}
        {tab === 'categories' && superAdmin && <Categories />}
      </div>
    </div>
  );
};

export default FarmerLogsPage;
