import React, { useCallback, useEffect, useState } from 'react';
import { useEmployee } from '../context/EmployeeContext';
import { EmployeeHeader } from '../components/EmployeeHeader';
import { adminFarmerService as service } from '../../../../services/farmerLogService';
import { Badge, Card, Empty, Field, Notice, Spinner, btnDanger, btnGhost, btnPrimary, inputCls, todayIST } from '../../../employee/components/ui';
import BiogasBill from '../../../employee/components/BiogasBill';
import BiogasReadings from '../../../employee/components/BiogasReadings';
import { Balance, InvoiceButton, EXPENSE_TONE, FarmerSheet, Modal, ProofViewer, TYPE_LABEL, day, inr, num } from '../../../employee/components/FarmerLogUi';
import FarmerLedgerDrawer from '../components/farmerLedger/FarmerLedgerDrawer';
import CollectPaymentModal from '../components/farmerLedger/CollectPaymentModal';
import OpeningBalanceModal from '../components/farmerLedger/OpeningBalanceModal';
import BiogasSalesTab from '../components/farmerLedger/BiogasSalesTab';
import FarmerLedgerReportsTab from '../components/farmerLedger/FarmerLedgerReportsTab';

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
  const [delExp, setDelExp] = useState(null);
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
            <div className="overflow-auto max-h-[68vh] rounded-xl border border-slate-200"><table className="w-full text-sm border-separate border-spacing-0">
              <thead className="sticky top-0 z-10 bg-slate-50"><tr className="text-left text-xs text-slate-600">{['Date', 'Employee', 'Brand', 'Category', 'Details', 'Amount', 'Payment', 'Proof', 'Status'].map((h) => <th key={h} className={`${th} bg-slate-50 border-b border-slate-200 whitespace-nowrap`}>{h}</th>)}</tr></thead>
              <tbody>{data.expenses.map((x) => (
                <tr key={x.id} className="odd:bg-white even:bg-slate-50/60 hover:bg-emerald-50/30" data-testid="expense-row">
                  <td className={`${th} border-b border-slate-100 whitespace-nowrap`}>{day(x.date)}</td><td className={`${th} border-b border-slate-100`}>{x.employeeName}<span className="block text-xs text-slate-400">{x.employeeCode}</span></td><td className={`${th} border-b border-slate-100`}>{x.brandName}{x.sellerName && <span className="block text-xs text-slate-500">Seller: {x.sellerName}</span>}</td><td className={`${th} border-b border-slate-100`}>{x.categoryLabel}</td>
                  <td className={`${th} border-b border-slate-100`}>{x.note || '—'}{x.rejectReason && <span className="block text-xs text-rose-600">{x.rejectReason}</span>}</td>
                  <td className={`${th} border-b border-slate-100 font-bold whitespace-nowrap`}>{inr(x.amountPaise)}</td>
                  <td className={`${th} border-b border-slate-100 whitespace-nowrap`}>{x.payment ? <><span className="block text-xs font-semibold text-emerald-700">Paid {day(x.payment.paidOn)}</span><InvoiceButton load={() => service.expenseInvoice(x.id)} name={x.payment.code} /></> : <span className="text-xs font-semibold text-amber-700">Not paid</span>}</td>
                  <td className={`${th} border-b border-slate-100`}><span className="flex flex-wrap gap-1">{x.proofs.map((p, n) => <button key={n} type="button" className={btnGhost} data-testid="view-proof" title={p.name} onClick={() => run(async () => setViewing({ blob: await service.proof(x.id, n), name: p.name }))}>{x.proofs.length > 1 ? n + 1 : 'View'}</button>)}</span></td>
                  <td className={`${th} border-b border-slate-100`}><span className="flex flex-wrap items-center gap-2">{x.status === 'PENDING' ? (
                    <>
                      <button type="button" className={btnPrimary} disabled={busy} data-testid="approve" onClick={() => run(async () => { await service.decideExpense(x.id, 'approve'); await load(); })}>Approve</button>
                      <button type="button" className={btnDanger} disabled={busy} onClick={() => { setReject(x); setReason(''); }}>Reject</button>
                    </>
                  ) : <Badge tone={EXPENSE_TONE[x.status]}>{x.status === 'APPROVED' ? 'Approved' : 'Rejected'}{x.decidedBy && ` · ${x.decidedBy}`}</Badge>}
                    <button type="button" data-perm="employees.manage" data-testid="expense-delete" className="text-xs font-semibold text-rose-600 hover:underline bg-transparent border-0 cursor-pointer" disabled={busy} onClick={() => { setError(''); setDelExp(x); }}>Delete</button>
                  </span></td>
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
      {delExp && (
        <Modal title="Delete this expense?" onClose={() => setDelExp(null)} testId="expense-delete-modal">
          <div className="flex flex-col gap-3 text-sm">
            <p className="m-0 text-slate-600">Permanently delete <b>{delExp.categoryLabel}</b> expense of <b>{inr(delExp.amountPaise)}</b> by {delExp.employeeName} on {day(delExp.date)}? Its proof files will also be removed. This cannot be undone.</p>
            <div className="flex justify-end gap-2">
              <button type="button" className={btnGhost} disabled={busy} onClick={() => setDelExp(null)}>Keep it</button>
              <button type="button" className={btnDanger} disabled={busy} data-testid="expense-delete-confirm" onClick={() => run(async () => { await service.deleteExpense(delExp.id); setDelExp(null); await load(); })}>{busy ? 'Deleting…' : 'Delete permanently'}</button>
            </div>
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
  const [delBusy, setDelBusy] = useState(false);
  const load = useCallback(() => service.farmers().then((r) => setFarmers(r.farmers)).catch((e) => setError(e.message)), []);
  useEffect(() => { setFarmers(null); setError(''); load(); }, [load, brand]);
  const doDeleteFarmer = async (f) => {
    setDelBusy(true); setError('');
    try { await service.deleteFarmer(f.id); setOpen(null); await load(); } catch (e) { setError(e.message); setOpen(null); } finally { setDelBusy(false); }
  };

  return (
    <>
      {error && <Notice type="error">{error}</Notice>}
      {!farmers && !error && <Spinner />}
      {farmers && farmers.length > 0 && <BiogasBill service={service} canEdit brands={[...new Map(farmers.map((f) => [f.brandId, f.brandName])).entries()]} />}
      {farmers && (
        <Card title={`Farmers (${farmers.length})`}>
          {farmers.length === 0 ? <Empty>No farmers yet. Employees add them in the Employee app.</Empty> : (
            <div className="overflow-auto max-h-[68vh] rounded-xl border border-slate-200"><table className="w-full text-sm border-separate border-spacing-0">
              <thead className="sticky top-0 z-10 bg-slate-50"><tr className="text-left text-xs text-slate-600">{['Farmer', 'Brand', 'Type', 'Meter No. / Reading', 'Gas rate', 'Balance', 'Actions'].map((h) => <th key={h} className={`${th} bg-slate-50 border-b border-slate-200 whitespace-nowrap`}>{h}</th>)}</tr></thead>
              <tbody>{farmers.map((f) => (
                <tr key={f.id} className="odd:bg-white even:bg-slate-50/60 hover:bg-emerald-50/30" data-testid="farmer-row">
                  <td className={`${th} border-b border-slate-100 font-semibold whitespace-nowrap`}>{f.name}<span className="block text-xs font-normal text-slate-400">{[f.village, f.phone].filter(Boolean).join(' · ')}</span></td>
                  <td className={`${th} border-b border-slate-100 whitespace-nowrap`}>{f.brandName}</td>
                  <td className={`${th} border-b border-slate-100 whitespace-nowrap`}><Badge tone={f.active ? 'blue' : 'slate'}>{f.active ? TYPE_LABEL[f.type] : 'Stopped'}</Badge></td>
                  <td className={`${th} border-b border-slate-100 whitespace-nowrap`}>
                    {f.type === 'DUNG' ? '—' : (
                      <>
                        <span className="font-semibold text-slate-800">{f.meterNo || '—'}</span>
                        <span className="block text-xs text-slate-400">Reading: {num(f.lastReading)}</span>
                      </>
                    )}
                  </td>
                  <td className={`${th} border-b border-slate-100 whitespace-nowrap`}>{f.type === 'DUNG' ? '—' : inr(f.gasRatePaise)}</td>
                  <td className={`${th} border-b border-slate-100 whitespace-nowrap`}><Balance paise={f.balancePaise} /></td>
                  <td className={`${th} border-b border-slate-100`}>
                    <div className="flex flex-wrap gap-1.5 min-w-[240px]">
                      <button type="button" className={`${btnGhost} !px-2.5 !py-1.5 !text-xs`} onClick={() => setOpen({ kind: 'ledger', farmer: f })} data-testid="open-ledger">Ledger</button>
                      <button type="button" data-perm="employees.manage" className={`${btnPrimary} !px-2.5 !py-1.5 !text-xs`} onClick={() => setOpen({ kind: 'collect', farmer: f })} data-testid="open-collect">Collect / Pay</button>
                      <button type="button" data-perm="employees.manage" className={`${btnGhost} !px-2.5 !py-1.5 !text-xs`} onClick={() => setOpen({ kind: 'opening', farmer: f })} data-testid="open-opening">Prev. Dues</button>
                      <button type="button" className={`${btnGhost} !px-2.5 !py-1.5 !text-xs`} onClick={() => setOpen({ kind: 'sheet', farmer: f })} data-testid="open-sheet">Monthly sheet</button>
                      <button type="button" className={`${btnGhost} !px-2.5 !py-1.5 !text-xs`} onClick={() => setOpen({ kind: 'edit', farmer: f })}>Edit</button>
                      <button type="button" data-perm="employees.manage" data-testid="farmer-delete" className={`${btnDanger} !px-2.5 !py-1.5 !text-xs`} onClick={() => setOpen({ kind: 'delete', farmer: f })}>Delete</button>
                    </div>
                  </td>
                </tr>
              ))}</tbody>
            </table></div>
          )}
        </Card>
      )}
      {open?.kind === 'ledger' && <FarmerLedgerDrawer service={service} farmer={open.farmer} onClose={() => setOpen(null)} onChanged={load} />}
      {open?.kind === 'collect' && <CollectPaymentModal service={service} farmer={open.farmer} onClose={(saved) => { setOpen(null); if (saved) load(); }} />}
      {open?.kind === 'opening' && <OpeningBalanceModal service={service} farmer={open.farmer} mode="create" onClose={(saved) => { setOpen(null); if (saved) load(); }} />}
      {open?.kind === 'sheet' && <Modal wide title={`${open.farmer.name} · monthly sheet`} onClose={() => setOpen(null)}><FarmerSheet service={service} farmerId={open.farmer.id} canCancel onChanged={load} /></Modal>}
      {open?.kind === 'edit' && <EditFarmer farmer={open.farmer} onClose={(saved) => { setOpen(null); if (saved) load(); }} />}
      {open?.kind === 'delete' && (
        <Modal title={`Delete ${open.farmer.name}?`} onClose={() => !delBusy && setOpen(null)} testId="farmer-delete-modal">
          <div className="flex flex-col gap-3 text-sm">
            <p className="m-0 text-slate-600">Permanently delete farmer <b>{open.farmer.name}</b> ({open.farmer.brandName}) along with all of their biogas meter readings and farmer payment records? This cannot be undone.</p>
            <p className="m-0 text-xs text-slate-500">Note: Dung purchase entries recorded in Dung Purchases are managed separately on the Dung Purchases page.</p>
            <div className="flex justify-end gap-2">
              <button type="button" className={btnGhost} disabled={delBusy} onClick={() => setOpen(null)}>Keep it</button>
              <button type="button" className={btnDanger} disabled={delBusy} data-testid="farmer-delete-confirm" onClick={() => doDeleteFarmer(open.farmer)}>{delBusy ? 'Deleting…' : 'Delete permanently'}</button>
            </div>
          </div>
        </Modal>
      )}
    </>
  );
};

/** Readings site by site: the sites are the brands that have farmers. */
const Readings = ({ brand }) => {
  const [brands, setBrands] = useState(null);
  const [error, setError] = useState('');
  useEffect(() => { setBrands(null); service.farmers().then((r) => setBrands([...new Map(r.farmers.map((f) => [f.brandId, f.brandName])).entries()])).catch((e) => setError(e.message)); }, [brand]);
  if (error) return <Notice type="error">{error}</Notice>;
  if (!brands) return <Spinner />;
  return brands.length ? <BiogasReadings key={brand} service={service} brands={brands} /> : <Empty>No farmers yet.</Empty>;
};

/** Configure standard biogas & dung rates (all brands at once or per brand) and report headings per brand / site. */
const StandardRates = ({ brand, brandsList }) => {
  const siteBrands = (brandsList || [])
    .filter((b) => {
      const id = b.brandId || b.id;
      return id && id !== 'ALL' && (!b.status || b.status === 'Active');
    })
    .map((b) => [b.brandId || b.id, b.name]);
  const scoped = brand && brand !== 'ALL' ? brand : '';
  const [mode, setMode] = useState(scoped ? 'ONE' : 'ALL');
  const [picked, setPicked] = useState('');
  const allMode = !scoped && mode === 'ALL';
  const brandId = scoped || (siteBrands.some(([id]) => id === picked) ? picked : siteBrands[0]?.[0] || '');
  const [form, setForm] = useState(null);
  const [error, setError] = useState('');
  const [savedMsg, setSavedMsg] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (scoped) setMode('ONE');
  }, [scoped]);

  const load = useCallback(() => {
    if (!brandId) return Promise.resolve();
    const month = todayIST().slice(0, 7);
    return service.bill({ month, brandId })
      .then((r) => {
        const b = r.bill;
        setForm({
          heading: b.heading || '',
          address: b.address || '',
          gasRate: String((b.gasRatePaise ?? 2500) / 100),
          dungRate: String((b.dungRatePaise ?? 50) / 100),
          applyToExisting: false,
        });
        setError('');
      })
      .catch((e) => setError(e.message));
  }, [brandId]);

  useEffect(() => {
    setForm(null);
    setError('');
    setSavedMsg('');
    load();
  }, [load, allMode]);

  const set = (k) => (e) => {
    setSavedMsg('');
    setForm((p) => ({ ...p, [k]: e.target.value }));
  };

  const dungPaisePreview = /^\d+(\.\d{1,2})?$/.test(String(form?.dungRate || '').trim())
    ? Math.round(Number(form.dungRate) * 100)
    : null;

  const save = async (e) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    setSavedMsg('');
    try {
      const payload = allMode
        ? { gasRate: form.gasRate, dungRate: form.dungRate, applyToExisting: form.applyToExisting, applyToAllBrands: true }
        : { ...form, brandId };
      const r = await service.saveBillHeader(payload);
      const h = r.header;
      setForm((p) => ({
        ...p,
        heading: h.heading !== undefined ? h.heading : p.heading,
        address: h.address !== undefined ? h.address : p.address,
        gasRate: String((h.gasRatePaise ?? 2500) / 100),
        dungRate: String((h.dungRatePaise ?? 50) / 100),
        applyToExisting: false,
      }));
      const updated = h.updatedFarmers ? ` Updated ${h.updatedFarmers} existing active farmer${h.updatedFarmers === 1 ? '' : 's'}.` : '';
      if (h.allBrands) {
        setSavedMsg(`Standard rates saved for all ${h.updatedBrands} active brands (and future brands): Biogas ${inr(h.gasRatePaise)} / unit, Dung ${inr(h.dungRatePaise)} / kg.${updated}`);
      } else {
        setSavedMsg(`Standard rates saved: Biogas ${inr(h.gasRatePaise)} / unit, Dung ${inr(h.dungRatePaise)} / kg.${updated}`);
      }
    } catch (err) {
      setError(err.message);
    }
    setBusy(false);
  };

  if (!brandId) return <Empty>No active brand/site found to configure rates.</Empty>;

  return (
    <Card title="Standard biogas & dung rates">
      <div className="flex flex-col gap-4 max-w-2xl" data-testid="standard-rates">
        {!scoped && siteBrands.length > 1 && (
          <div className="inline-flex gap-1 p-1 bg-slate-100 rounded-xl self-start">
            {[['ALL', `All brands (${siteBrands.length})`], ['ONE', 'Single brand / site']].map(([v, label]) => (
              <button
                key={v}
                type="button"
                onClick={() => setMode(v)}
                data-testid={`rates-mode-${v.toLowerCase()}`}
                className={`px-4 py-1.5 text-xs font-semibold rounded-lg border-0 cursor-pointer ${mode === v ? 'bg-white text-emerald-700 shadow-sm' : 'bg-transparent text-slate-600'}`}
              >
                {label}
              </button>
            ))}
          </div>
        )}
        {!scoped && !allMode && siteBrands.length > 1 && (
          <Field label="Brand / site">
            <select className={inputCls} value={brandId} onChange={(e) => setPicked(e.target.value)} data-testid="rates-brand">
              {siteBrands.map(([id, name]) => <option key={id} value={id}>{name}</option>)}
            </select>
          </Field>
        )}
        {allMode && (
          <Notice type="info">
            These rates will apply to all <b>{siteBrands.length} active brands</b> and any new brands created in the future. Each brand will keep its own report heading and address.
          </Notice>
        )}
        {error && <Notice type="error">{error}</Notice>}
        {savedMsg && <Notice type="success">{savedMsg}</Notice>}
        {!form && !error && <Spinner />}
        {form && (
          <form onSubmit={save} className="flex flex-col gap-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 flex flex-col gap-2">
                <Field label="Standard Biogas Rate (₹ / unit) *">
                  <input className={inputCls} inputMode="decimal" value={form.gasRate} onChange={set('gasRate')} placeholder="25.00" data-testid="rates-gas" />
                </Field>
                <p className="m-0 text-xs text-slate-500">
                  {allMode ? 'Automatically assigned to new gas / dung+gas farmers across all brands.' : 'Automatically assigned to every newly added gas or dung+gas farmer for this site.'}
                </p>
                <label className="flex items-start gap-2 text-xs text-slate-700 cursor-pointer pt-1">
                  <input type="checkbox" className="mt-0.5" checked={form.applyToExisting} onChange={(e) => { setSavedMsg(''); setForm((p) => ({ ...p, applyToExisting: e.target.checked })); }} data-testid="rates-apply-existing" />
                  <span>{allMode ? 'Also update existing active gas / dung+gas farmers across all brands (only affects future readings).' : 'Also update existing active gas / dung+gas farmers to this rate (only affects future readings; past readings stay unchanged).'}</span>
                </label>
              </div>
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 flex flex-col gap-2">
                <Field label="Standard Dung Rate (₹ / kg) *">
                  <input className={inputCls} inputMode="decimal" value={form.dungRate} onChange={set('dungRate')} placeholder="0.50" data-testid="rates-dung" />
                </Field>
                <p className="m-0 text-xs text-slate-500">
                  Pre-fills on new dung purchases and is used as the default rate on the monthly biogas bill.
                  {dungPaisePreview !== null && dungPaisePreview > 0 && (
                    <span className="block font-semibold text-emerald-700 mt-1">
                      {inr(dungPaisePreview * 100)} / quintal · {inr(dungPaisePreview * 1000)} / tonne
                    </span>
                  )}
                </p>
              </div>
            </div>
            {!allMode && (
              <div className="border-t border-slate-100 pt-3 flex flex-col gap-3">
                <p className="m-0 text-xs font-bold text-slate-600">Monthly biogas bill report headings</p>
                <Field label="Scheme / unit name (second line)">
                  <input className={inputCls} value={form.heading} onChange={set('heading')} maxLength={200} placeholder="लोहिया स्वच्छ बिहार अभियान | गोबर-धन इकाई" />
                </Field>
                <Field label="Address (third line)">
                  <input className={inputCls} value={form.address} onChange={set('address')} maxLength={200} placeholder="Village - … , Panchayat - … , Block - … , District - …" />
                </Field>
              </div>
            )}
            <div className="flex justify-end">
              <button type="submit" className={btnPrimary} disabled={busy} data-testid="rates-save">{busy ? 'Saving…' : allMode ? 'Save for all brands' : 'Save configuration'}</button>
            </div>
          </form>
        )}
      </div>
    </Card>
  );
};

export const FarmerLogsPage = ({ onNavigate }) => {
  const { activeBrandId, brandsList } = useEmployee();
  const [tab, setTab] = useState('expenses');
  const superAdmin = window.location.pathname.startsWith('/super-admin');
  const tabs = [['expenses', 'Site expenses'], ['farmers', 'Farmers'], ['readings', 'Biogas reading'], ['biogas-sales', 'Biogas sales'], ['reports', 'Ledger reports'], ['rates', 'Standard rates'], ...(superAdmin ? [['categories', 'Categories']] : [])];
  return (
    <div className="min-h-screen bg-slate-50 pb-10">
      <EmployeeHeader activeTabName="farmer-logs" onNavigate={onNavigate} />
      <div className="px-4 sm:px-6 pt-6 space-y-5">
        <div>
          <h1 className="m-0 text-xl font-bold text-slate-900">Purchases &amp; Farmer Logs</h1>
          <p className="m-0 text-sm text-slate-500">Site expenses waiting for approval, and each farmer's monthly dung and gas sheet.</p>
        </div>
        <div className="inline-flex flex-wrap gap-1 p-1 bg-slate-100 rounded-xl">
          {tabs.map(([v, label]) => (
            <button key={v} type="button" onClick={() => setTab(v)} data-testid={`tab-${v}`} className={`px-5 py-2 text-sm font-semibold rounded-lg border-0 cursor-pointer ${tab === v ? 'bg-white text-emerald-700 shadow-sm' : 'bg-transparent text-slate-600'}`}>{label}</button>
          ))}
        </div>
        {tab === 'expenses' && <Expenses brand={activeBrandId} />}
        {tab === 'farmers' && <Farmers brand={activeBrandId} />}
        {tab === 'readings' && <Readings brand={activeBrandId} />}
        {tab === 'biogas-sales' && <BiogasSalesTab service={service} brand={activeBrandId} />}
        {tab === 'reports' && <FarmerLedgerReportsTab service={service} brand={activeBrandId} />}
        {tab === 'rates' && <StandardRates brand={activeBrandId} brandsList={brandsList} />}
        {tab === 'categories' && superAdmin && <Categories />}
      </div>
    </div>
  );
};

export default FarmerLogsPage;
