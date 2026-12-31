import React, { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Camera, Plus } from 'lucide-react';
import { employeeFarmerService as service } from '../../../services/farmerLogService';
import { Badge, Empty, Field, Notice, Spinner, btnGhost, btnPrimary, inputCls, todayIST } from '../components/ui';
import BiogasBill from '../components/BiogasBill';
import BiogasReadings from '../components/BiogasReadings';
import { Balance, InvoiceButton, EXPENSE_TONE, ChosenFile, FarmerSheet, METHODS, Modal, ProofViewer, TYPE_LABEL, day, inr, num } from '../components/FarmerLogUi';
import FarmerDetailsModal from '../components/FarmerDetailsModal';
import CollectPaymentModal from '../../admin/employees/components/farmerLedger/CollectPaymentModal';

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
      <form onSubmit={submit} onChange={() => setError('')} className="flex flex-col gap-3">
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
  const [file, setFile] = useState(null);
  const units = f.reading === '' ? 0 : Number(f.reading) - farmer.lastReading;
  return (
    <FormModal title={`Meter reading · ${farmer.name}`} testId="reading-form" submitLabel="Save reading" onClose={onClose} onSubmit={() => service.addReading(farmer.id, f, file)}>
      <p className="m-0 text-[13px] text-slate-500">Last reading: <b>{num(farmer.lastReading)}</b>{farmer.lastReadingDate && ` on ${day(farmer.lastReadingDate)}`}</p>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Date"><input type="date" className={inputCls} value={f.date} max={todayIST()} onChange={set('date')} /></Field>
        <Field label="Reading now *"><input className={inputCls} inputMode="decimal" value={f.reading} onChange={set('reading')} autoFocus data-testid="reading" /></Field>
      </div>
      <Field label="Meter photo (proof)">
        <input type="file" accept="image/jpeg,image/png,image/webp,image/*" className="hidden" onChange={(e) => { setFile(e.target.files?.[0] || null); e.target.value = ''; }} data-testid="reading-photo" />
        <span className={`${btnGhost} inline-flex items-center gap-1.5 cursor-pointer`}><Camera className="w-4 h-4" />{file ? 'Change photo' : 'Upload meter photo'}</span>
      </Field>
      {file && <ChosenFile file={file} onRemove={() => setFile(null)} />}
      <div className="rounded-xl bg-sky-50 border border-sky-200 px-4 py-3 text-[13px] text-sky-900" data-testid="reading-total">
        {units >= 0 ? <><b>{num(units)}</b> units × {inr(farmer.gasRatePaise)} = <b>{inr(units * farmer.gasRatePaise)}</b></> : 'The reading cannot be less than the last one.'}
      </div>
    </FormModal>
  );
};

const PaymentDone = ({ farmer, id, onClose }) => (
  <Modal title="Payment saved" onClose={onClose} testId="payment-done">
    <div className="flex flex-col gap-3">
      <Notice type="success">The payment for {farmer.name} is recorded and its invoice is ready. It is also in the farmer's monthly sheet.</Notice>
      <InvoiceButton load={() => service.farmerInvoice(farmer.id, id)} name={farmer.name} label="View invoice" className={btnPrimary} />
      <button type="button" className={btnGhost} onClick={onClose}>Close</button>
    </div>
  </Modal>
);

