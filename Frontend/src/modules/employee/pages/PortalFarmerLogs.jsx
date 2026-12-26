import React, { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Plus } from 'lucide-react';
import { employeeFarmerService as service } from '../../../services/farmerLogService';
import { Badge, Empty, Field, Notice, Spinner, btnGhost, btnPrimary, inputCls, todayIST } from '../components/ui';
import BiogasBill from '../components/BiogasBill';
import { Balance, CATEGORIES, EXPENSE_TONE, FarmerSheet, METHODS, Modal, TYPE_LABEL, day, inr, num, saveBlob } from '../components/FarmerLogUi';

const newKey = () => (crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random()}`);
const gas = (f) => f.type !== 'DUNG';
const dung = (f) => f.type !== 'GAS';

/** A small form in a modal: shows the server's message when saving is refused. */
const FormModal = ({ title, onClose, onSubmit, submitLabel, children, testId }) => {
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const submit = async (e) => {
    e.preventDefault(); setError(''); setBusy(true);
    try { await onSubmit(); onClose(true); } catch (err) { setError(err.message); setBusy(false); }
  };
  return (
    <Modal title={title} onClose={() => onClose(false)} testId={testId}>
      <form onSubmit={submit} className="flex flex-col gap-3">
        {error && <Notice type="error">{error}</Notice>}
        {children}
        <div className="flex gap-2 pt-1">
          <button type="button" className={`${btnGhost} flex-1`} onClick={() => onClose(false)}>Cancel</button>
          <button type="submit" className={`${btnPrimary} flex-1`} disabled={busy} data-testid="save">{busy ? 'Saving…' : submitLabel}</button>
        </div>
      </form>
    </Modal>
  );
};

const useForm = (initial) => {
  const [f, setF] = useState(initial);
  return [f, (k) => (e) => setF((p) => ({ ...p, [k]: e.target.value }))];
};

const NewFarmer = ({ onClose }) => {
  const [f, set] = useForm({ name: '', phone: '', village: '', type: 'BOTH', meterNo: '', openingReading: '', oldDue: '', oldDueBy: 'FARMER' });
  return (
    <FormModal title="Add farmer" testId="farmer-form" submitLabel="Add farmer" onClose={onClose} onSubmit={() => service.addFarmer(f)}>
      <Field label="Farmer name *"><input className={inputCls} value={f.name} onChange={set('name')} maxLength={100} data-testid="name" /></Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Phone"><input className={inputCls} inputMode="tel" value={f.phone} onChange={set('phone')} maxLength={20} /></Field>
        <Field label="Village"><input className={inputCls} value={f.village} onChange={set('village')} maxLength={100} /></Field>
      </div>
      <Field label="What does the farmer do? *"><select className={inputCls} value={f.type} onChange={set('type')} data-testid="type"><option value="DUNG">Only gives dung</option><option value="GAS">Only takes biogas</option><option value="BOTH">Both: dung and biogas</option></select></Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Old due amount (₹)"><input className={inputCls} inputMode="decimal" value={f.oldDue} onChange={set('oldDue')} placeholder="0" data-testid="old-due" /></Field>
        <Field label="Who owes it?"><select className={inputCls} value={f.oldDueBy} onChange={set('oldDueBy')}><option value="FARMER">Farmer owes us</option><option value="COMPANY">We owe the farmer</option></select></Field>
      </div>
      {gas(f) && (
        <div className="grid grid-cols-2 gap-3">
          <Field label="Present meter reading *"><input className={inputCls} inputMode="decimal" value={f.openingReading} onChange={set('openingReading')} data-testid="opening" /></Field>
          <Field label="Meter number"><input className={inputCls} value={f.meterNo} onChange={set('meterNo')} maxLength={30} /></Field>
        </div>
      )}
    </FormModal>
  );
};

const NewReading = ({ farmer, onClose }) => {
  const [f, set] = useForm({ date: todayIST(), reading: '' });
  const units = f.reading === '' ? 0 : Number(f.reading) - farmer.lastReading;
  return (
    <FormModal title={`Meter reading · ${farmer.name}`} testId="reading-form" submitLabel="Save reading" onClose={onClose} onSubmit={() => service.addReading(farmer.id, f)}>
      <p className="m-0 text-[13px] text-slate-500">Last reading: <b>{num(farmer.lastReading)}</b>{farmer.lastReadingDate && ` on ${day(farmer.lastReadingDate)}`}</p>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Date"><input type="date" className={inputCls} value={f.date} max={todayIST()} onChange={set('date')} /></Field>
        <Field label="Reading now *"><input className={inputCls} inputMode="decimal" value={f.reading} onChange={set('reading')} autoFocus data-testid="reading" /></Field>
      </div>
      <div className="rounded-xl bg-sky-50 border border-sky-200 px-4 py-3 text-[13px] text-sky-900" data-testid="reading-total">
        {units >= 0 ? <><b>{num(units)}</b> units × {inr(farmer.gasRatePaise)} = <b>{inr(units * farmer.gasRatePaise)}</b></> : 'The reading cannot be less than the last one.'}
      </div>
    </FormModal>
  );
};

const NewPayment = ({ farmer, onClose }) => {
  const [key] = useState(newKey);
  const [f, set] = useForm({ date: todayIST(), direction: farmer.balancePaise < 0 || farmer.type === 'GAS' ? 'FROM_FARMER' : 'TO_FARMER', amount: '', method: 'CASH', reference: '' });
  return (
    <FormModal title={`Payment · ${farmer.name}`} testId="payment-form" submitLabel="Save payment" onClose={onClose} onSubmit={() => service.addPayment(farmer.id, { ...f, idempotencyKey: key })}>
      <p className="m-0 text-[13px]"><Balance paise={farmer.balancePaise} /></p>
      <Field label="Who paid?"><select className={inputCls} value={f.direction} onChange={set('direction')}><option value="TO_FARMER">We paid the farmer</option><option value="FROM_FARMER">The farmer paid us</option></select></Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Amount (₹) *"><input className={inputCls} inputMode="decimal" value={f.amount} onChange={set('amount')} data-testid="amount" /></Field>
        <Field label="Date"><input type="date" className={inputCls} value={f.date} max={todayIST()} onChange={set('date')} /></Field>
        <Field label="Paid by"><select className={inputCls} value={f.method} onChange={set('method')}>{METHODS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></Field>
        {(f.method === 'UPI' || f.method === 'BANK_TRANSFER') && <Field label="Reference *"><input className={inputCls} value={f.reference} onChange={set('reference')} maxLength={80} /></Field>}
      </div>
    </FormModal>
  );
};

const NewExpense = ({ onClose }) => {
  const [key] = useState(newKey);
  const [f, set] = useForm({ category: '', amount: '', date: todayIST(), note: '' });
  const [file, setFile] = useState(null);
  return (
    <FormModal title="Add expense" testId="expense-form" submitLabel="Send for approval" onClose={onClose} onSubmit={() => service.addExpense({ ...f, idempotencyKey: key }, file)}>
      <Field label="Category *"><select className={inputCls} value={f.category} onChange={set('category')} data-testid="category"><option value="">Choose…</option>{CATEGORIES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Amount (₹) *"><input className={inputCls} inputMode="decimal" value={f.amount} onChange={set('amount')} data-testid="amount" /></Field>
        <Field label="Date"><input type="date" className={inputCls} value={f.date} max={todayIST()} onChange={set('date')} /></Field>
      </div>
      <Field label={f.category === 'OTHER' ? 'What was it for? *' : 'What was it for?'}><input className={inputCls} value={f.note} onChange={set('note')} maxLength={500} placeholder="Repair, material, petty expense…" /></Field>
      <Field label="Proof: photo or receipt *"><input type="file" accept="image/*,.pdf" className="text-[14px]" onChange={(e) => setFile(e.target.files?.[0] || null)} data-testid="proof" /></Field>
    </FormModal>
  );
};

const Farmers = () => {
  const [farmers, setFarmers] = useState(null);
  const [error, setError] = useState('');
  const [q, setQ] = useState('');
  const [open, setOpen] = useState(null); // { kind, farmer }
  const load = useCallback(() => service.farmers().then((r) => setFarmers(r.farmers)).catch((e) => setError(e.message)), []);
  useEffect(() => { load(); }, [load]);
  const close = (saved) => { setOpen(null); if (saved) load(); };
  const shown = (farmers || []).filter((f) => `${f.name} ${f.village} ${f.phone}`.toLowerCase().includes(q.trim().toLowerCase()));

  return (
    <div className="flex flex-col gap-3">
      <div className="flex gap-2">
        <input className={inputCls} placeholder="Search farmer" value={q} onChange={(e) => setQ(e.target.value)} />
        <button type="button" className={`${btnPrimary} whitespace-nowrap`} onClick={() => setOpen({ kind: 'new' })} data-testid="add-farmer"><Plus className="w-4 h-4 inline mr-1" />Add farmer</button>
      </div>
      <BiogasBill service={service} />
      {error && <Notice type="error">{error}</Notice>}
      {!farmers && !error && <Spinner />}
      {farmers && shown.length === 0 && <Empty>{farmers.length ? 'No farmer matches.' : 'No farmers yet. Add the first one.'}</Empty>}
      {shown.map((f) => (
        <div key={f.id} className="rounded-2xl border border-slate-200 bg-white p-4 flex flex-col gap-2" data-testid="farmer-card">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0"><p className="m-0 font-bold text-slate-900">{f.name}</p><p className="m-0 text-xs text-slate-500">{[f.village, f.phone].filter(Boolean).join(' · ') || '—'}{gas(f) && ` · Meter ${num(f.lastReading)}`}</p></div>
            <Badge tone={f.active ? 'blue' : 'slate'}>{f.active ? TYPE_LABEL[f.type] : 'Stopped'}</Badge>
          </div>
          <p className="m-0 text-[13px]"><Balance paise={f.balancePaise} /></p>
          <div className="flex flex-wrap gap-2">
            {f.active && gas(f) && <button type="button" className={btnPrimary} onClick={() => setOpen({ kind: 'reading', farmer: f })} data-testid="add-reading">Gas reading</button>}
            {f.active && dung(f) && <Link to="/employee/dung-purchase" state={{ farmer: { name: f.name, phone: f.phone, village: f.village } }} className={`${btnGhost} no-underline`}>Dung entry</Link>}
            <button type="button" className={btnGhost} onClick={() => setOpen({ kind: 'payment', farmer: f })} data-testid="add-payment">Payment</button>
            <button type="button" className={btnGhost} onClick={() => setOpen({ kind: 'sheet', farmer: f })} data-testid="open-sheet">Monthly sheet</button>
          </div>
        </div>
      ))}
      {open?.kind === 'new' && <NewFarmer onClose={close} />}
      {open?.kind === 'reading' && <NewReading farmer={open.farmer} onClose={close} />}
      {open?.kind === 'payment' && <NewPayment farmer={open.farmer} onClose={close} />}
      {open?.kind === 'sheet' && <Modal wide title={`${open.farmer.name} · monthly sheet`} onClose={() => setOpen(null)}><FarmerSheet service={service} farmerId={open.farmer.id} canCancel onChanged={load} /></Modal>}
    </div>
  );
};

const Expenses = () => {
  const [month, setMonth] = useState(() => todayIST().slice(0, 7));
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [adding, setAdding] = useState(false);
  const load = useCallback(() => service.expenses({ month }).then(setData).catch((e) => setError(e.message)), [month]);
  useEffect(() => { setData(null); setError(''); load(); }, [load]);
  const run = async (fn) => { setError(''); try { await fn(); } catch (e) { setError(e.message); } };

  return (
    <div className="flex flex-col gap-3">
      <div className="flex gap-2 items-center">
        <input type="month" className={inputCls} value={month} max={todayIST().slice(0, 7)} onChange={(e) => e.target.value && setMonth(e.target.value)} />
        <button type="button" className={`${btnPrimary} whitespace-nowrap`} onClick={() => setAdding(true)} data-testid="add-expense"><Plus className="w-4 h-4 inline mr-1" />Add expense</button>
      </div>
      {error && <Notice type="error">{error}</Notice>}
      {!data && !error && <Spinner />}
      {data && (
        <>
          <p className="m-0 text-[13px] text-slate-600">Approved <b>{inr(data.totals.approvedPaise)}</b> · Waiting <b>{inr(data.totals.pendingPaise)}</b></p>
          {data.expenses.length === 0 && <Empty>No expenses in this month.</Empty>}
          {data.expenses.map((x) => (
            <div key={x.id} className="rounded-2xl border border-slate-200 bg-white p-4 flex flex-col gap-2" data-testid="expense-card">
              <div className="flex items-start justify-between gap-2">
                <div><p className="m-0 font-bold text-slate-900">{x.categoryLabel} · {inr(x.amountPaise)}</p><p className="m-0 text-xs text-slate-500">{day(x.date)}{x.note && ` · ${x.note}`}</p></div>
                <Badge tone={EXPENSE_TONE[x.status]}>{x.status === 'PENDING' ? 'Waiting' : x.status === 'APPROVED' ? 'Approved' : 'Rejected'}</Badge>
              </div>
              {x.rejectReason && <p className="m-0 text-xs text-rose-700">Reason: {x.rejectReason}</p>}
              <div className="flex gap-2">
                {x.proof && <button type="button" className={btnGhost} onClick={() => run(async () => saveBlob(await service.proof(x.id), x.proof.name))}>Proof</button>}
                {x.status === 'PENDING' && <button type="button" className={btnGhost} onClick={() => window.confirm('Remove this expense?') && run(async () => { await service.withdrawExpense(x.id); await load(); })}>Remove</button>}
              </div>
            </div>
          ))}
        </>
      )}
      {adding && <NewExpense onClose={(saved) => { setAdding(false); if (saved) load(); }} />}
    </div>
  );
};

export default function PortalFarmerLogs() {
  const [tab, setTab] = useState('farmers');
  return (
    <div className="max-w-3xl mx-auto flex flex-col gap-4">
      <h1 className="m-0 text-xl font-bold text-slate-900">Purchases &amp; Farmer Logs</h1>
      <div className="grid grid-cols-2 gap-1 p-1 bg-slate-100 rounded-xl">
        {[['farmers', 'Farmers'], ['expenses', 'Site expenses']].map(([v, label]) => (
          <button key={v} type="button" onClick={() => setTab(v)} data-testid={`tab-${v}`} className={`py-2 text-[14px] font-semibold rounded-lg border-0 cursor-pointer ${tab === v ? 'bg-white text-emerald-700 shadow-sm' : 'bg-transparent text-slate-600'}`}>{label}</button>
        ))}
      </div>
      {tab === 'farmers' ? <Farmers /> : <Expenses />}
    </div>
  );
}
