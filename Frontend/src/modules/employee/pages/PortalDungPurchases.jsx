import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Camera, Droplets, Leaf, Plus, Wallet, X } from 'lucide-react';
import { useLocation } from 'react-router-dom';
import { ChosenFile, InvoiceButton, ProofViewer } from '../components/FarmerLogUi';
import { employeeFarmerService } from '../../../services/farmerLogService';
import employeePortalService from '../../../services/employeePortalService';
import { Badge, Empty, Field, Notice, Spinner, btnDanger, btnGhost, btnPrimary, fmtDate, inputCls, todayIST } from '../components/ui';

const inr = (paise) => `₹${((paise || 0) / 100).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const num = (n) => Number(n || 0).toLocaleString('en-IN', { maximumFractionDigits: 3 });
const UNIT = { KG: 'kg', QUINTAL: 'quintal', TONNE: 'tonne', CYLINDER: 'cylinder', M3: 'm³' };
const TYPE = { COW: 'Cow dung', BUFFALO: 'Buffalo dung', MIXED: 'Mixed', OTHER: 'Other' };
const METHOD = { CASH: 'Cash', UPI: 'UPI', BANK_TRANSFER: 'Bank transfer', OTHER: 'Other' };
const PAY_TONE = { PAID: 'green', PARTIAL: 'amber', UNPAID: 'red' };
const PAY_LABEL = { PAID: 'Paid', PARTIAL: 'Part paid', UNPAID: 'Unpaid' };
const KG_PER = { KG: 1, QUINTAL: 100, TONNE: 1000 };

/** "12.5" + "120" -> paise, exact (no float rounding): quantity (3 decimals) x rate (2 decimals) */
const toPaiseSafe = (v) => { const s = String(v ?? '').trim(); if (!/^\d+(\.\d{1,2})?$/.test(s)) return null; const [w, f = ''] = s.split('.'); return Number(w) * 100 + Number(f.padEnd(2, '0')); };
const toMilliSafe = (v) => { const s = String(v ?? '').trim(); if (!/^\d+(\.\d{1,3})?$/.test(s)) return null; const [w, f = ''] = s.split('.'); return Number(w) * 1000 + Number(f.padEnd(3, '0')); };
const lineTotal = (q, r) => { const m = toMilliSafe(q); const p = toPaiseSafe(r); if (m == null || p == null) return null; return Math.round((m * p) / 1000); };

const Modal = ({ title, onClose, children, testId }) => {
  useEffect(() => { const h = (e) => e.key === 'Escape' && onClose(); window.addEventListener('keydown', h); return () => window.removeEventListener('keydown', h); }, [onClose]);
  return (
    <div className="fixed inset-0 z-[70] flex items-end sm:items-center justify-center sm:p-4 bg-slate-900/50" role="dialog" aria-label={title} data-testid={testId}>
      <div className="bg-white w-full sm:max-w-xl rounded-t-2xl sm:rounded-2xl shadow-2xl max-h-[94dvh] flex flex-col overflow-hidden">
        <div className="flex items-center justify-between px-4 sm:px-5 py-3 border-b border-slate-100">
          <p className="m-0 text-base font-bold text-slate-900">{title}</p>
          <button type="button" onClick={onClose} aria-label="Close" className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-500 border-0 bg-transparent cursor-pointer"><X className="w-5 h-5" /></button>
        </div>
        <div className="overflow-y-auto p-4 sm:p-5">{children}</div>
      </div>
    </div>
  );
};

const Seg = ({ value, onChange, options }) => (
  <div className="grid gap-1 p-1 bg-slate-100 rounded-xl" style={{ gridTemplateColumns: `repeat(${options.length}, minmax(0, 1fr))` }}>
    {options.map(([v, label]) => (
      <button key={v} type="button" onClick={() => onChange(v)} className={`py-2 text-[13px] font-semibold rounded-lg border-0 cursor-pointer ${value === v ? 'bg-white text-emerald-700 shadow-sm' : 'bg-transparent text-slate-600'}`}>{label}</button>
    ))}
  </div>
);

const formatRate = (paise, mult = 1) => String(Math.round(paise * mult) / 100);

const DungPaymentDone = ({ purchase, payment, onClose }) => {
  const [viewing, setViewing] = useState(null);
  const [error, setError] = useState('');
  const openBill = async () => {
    setError('');
    try {
      setViewing({
        blob: await employeePortalService.dungPaymentProof(purchase.id, payment.id),
        name: payment.receipt?.name || `bill-${payment.code || purchase.code}`,
      });
    } catch (err) { setError(err.message); }
  };
  return (
    <Modal title="Payment saved · Invoice ready" onClose={onClose} testId="dung-payment-done">
      <div className="flex flex-col gap-3">
        <Notice type="success">
          Payment of <b>{inr(payment.amountPaise)}</b> for <b>{purchase.farmer.name}</b> ({purchase.code}) is recorded.
          {payment.code && <> Invoice: <b>{payment.code}</b>.</>}
        </Notice>
        {error && <Notice type="error">{error}</Notice>}
        <InvoiceButton
          load={() => employeeFarmerService.dungInvoice(purchase.id, payment.id)}
          name={payment.code || purchase.code}
          label="Preview & download invoice"
          className={btnPrimary}
        />
        {payment.receipt && (
          <button type="button" className={btnGhost} onClick={openBill} data-testid="done-bill-proof">
            <Camera className="w-4 h-4 inline mr-1" />View bill proof
          </button>
        )}
        <button type="button" className={btnGhost} onClick={onClose}>Close</button>
      </div>
      {viewing && <ProofViewer {...viewing} onClose={() => setViewing(null)} />}
    </Modal>
  );
};

const NewPurchase = ({ farmers, standardRates, preset, onClose, onSaved }) => {
  const [key] = useState(() => (crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random()}`));
  const defaultDungPaise = standardRates?.dungRatePaise ?? null;
  const [rateCustom, setRateCustom] = useState(false);
  const [f, setF] = useState({ purchaseDate: todayIST(), farmerName: preset?.name || '', farmerPhone: preset?.phone || '', village: preset?.village || '', dungType: 'COW', quantity: '', unit: 'KG', rate: defaultDungPaise ? formatRate(defaultDungPaise, 1) : '', settlement: 'MONEY', cashPaid: '', paymentMethod: 'CASH', paymentReference: '', biogasQuantity: '', biogasUnit: 'CYLINDER', biogasRate: '', vehicleNo: '', notes: '' });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [file, setFile] = useState(null);
  const [billFile, setBillFile] = useState(null);
  useEffect(() => {
    if (defaultDungPaise && !rateCustom) {
      setF((p) => (p.rate === '' ? { ...p, rate: formatRate(defaultDungPaise, KG_PER[p.unit]) } : p));
    }
  }, [defaultDungPaise, rateCustom]);
  const set = (k) => (e) => setF((p) => ({ ...p, [k]: e.target.value }));
  const onUnitChange = (e) => {
    const nextUnit = e.target.value;
    setF((p) => ({
      ...p,
      unit: nextUnit,
      ...(defaultDungPaise && !rateCustom ? { rate: formatRate(defaultDungPaise, KG_PER[nextUnit]) } : {}),
    }));
  };
  const onRateChange = (e) => {
    setRateCustom(true);
    setF((p) => ({ ...p, rate: e.target.value }));
  };

  const pickFarmer = (name) => {
    const m = farmers.find((x) => x.name.toLowerCase() === name.trim().toLowerCase());
    setF((p) => (m ? { ...p, farmerName: name, farmerPhone: p.farmerPhone || m.phone, village: p.village || m.village, dungType: m.dungType || p.dungType, unit: m.lastUnit || p.unit, rate: rateCustom ? p.rate : (m.lastRatePaise ? String(m.lastRatePaise / 100) : (defaultDungPaise ? formatRate(defaultDungPaise, KG_PER[m.lastUnit || p.unit]) : p.rate)) } : { ...p, farmerName: name }));
  };

  const amount = lineTotal(f.quantity, f.rate);
  const withCash = f.settlement !== 'BIOGAS';
  const withGas = f.settlement !== 'MONEY';
  const cash = withCash ? (f.cashPaid === '' ? 0 : toPaiseSafe(f.cashPaid)) : 0;
  const gas = withGas ? lineTotal(f.biogasQuantity, f.biogasRate) : 0;
  const balance = amount == null ? null : amount - (cash || 0) - (gas || 0);
  const kg = toMilliSafe(f.quantity) != null ? (toMilliSafe(f.quantity) / 1000) * KG_PER[f.unit] : 0;

  const submit = async (e) => {
    e.preventDefault(); setError('');
    if (!f.farmerName.trim()) return setError('Enter the farmer\'s name.');
    if (amount == null || amount <= 0) return setError('Enter the quantity and the rate per unit.');
    if (withGas && (gas == null || gas <= 0)) return setError('Enter the biogas quantity and its price.');
    if (balance < 0) return setError(`Cash paid plus biogas value (${inr((cash || 0) + (gas || 0))}) is more than the dung amount (${inr(amount)}).`);
    if (withCash && (cash || 0) > 0 && !billFile) return setError('Upload a bill or payment proof image when an amount is paid.');
    setBusy(true);
    try { const r = await employeePortalService.addDungPurchase({ ...f, idempotencyKey: key }, file, billFile); onSaved(r.purchase); } catch (err) { setError(err.message); setBusy(false); }
  };

  return (
    <Modal title="New dung purchase" onClose={onClose} testId="dung-form">
      <form onSubmit={submit} className="flex flex-col gap-3.5">
        {error && <Notice type="error">{error}</Notice>}
        <div className="grid grid-cols-2 gap-3">
          <Field label="Farmer name *">
            <input list="dung-farmers" className={inputCls} value={f.farmerName} onChange={(e) => pickFarmer(e.target.value)} placeholder="Name" maxLength={100} autoComplete="off" data-testid="farmer-name" />
            <datalist id="dung-farmers">{farmers.map((x) => <option key={`${x.name}${x.phone}`} value={x.name}>{x.village}</option>)}</datalist>
          </Field>
          <Field label="Date"><input type="date" className={inputCls} value={f.purchaseDate} max={todayIST()} onChange={set('purchaseDate')} /></Field>
          <Field label="Phone"><input className={inputCls} inputMode="tel" value={f.farmerPhone} onChange={set('farmerPhone')} placeholder="Optional" maxLength={20} /></Field>
          <Field label="Village"><input className={inputCls} value={f.village} onChange={set('village')} placeholder="Optional" maxLength={100} /></Field>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <Field label="Type of dung"><select className={inputCls} value={f.dungType} onChange={set('dungType')}>{Object.entries(TYPE).map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></Field>
          <Field label="Unit"><select className={inputCls} value={f.unit} onChange={onUnitChange} data-testid="unit"><option value="KG">Kg</option><option value="QUINTAL">Quintal (100 kg)</option><option value="TONNE">Tonne (1000 kg)</option></select></Field>
          <Field label={`Quantity (${UNIT[f.unit]}) *`}><input className={inputCls} inputMode="decimal" value={f.quantity} onChange={set('quantity')} placeholder="0" data-testid="qty" /></Field>
          <Field label={`Rate per ${UNIT[f.unit]} (₹) *`}>
            <input className={inputCls} inputMode="decimal" value={f.rate} onChange={onRateChange} placeholder="0.00" data-testid="rate" />
            {defaultDungPaise ? (
              <span className="mt-1 flex items-center justify-between gap-2 text-[11px] text-slate-500">
                <span>Standard: {inr(defaultDungPaise * KG_PER[f.unit])} / {UNIT[f.unit]}</span>
                {rateCustom && f.rate !== formatRate(defaultDungPaise, KG_PER[f.unit]) && (
                  <button type="button" className="text-emerald-700 font-semibold bg-transparent border-0 p-0 cursor-pointer" onClick={() => { setRateCustom(false); setF((p) => ({ ...p, rate: formatRate(defaultDungPaise, KG_PER[p.unit]) })); }}>Use standard</button>
                )}
              </span>
            ) : null}
          </Field>
        </div>

        <div className="rounded-xl bg-emerald-50 border border-emerald-200 px-4 py-3 flex items-center justify-between gap-3">
          <div className="min-w-0"><p className="m-0 text-xs font-semibold text-emerald-800">Dung amount (farmer gets)</p>{kg > 0 && f.unit !== 'KG' && <p className="m-0 text-xs text-emerald-700">{num(kg)} kg in total</p>}</div>
          <p className="m-0 text-xl font-bold text-emerald-700" data-testid="amount">{amount == null ? '₹0.00' : inr(amount)}</p>
        </div>

        <div>
          <p className="m-0 mb-1.5 text-xs font-semibold text-slate-600">How is the farmer paid?</p>
          <Seg value={f.settlement} onChange={(v) => setF((p) => ({ ...p, settlement: v }))} options={[['MONEY', 'Money'], ['BIOGAS', 'Biogas'], ['BOTH', 'Both']]} />
        </div>

        {withCash && (
          <div className="flex flex-col gap-3">
            <div className="grid grid-cols-2 gap-3">
              <Field label="Amount paid now (₹)"><input className={inputCls} inputMode="decimal" value={f.cashPaid} onChange={set('cashPaid')} placeholder="0.00" data-testid="cash" /></Field>
              <Field label="Paid by"><select className={inputCls} value={f.paymentMethod} onChange={set('paymentMethod')}>{Object.entries(METHOD).map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></Field>
              {(f.paymentMethod === 'UPI' || f.paymentMethod === 'BANK_TRANSFER') && <div className="col-span-2"><Field label="Transaction reference *"><input className={inputCls} value={f.paymentReference} onChange={set('paymentReference')} maxLength={80} /></Field></div>}
            </div>
            {(cash || 0) > 0 && (
              <>
                <Field label="Bill / payment proof * (image or PDF)">
                  <input type="file" accept="image/jpeg,image/png,image/webp,image/*,.pdf" className="hidden" onChange={(e) => { setBillFile(e.target.files?.[0] || null); e.target.value = ''; setError(''); }} data-testid="dung-bill-proof" />
                  <span className={`${btnGhost} inline-flex items-center gap-1.5 cursor-pointer`}><Camera className="w-4 h-4" />{billFile ? 'Change bill proof' : 'Upload bill proof'}</span>
                </Field>
                {billFile && <ChosenFile file={billFile} onRemove={() => setBillFile(null)} />}
              </>
            )}
          </div>
        )}

        {withGas && (
          <div className="rounded-xl border border-sky-200 bg-sky-50/60 p-3 flex flex-col gap-3">
            <p className="m-0 text-[13px] font-bold text-sky-800 flex items-center gap-1.5"><Droplets className="w-4 h-4" /> Biogas given back to the farmer</p>
            <div className="grid grid-cols-3 gap-3">
              <Field label="Unit"><select className={inputCls} value={f.biogasUnit} onChange={set('biogasUnit')}><option value="CYLINDER">Cylinder</option><option value="KG">Kg</option><option value="M3">m³</option></select></Field>
              <Field label="Quantity"><input className={inputCls} inputMode="decimal" value={f.biogasQuantity} onChange={set('biogasQuantity')} placeholder="0" data-testid="gas-qty" /></Field>
              <Field label="Price per unit (₹)"><input className={inputCls} inputMode="decimal" value={f.biogasRate} onChange={set('biogasRate')} placeholder="0.00" data-testid="gas-rate" /></Field>
            </div>
            <p className="m-0 text-xs text-sky-900">Biogas value: <b data-testid="gas-value">{inr(gas || 0)}</b> — counted against the dung amount.</p>
          </div>
        )}

        <div className="rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-[13px] flex flex-col gap-1">
          <div className="flex justify-between"><span className="text-slate-500">Dung amount</span><b>{inr(amount || 0)}</b></div>
          {withCash && <div className="flex justify-between"><span className="text-slate-500">Paid in money</span><b>− {inr(cash || 0)}</b></div>}
          {withGas && <div className="flex justify-between"><span className="text-slate-500">Biogas returned</span><b>− {inr(gas || 0)}</b></div>}
          <div className="flex justify-between border-t border-slate-200 pt-1.5 mt-0.5"><span className="font-semibold text-slate-700">Still to pay the farmer</span><b className={balance > 0 ? 'text-amber-600' : balance < 0 ? 'text-rose-600' : 'text-emerald-600'} data-testid="balance">{inr(Math.max(balance || 0, 0))}</b></div>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <Field label="Vehicle no."><input className={inputCls} value={f.vehicleNo} onChange={set('vehicleNo')} placeholder="Optional" maxLength={20} /></Field>
          <Field label="Notes"><input className={inputCls} value={f.notes} onChange={set('notes')} placeholder="Optional" maxLength={500} /></Field>
        </div>

        <Field label="Dung photo (proof)">
          <input type="file" accept="image/jpeg,image/png,image/webp,image/*" className="hidden" onChange={(e) => { setFile(e.target.files?.[0] || null); e.target.value = ''; }} data-testid="dung-photo" />
          <span className={`${btnGhost} inline-flex items-center gap-1.5 cursor-pointer`}><Camera className="w-4 h-4" />{file ? 'Change photo' : 'Upload dung photo'}</span>
        </Field>
        {file && <ChosenFile file={file} onRemove={() => setFile(null)} />}

        <div className="flex gap-2 pt-1">
          <button type="button" className={`${btnGhost} flex-1`} onClick={onClose}>Cancel</button>
          <button type="submit" className={`${btnPrimary} flex-1`} disabled={busy} data-testid="save-dung">{busy ? 'Saving…' : 'Save purchase'}</button>
        </div>
      </form>
    </Modal>
  );
};

const Detail = ({ id, initial, onClose, onChanged, onPaid }) => {
  const [p, setP] = useState(initial);
  const [mode, setMode] = useState(null); // 'pay' | 'cancel'
  const [pay, setPay] = useState({ amount: '', method: 'CASH', reference: '' });
  const [payFile, setPayFile] = useState(null);
  const [reason, setReason] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [viewing, setViewing] = useState(null);
  const canCancel = p.status === 'RECORDED' && p.purchaseDate === todayIST();
  const openPhoto = async () => {
    setError('');
    try { setViewing({ blob: await employeePortalService.dungProof(p.id), name: p.proof?.name || `dung-${p.code}` }); } catch (err) { setError(err.message); }
  };
  const openBill = async (payment) => {
    setError('');
    try { setViewing({ blob: await employeePortalService.dungPaymentProof(p.id, payment.id), name: payment.receipt?.name || `bill-${payment.code || p.code}` }); } catch (err) { setError(err.message); }
  };

  const run = async (fn, after) => { setBusy(true); setError(''); try { const r = await fn(); setP(r.purchase); setMode(null); setPayFile(null); onChanged(); after?.(r.purchase); } catch (err) { setError(err.message); } finally { setBusy(false); } };
  const Row = ({ k, v }) => <div className="flex justify-between gap-3 py-1.5 text-[13px] border-b border-slate-100 last:border-0"><span className="text-slate-500">{k}</span><span className="font-semibold text-slate-800 text-right">{v}</span></div>;

  return (
    <Modal title={p.code} onClose={onClose} testId="dung-detail">
      <div className="flex flex-col gap-3">
        {error && <Notice type="error">{error}</Notice>}
        <div className="flex items-center gap-2 flex-wrap">
          {p.status === 'CANCELLED' ? <Badge tone="slate">Cancelled</Badge> : <Badge tone={PAY_TONE[p.payStatus]}>{PAY_LABEL[p.payStatus]}</Badge>}
          <span className="text-xs text-slate-500">{fmtDate(`${p.purchaseDate}T12:00:00+05:30`)}</span>
        </div>
        <div>
          <Row k="Farmer" v={`${p.farmer.name}${p.farmer.village ? `, ${p.farmer.village}` : ''}`} />
          {p.farmer.phone && <Row k="Phone" v={p.farmer.phone} />}
          <Row k="Dung" v={`${TYPE[p.dungType]} · ${num(p.quantity)} ${UNIT[p.unit]}${p.unit !== 'KG' ? ` (${num(p.quantityKg)} kg)` : ''}`} />
          <Row k="Rate" v={`${inr(p.ratePaise)} / ${UNIT[p.unit]}`} />
          <Row k="Dung amount" v={inr(p.amountPaise)} />
          <Row k="Paid in money" v={inr(p.cashPaidPaise)} />
          {p.biogas && <Row k="Biogas returned" v={`${num(p.biogas.quantity)} ${UNIT[p.biogas.unit]} @ ${inr(p.biogas.ratePaise)} = ${inr(p.biogas.valuePaise)}`} />}
          <Row k="Still to pay" v={<span className={p.balancePaise > 0 ? 'text-amber-600' : 'text-emerald-600'}>{inr(p.balancePaise)}</span>} />
          {p.vehicleNo && <Row k="Vehicle" v={p.vehicleNo} />}
          {p.notes && <Row k="Notes" v={p.notes} />}
          {p.proof && <Row k="Proof photo" v={<button type="button" onClick={openPhoto} className="inline-flex items-center gap-1 text-sky-700 font-semibold text-xs bg-sky-50 border border-sky-200 rounded-lg px-2 py-1 cursor-pointer" data-testid="dung-view-photo"><Camera className="w-3.5 h-3.5" />View photo</button>} />}
          {p.status === 'CANCELLED' && <Row k="Cancelled" v={p.cancelReason} />}
        </div>
        {p.payments.length > 0 && (
          <div><p className="m-0 mb-1 text-xs font-bold text-slate-600">Payments to the farmer</p>
            {p.payments.map((x) => (
              <div key={x.id} className="flex justify-between items-center gap-2 text-[13px] py-1">
                <span className="text-slate-500 min-w-0 truncate">{fmtDate(`${x.paidOn}T12:00:00+05:30`)} · {METHOD[x.method]}{x.reference ? ` · ${x.reference}` : ''}</span>
                <span className="flex items-center gap-2 shrink-0">
                  <b>{inr(x.amountPaise)}</b>
                  {x.receipt && <button type="button" onClick={() => openBill(x)} className="text-sky-700 text-xs font-semibold bg-transparent border-0 cursor-pointer whitespace-nowrap" data-testid="payment-bill-proof">Bill</button>}
                  <InvoiceButton load={() => employeeFarmerService.dungInvoice(id, x.id)} name={x.code || p.code} label="Invoice" className="text-emerald-700 text-xs font-semibold bg-transparent border-0 cursor-pointer whitespace-nowrap" />
                </span>
              </div>
            ))}
          </div>
        )}

        {mode === 'pay' && (
          <div className="rounded-xl border border-slate-200 p-3 flex flex-col gap-3">
            <div className="grid grid-cols-2 gap-3">
              <Field label={`Amount (max ${inr(p.balancePaise)})`}><input className={inputCls} inputMode="decimal" value={pay.amount} onChange={(e) => setPay({ ...pay, amount: e.target.value })} data-testid="settle-amount" /></Field>
              <Field label="Paid by"><select className={inputCls} value={pay.method} onChange={(e) => setPay({ ...pay, method: e.target.value })}>{Object.entries(METHOD).map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></Field>
            </div>
            {(pay.method === 'UPI' || pay.method === 'BANK_TRANSFER') && <Field label="Transaction reference *"><input className={inputCls} value={pay.reference} onChange={(e) => setPay({ ...pay, reference: e.target.value })} /></Field>}
            <Field label="Bill / payment proof * (image or PDF)">
              <input type="file" accept="image/jpeg,image/png,image/webp,image/*,.pdf" className="hidden" onChange={(e) => { setPayFile(e.target.files?.[0] || null); e.target.value = ''; setError(''); }} data-testid="settle-bill-proof" />
              <span className={`${btnGhost} inline-flex items-center gap-1.5 cursor-pointer`}><Camera className="w-4 h-4" />{payFile ? 'Change bill proof' : 'Upload bill proof'}</span>
            </Field>
            {payFile && <ChosenFile file={payFile} onRemove={() => setPayFile(null)} />}
            <div className="flex gap-2">
              <button className={`${btnGhost} flex-1`} onClick={() => { setMode(null); setPayFile(null); }}>Back</button>
              <button
                className={`${btnPrimary} flex-1`}
                disabled={busy}
                data-testid="settle-save"
                onClick={() => {
                  if (!payFile) { setError('Upload a bill or payment proof image when recording a payment.'); return; }
                  run(
                    () => employeePortalService.settleDungPurchase(id, pay, payFile),
                    (updated) => { const latest = updated.payments?.[updated.payments.length - 1]; if (latest) onPaid?.(updated, latest); }
                  );
                }}
              >
                {busy ? 'Saving…' : 'Save payment & invoice'}
              </button>
            </div>
          </div>
        )}
        {mode === 'cancel' && (
          <div className="rounded-xl border border-rose-200 bg-rose-50/50 p-3 flex flex-col gap-3">
            <Field label="Reason for cancelling *"><input className={inputCls} value={reason} onChange={(e) => setReason(e.target.value)} maxLength={300} data-testid="cancel-reason" /></Field>
            <div className="flex gap-2"><button className={`${btnGhost} flex-1`} onClick={() => setMode(null)}>Back</button><button className={`${btnDanger} flex-1`} disabled={busy} data-testid="cancel-confirm" onClick={() => run(() => employeePortalService.cancelDungPurchase(id, reason))}>Cancel purchase</button></div>
          </div>
        )}
        {!mode && p.status === 'RECORDED' && (
          <div className="flex gap-2">
            {p.balancePaise > 0 && <button className={`${btnPrimary} flex-1`} data-testid="pay-farmer" onClick={() => { setPay({ amount: String(p.balancePaise / 100), method: 'CASH', reference: '' }); setMode('pay'); }}><Wallet className="w-4 h-4" /> Pay farmer</button>}
            {canCancel && <button className={`${btnGhost} flex-1`} data-testid="cancel-purchase" onClick={() => setMode('cancel')}>Cancel entry</button>}
          </div>
        )}
        {!canCancel && p.status === 'RECORDED' && <p className="m-0 text-xs text-slate-400">An entry can be cancelled by you only on the day it was made. Ask your admin after that.</p>}
      </div>
      {viewing && <ProofViewer {...viewing} onClose={() => setViewing(null)} />}
    </Modal>
  );
};

export default function PortalDungPurchases() {
  const [month, setMonth] = useState(todayIST().slice(0, 7));
  const [data, setData] = useState(null);
  const [farmers, setFarmers] = useState([]);
  const [standardRates, setStandardRates] = useState(null);
  const [error, setError] = useState('');
  const preset = useLocation().state?.farmer || null; // came from a farmer card: open the form for them
  const [adding, setAdding] = useState(Boolean(preset));
  const [open, setOpen] = useState(null);
  const [done, setDone] = useState(null); // { purchase, payment } : invoice ready after paying
  const [toast, setToast] = useState('');

  const load = useCallback(async () => {
    try { const [d, fr] = await Promise.all([employeePortalService.dungPurchases({ month }), employeePortalService.dungFarmers()]); setData(d); setFarmers(fr.farmers || []); setStandardRates(fr.standardRates || null); setError(''); } catch (err) { setError(err.message); }
  }, [month]);
  useEffect(() => { setData(null); load(); }, [load]);

  const t = data?.totals;
  const cards = useMemo(() => (t ? [
    ['Dung bought', `${num(t.quantityKg)} kg`, 'text-slate-900'], ['Total amount', inr(t.amountPaise), 'text-slate-900'], ['Paid in money', inr(t.cashPaidPaise), 'text-emerald-600'],
    ['Biogas returned', inr(t.biogasPaise), 'text-sky-600'], ['Still to pay', inr(t.balancePaise), t.balancePaise > 0 ? 'text-amber-600' : 'text-emerald-600'], ['Farmers', t.farmers, 'text-slate-900'],
  ] : []), [t]);

  return (
    <div className="flex flex-col gap-3 sm:gap-4">
      <div className="flex items-center justify-between gap-3">
        <div className="min-w-0"><h1 className="m-0 text-lg sm:text-2xl font-bold text-slate-900">Dung purchase</h1><p className="m-0 text-xs sm:text-sm text-slate-500">Dung bought from farmers, and how each farmer is paid.</p></div>
        <button className={`${btnPrimary} shrink-0`} onClick={() => setAdding(true)} data-testid="new-dung"><Plus className="w-4 h-4" /> New</button>
      </div>
      {toast && <Notice type="success">{toast}</Notice>}
      {error && <Notice type="error">{error}</Notice>}
      <div className="flex items-center gap-2"><label className="text-xs font-semibold text-slate-500">Month</label><input type="month" className={`${inputCls} !w-auto`} value={month} max={todayIST().slice(0, 7)} onChange={(e) => e.target.value && setMonth(e.target.value)} /></div>
      {!data && !error ? <Spinner /> : data && (
        <>
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2 sm:gap-3 [&>*]:min-w-0" data-testid="dung-totals">
            {cards.map(([k, v, c]) => <div key={k} className="bg-white border border-slate-200 rounded-2xl p-3"><p className="m-0 text-[11px] sm:text-xs font-semibold text-slate-500">{k}</p><p className={`m-0 mt-1 text-base sm:text-lg font-bold truncate ${c}`}>{v}</p></div>)}
          </div>
          {data.purchases.length === 0 ? (
            <div className="border-2 border-dashed border-slate-200 rounded-2xl py-10 px-4 text-center"><Leaf className="w-8 h-8 mx-auto text-slate-300" /><Empty>No dung purchases this month. Tap “New” to add one.</Empty></div>
          ) : (
            <div className="flex flex-col gap-2" data-testid="dung-list">
              {data.purchases.map((p) => (
                <button key={p.id} type="button" onClick={() => setOpen(p)} className={`text-left bg-white border border-slate-200 rounded-2xl p-3 sm:p-4 cursor-pointer hover:border-emerald-300 ${p.status === 'CANCELLED' ? 'opacity-60' : ''}`}>
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0"><p className="m-0 text-sm font-bold text-slate-900 truncate">{p.farmer.name}{p.farmer.village ? <span className="font-medium text-slate-500">, {p.farmer.village}</span> : null}</p>
                      <p className="m-0 text-xs text-slate-500">{fmtDate(`${p.purchaseDate}T12:00:00+05:30`)} · {TYPE[p.dungType]} · {num(p.quantity)} {UNIT[p.unit]} @ {inr(p.ratePaise)}</p></div>
                    {p.status === 'CANCELLED' ? <Badge tone="slate">Cancelled</Badge> : <Badge tone={PAY_TONE[p.payStatus]}>{PAY_LABEL[p.payStatus]}</Badge>}
                  </div>
                  <div className="flex items-center justify-between mt-2 text-[13px]">
                    <span className="font-bold text-slate-900">{inr(p.amountPaise)}</span>
                    <span className="text-xs text-slate-500 text-right">{p.proof ? <span className="inline-flex items-center gap-0.5 text-sky-700 font-semibold mr-2"><Camera className="w-3 h-3" />Photo</span> : null}{p.biogas ? `Biogas ${inr(p.biogas.valuePaise)} · ` : ''}{p.status === 'CANCELLED' ? 'Not counted' : p.balancePaise > 0 ? <b className="text-amber-600">Due {inr(p.balancePaise)}</b> : 'Settled'}</span>
                  </div>
                </button>
              ))}
            </div>
          )}
        </>
      )}
      {adding && (
        <NewPurchase
          farmers={farmers}
          standardRates={standardRates}
          preset={preset}
          onClose={() => setAdding(false)}
          onSaved={(p) => {
            setAdding(false);
            load();
            const paid = p.payments?.[p.payments.length - 1];
            if (p.cashPaidPaise > 0 && paid) {
              setDone({ purchase: p, payment: paid });
            } else {
              setToast(`Saved ${p.code} — ${p.farmer.name}, ${inr(p.amountPaise)}.`);
              setTimeout(() => setToast(''), 5000);
            }
          }}
        />
      )}
      {open && <Detail id={open.id} initial={open} onClose={() => setOpen(null)} onChanged={load} onPaid={(purchase, payment) => { setOpen(null); setDone({ purchase, payment }); }} />}
      {done && <DungPaymentDone {...done} onClose={() => setDone(null)} />}
    </div>
  );
}