const NewPayment = ({ farmer, onClose, onPaid }) => {
  const [key] = useState(newKey);
  const [f, set] = useForm({ date: todayIST(), direction: farmer.balancePaise < 0 || farmer.type === 'GAS' ? 'FROM_FARMER' : 'TO_FARMER', amount: '', method: 'CASH', reference: '' });
  return (
    <FormModal title={`Payment · ${farmer.name}`} testId="payment-form" submitLabel="Save payment" onClose={onClose} onSubmit={async () => { const r = await service.addPayment(farmer.id, { ...f, idempotencyKey: key }); onPaid(r.id); }}>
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

const MAX_PROOFS = 5;

/** How an expense was paid. */
const PaidBy = ({ f, set }) => (
  <div className="grid grid-cols-2 gap-3">
    <Field label="Paid by"><select className={inputCls} value={f.method} onChange={set('method')} data-testid="method">{METHODS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></Field>
    {(f.method === 'UPI' || f.method === 'BANK_TRANSFER') && <Field label="Transaction reference *"><input className={inputCls} value={f.reference} onChange={set('reference')} maxLength={80} data-testid="reference" /></Field>}
  </div>
);

const PayExpense = ({ expense, onClose }) => {
  const [f, set] = useForm({ date: todayIST(), method: 'CASH', reference: '' });
  return (
    <FormModal title={`Pay ${inr(expense.amountPaise)} · ${expense.categoryLabel}`} testId="pay-form" submitLabel="Save payment" onClose={onClose} onSubmit={() => service.payExpense(expense.id, f)}>
      <Field label="Payment date"><input type="date" className={inputCls} value={f.date} max={todayIST()} onChange={set('date')} /></Field>
      <PaidBy f={f} set={set} />
    </FormModal>
  );
};

const NewExpense = ({ onClose }) => {
  const [key] = useState(newKey);
  const [f, set] = useForm({ category: '', amount: '', date: todayIST(), note: '', payNow: 'no', method: 'CASH', reference: '' });
  const [files, setFiles] = useState([]);
  const [fileNote, setFileNote] = useState('');
  // choosing again adds to the list, so photos can be picked one at a time
  const addFiles = (e) => {
    const picked = [...e.target.files];
    e.target.value = '';
    const fresh = picked.filter((p) => !files.some((x) => x.name === p.name && x.size === p.size));
    setFileNote(files.length + fresh.length > MAX_PROOFS ? `Only ${MAX_PROOFS} files can be attached.` : '');
    setFiles([...files, ...fresh].slice(0, MAX_PROOFS));
  };
  const [categories, setCategories] = useState([]);
  useEffect(() => { service.categories().then((r) => setCategories(r.categories)).catch((e) => setLoadError(e.message)); }, []);
  const [options, setOptions] = useState({ brands: [], sellers: [] });
  const [brandId, setBrandId] = useState('');
  const [sellerId, setSellerId] = useState('');
  const [loadError, setLoadError] = useState('');
  // every brand, then the chosen brand's sellers; the employee's own brand is picked to begin with
  useEffect(() => {
    let alive = true;
    service.expenseOptions(brandId)
      .then((r) => { if (!alive) return; setOptions(r); if (!brandId && r.ownBrandId) setBrandId(r.ownBrandId); })
      .catch((e) => { if (alive) setLoadError(e.message); });
    return () => { alive = false; };
  }, [brandId]);
  return (
    <FormModal title="Add expense" testId="expense-form" submitLabel={f.payNow === 'yes' ? 'Save payment & send' : 'Send for approval'} onClose={onClose} onSubmit={() => service.addExpense({ ...f, brandId, sellerId, idempotencyKey: key }, files)}>
      {loadError && <Notice type="error">{loadError}</Notice>}
      <Field label="Brand *"><select className={inputCls} value={brandId} onChange={(e) => { setBrandId(e.target.value); setSellerId(''); setOptions((o) => ({ ...o, sellers: [] })); }} data-testid="brand"><option value="">Choose…</option>{options.brands.map((b) => <option key={b.brandId} value={b.brandId}>{b.name}{b.city ? ` (${b.city})` : ''}</option>)}</select></Field>
      <Field label="Seller (only if the expense is for a seller)"><select className={inputCls} value={sellerId} onChange={(e) => setSellerId(e.target.value)} disabled={!brandId} data-testid="seller"><option value="">{brandId && !options.sellers.length ? 'No sellers in this brand' : 'Not for a seller'}</option>{options.sellers.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select></Field>
      <Field label="Category *"><select className={inputCls} value={f.category} onChange={set('category')} data-testid="category"><option value="">Choose…</option>{categories.map((c) => <option key={c.key} value={c.key}>{c.label}</option>)}</select></Field>
      {f.category === 'OTHER' && <Field label="Type what the expense is *"><textarea className={inputCls} rows={2} value={f.note} onChange={set('note')} maxLength={500} placeholder="e.g. Pump repair, cement bags, tea for workers" autoFocus data-testid="other-note" /></Field>}
      <div className="grid grid-cols-2 gap-3">
        <Field label="Amount (₹) *"><input className={inputCls} inputMode="decimal" value={f.amount} onChange={set('amount')} data-testid="amount" /></Field>
        <Field label="Date"><input type="date" className={inputCls} value={f.date} max={todayIST()} onChange={set('date')} /></Field>
      </div>
      {f.category !== 'OTHER' && <Field label="What was it for?"><input className={inputCls} value={f.note} onChange={set('note')} maxLength={500} placeholder="Repair, material, petty expense…" /></Field>}
      <Field label={`Proof: photos or invoice * (up to ${MAX_PROOFS})`}><input type="file" accept="image/*,.pdf" multiple className="hidden" onChange={addFiles} data-testid="proof" />
        <span className={`${btnGhost} inline-flex items-center gap-1.5 cursor-pointer ${files.length >= MAX_PROOFS ? 'opacity-50' : ''}`}><Plus className="w-4 h-4" />{files.length ? 'Add more files' : 'Choose files'}</span></Field>
      {fileNote && <p className="m-0 text-xs font-semibold text-amber-700">{fileNote}</p>}
      {files.map((x, i) => <ChosenFile key={`${x.name}-${x.size}`} file={x} onRemove={() => { setFiles(files.filter((_, k) => k !== i)); setFileNote(''); }} />)}
      <Field label="Payment"><select className={inputCls} value={f.payNow} onChange={set('payNow')} data-testid="pay-now"><option value="no">Not paid yet (pay later)</option><option value="yes">Paid now: make an invoice</option></select></Field>
      {f.payNow === 'yes' && <PaidBy f={f} set={set} />}
    </FormModal>
  );
};

const Farmers = () => {
  const [farmers, setFarmers] = useState(null);
  const [error, setError] = useState('');
  const [q, setQ] = useState('');
  const [open, setOpen] = useState(null); // { kind, farmer }
  const [done, setDone] = useState(null); // { farmer, id }: the payment just saved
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
            <div className="min-w-0"><p className="m-0 font-bold text-slate-900">{f.name}</p><p className="m-0 text-xs text-slate-500">{[f.village, f.phone].filter(Boolean).join(' · ') || '—'}{gas(f) && `${f.meterNo ? ` · Meter #${f.meterNo}` : ''} · Reading ${num(f.lastReading)}`}</p></div>
            <Badge tone={f.active ? 'blue' : 'slate'}>{f.active ? TYPE_LABEL[f.type] : 'Stopped'}</Badge>
          </div>
          <p className="m-0 text-[13px]"><Balance paise={f.balancePaise} /></p>
          <div className="flex flex-wrap gap-2">
            {f.active && gas(f) && <button type="button" className={btnPrimary} onClick={() => setOpen({ kind: 'reading', farmer: f })} data-testid="add-reading">Gas reading</button>}
            {f.active && dung(f) && <Link to="/employee/dung-purchase" state={{ farmer: { name: f.name, phone: f.phone, village: f.village } }} className={`${btnGhost} no-underline`}>Dung entry</Link>}
            <button type="button" className={btnPrimary} onClick={() => setOpen({ kind: 'collect', farmer: f })} data-testid="open-collect">Collect / Pay</button>
            <button type="button" className={btnGhost} onClick={() => setOpen({ kind: 'view', farmer: f })} data-testid="view-farmer">View</button>
          </div>
        </div>
      ))}
      {open?.kind === 'new' && <NewFarmer onClose={close} />}
      {open?.kind === 'reading' && <NewReading farmer={open.farmer} onClose={close} />}
      {open?.kind === 'payment' && <NewPayment farmer={open.farmer} onClose={close} onPaid={(id) => setDone({ farmer: open.farmer, id })} />}
      {open?.kind === 'collect' && <CollectPaymentModal service={service} farmer={open.farmer} allowCombined={false} onClose={close} />}
      {open?.kind === 'view' && (
        <FarmerDetailsModal
          service={service}
          farmer={open.farmer}
          canManage={false}
          onQuickPayment={(fm) => setOpen({ kind: 'payment', farmer: fm })}
          onClose={() => setOpen(null)}
          onChanged={load}
        />
      )}
      {done && <PaymentDone {...done} onClose={() => setDone(null)} />}
      {open?.kind === 'sheet' && <Modal wide title={`${open.farmer.name} · monthly sheet`} onClose={() => setOpen(null)}><FarmerSheet service={service} farmerId={open.farmer.id} canCancel onChanged={load} /></Modal>}
    </div>
  );
};

const Expenses = () => {
  const [month, setMonth] = useState(() => todayIST().slice(0, 7));
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [adding, setAdding] = useState(false);
  const [paying, setPaying] = useState(null);
  const [viewing, setViewing] = useState(null); // { blob, name }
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
                <div><p className="m-0 font-bold text-slate-900">{x.categoryLabel} · {inr(x.amountPaise)}</p><p className="m-0 text-xs text-slate-500">{day(x.date)} · {x.brandName}{x.sellerName && ` · Seller: ${x.sellerName}`}{x.note && ` · ${x.note}`}</p></div>
                <Badge tone={EXPENSE_TONE[x.status]}>{x.status === 'PENDING' ? 'Waiting' : x.status === 'APPROVED' ? 'Approved' : 'Rejected'}</Badge>
              </div>
              {x.rejectReason && <p className="m-0 text-xs text-rose-700">Reason: {x.rejectReason}</p>}
              <p className={`m-0 text-xs font-semibold ${x.payment ? 'text-emerald-700' : 'text-amber-700'}`}>{x.payment ? `Paid on ${day(x.payment.paidOn)} · ${METHODS.find(([v]) => v === x.payment.method)?.[1] || x.payment.method}` : 'Not paid'}</p>
              <div className="flex flex-wrap gap-2">
                {!x.payment && x.status !== 'REJECTED' && <button type="button" className={btnPrimary} onClick={() => setPaying(x)} data-testid="pay">Pay</button>}
                {x.payment && <InvoiceButton load={() => service.expenseInvoice(x.id)} name={x.payment.code} />}
                {x.proofs.map((p, n) => <button key={n} type="button" className={btnGhost} onClick={() => run(async () => setViewing({ blob: await service.proof(x.id, n), name: p.name }))} data-testid="view-proof">{x.proofs.length > 1 ? `Proof ${n + 1}` : 'View proof'}</button>)}
                {x.status === 'PENDING' && !x.payment && <button type="button" className={btnGhost} onClick={() => window.confirm('Remove this expense?') && run(async () => { await service.withdrawExpense(x.id); await load(); })}>Remove</button>}
              </div>
            </div>
          ))}
        </>
      )}
      {paying && <PayExpense expense={paying} onClose={(saved) => { setPaying(null); if (saved) load(); }} />}
      {viewing && <ProofViewer {...viewing} onClose={() => setViewing(null)} />}
      {adding && <NewExpense onClose={(saved) => { setAdding(false); if (saved) load(); }} />}
    </div>
  );
};

export default function PortalFarmerLogs() {
  const [tab, setTab] = useState('farmers');
  return (
    <div className="w-full flex flex-col gap-4">
      <h1 className="m-0 text-xl font-bold text-slate-900">Purchases &amp; Farmer Logs</h1>
      <div className="grid grid-cols-3 gap-1 p-1 bg-slate-100 rounded-xl">
        {[['farmers', 'Farmers'], ['readings', 'Biogas reading'], ['expenses', 'Site expenses']].map(([v, label]) => (
          <button key={v} type="button" onClick={() => setTab(v)} data-testid={`tab-${v}`} className={`py-2 text-[14px] font-semibold rounded-lg border-0 cursor-pointer ${tab === v ? 'bg-white text-emerald-700 shadow-sm' : 'bg-transparent text-slate-600'}`}>{label}</button>
        ))}
      </div>
      {tab === 'farmers' && <Farmers />}
      {tab === 'readings' && <BiogasReadings service={service} canEnter />}
      {tab === 'expenses' && <Expenses />}
    </div>
  );
}
