import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Download, Paperclip, Pencil, Trash2, Wallet } from 'lucide-react';
import purchaseManageService from '../../../services/purchaseManageService';
import { SupplierStateFields } from '../../../components/GstSplitFields';
import PurchaseHeadSelector from '../../../components/PurchaseHeadSelector';
import { Notice, btnDanger, btnGhost, btnPrimary, inputCls } from '../../employee/components/ui';
import { Labeled, Modal, METHODS, PayChip, fmtMoney, today } from './purchaseUi';

/** The edit form's starting values for one purchase */
const editValues = (kind, p) => (kind === 'dung'
  ? { farmerName: p.farmer.name, farmerPhone: p.farmer.phone, village: p.farmer.village, dungType: p.dungType, vehicleNo: p.vehicleNo, notes: p.notes, purchaseDate: p.purchaseDate, quantity: String(p.quantity), unit: p.unit, rate: String(p.ratePaise / 100), reason: '' }
  : { ...(kind === 'seller' ? { hsnCode: p.hsnCode || '', gstPercent: p.gstPercent != null ? String(p.gstPercent) : '', unitPrice: p.unitPrice != null ? String(p.unitPrice) : '' } : {}), supplierName: p.supplierName, supplierGstin: p.supplierGstin || '', supplierStateCode: p.supplierStateCode || '', supplierPhone: p.supplierPhone, supplierEmail: p.supplierEmail, supplierAddress: p.supplierAddress, invoiceNumber: p.invoiceNumber, notes: p.notes, purchaseDate: p.purchaseDate, purchaseHeadId: p.purchaseHeadId, purchaseSubHeadId: p.purchaseSubHeadId, reason: '' });

/**
 * Edit / Pay / Delete for one purchase (dung, admin or seller). Buttons carry data-perm, so an admin only sees what the
 * Super Admin has allowed; reversing a payment is Super Admin only. The server enforces all of it again.
 */
export default function PurchaseManageBar({ kind, id, onChanged, onDeleted, payOnly = false, autoOpen = '', onDismiss }) {
  const [p, setP] = useState(null);
  const [mode, setMode] = useState(null); // edit | pay | delete | reverse
  const [target, setTarget] = useState(null);
  const [f, setF] = useState({});
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const autoDone = useRef(false);
  const load = useCallback(() => purchaseManageService.get(kind, id).then((r) => {
    setP(r.purchase); setError('');
    // opened from a "Pay" button: go straight to the payment form
    const x = r.purchase;
    if (autoOpen === 'pay' && !autoDone.current && x.status === 'RECORDED' && x.balancePaise > 0) {
      autoDone.current = true;
      setF({ amount: String(x.balancePaise / 100), method: 'CASH', reference: '', paidOn: today(), note: '' });
      setMode('pay');
    } else if (autoOpen === 'edit' && !autoDone.current && x.status !== 'CANCELLED') {
      autoDone.current = true;
      setF(editValues(kind, x));
      setMode('edit');
    }
  }).catch((e) => setError(e.message)), [kind, id, autoOpen]);
  useEffect(() => { setP(null); load(); }, [load]);
  // onDismiss: the caller wants only the payment popup (a "Pay" button in a list), not the whole payment panel
  const dialogOnly = Boolean(onDismiss);
  const closeModal = () => { setMode(null); onDismiss?.(); };
  const problem = (message) => <Modal title="Record payment" onClose={onDismiss} testId="mg-pay-modal"><Notice type="error">{message}</Notice></Modal>;
  if (!p) {
    if (!error) return null;
    return dialogOnly ? problem(error) : <Notice type="error">{error}</Notice>;
  }

  const isDung = kind === 'dung';
  const open = p.status === 'RECORDED';
  const total = isDung ? p.amountPaise : p.totalPaise;
  const paid = isDung ? p.cashPaidPaise + (p.biogas?.valuePaise || 0) : p.paidPaise;
  const balance = isDung ? p.balancePaise : p.balancePaise;
  const payStatus = p.payStatus;
  const priceLocked = kind === 'seller' && (p.payments || []).some((x) => !x.reversed);
  const lockedAmount = isDung && (p.cashPaidPaise > 0 || p.biogas);
  const set = (k) => (e) => setF((x) => ({ ...x, [k]: e.target.value }));

  const start = (m) => {
    setError(''); setMode(m);
    if (m === 'edit') setF(editValues(kind, p));
    if (m === 'pay') setF({ amount: String(balance / 100), method: 'CASH', reference: '', paidOn: today(), note: '' });
    if (m === 'delete' || m === 'reverse') setF({ reason: '' });
  };
  const run = async (fn, after) => { setBusy(true); setError(''); try { const r = await fn(); setMode(null); setTarget(null); if (!dialogOnly) await load(); after?.(r); onChanged?.(); onDismiss?.(); } catch (e) { setError(e.message); } finally { setBusy(false); } };

  const pickReceipt = (e) => {
    const file = e.target.files?.[0] || null;
    if (file && file.size > 5 * 1024 * 1024) { e.target.value = ''; setError('The receipt is larger than 5 MB.'); setF((x) => ({ ...x, receipt: null })); return; }
    setError(''); setF((x) => ({ ...x, receipt: file }));
  };

  const submitEdit = () => {
    const body = { ...f };
    if (isDung && lockedAmount) { delete body.quantity; delete body.unit; delete body.rate; }
    if (!isDung && !body.purchaseHeadId) { delete body.purchaseHeadId; delete body.purchaseSubHeadId; }
    if (kind === 'seller' && (priceLocked || String(body.unitPrice) === String(p.unitPrice))) delete body.unitPrice;
    if (kind === 'seller' && (priceLocked || String(body.gstPercent) === String(p.gstPercent ?? ''))) delete body.gstPercent;
    return run(() => purchaseManageService.edit(kind, id, body));
  };
  const livePays = (p.payments || []);

  const payModal = mode === 'pay' && (
    <Modal title="Record payment" onClose={closeModal} testId="mg-pay-modal" footer={<><button type="button" className={btnGhost} onClick={closeModal}>Close</button><button type="button" data-testid="mg-pay-save" className={btnPrimary} disabled={busy} onClick={() => run(() => purchaseManageService.pay(kind, id, f))}>{busy ? 'Saving…' : 'Save payment'}</button></>}>
      <div className="grid grid-cols-2 gap-3">
        {error && <div className="col-span-2"><Notice type="error">{error}</Notice></div>}
        <div className="col-span-2 text-sm text-slate-600">{dialogOnly && <p className="m-0 mb-1 text-xs text-slate-500" data-testid="mg-pay-for">{p.code} · {p.supplierName}</p>}Balance due: <b>{fmtMoney(balance)}</b></div>
        <Labeled label="Amount (₹)"><input data-testid="mg-pay-amount" className={inputCls} inputMode="decimal" value={f.amount} onChange={set('amount')} /></Labeled>
        <Labeled label="Paid on"><input type="date" className={inputCls} max={today()} value={f.paidOn} onChange={set('paidOn')} /></Labeled>
        <Labeled label="Paid by"><select className={inputCls} value={f.method} onChange={set('method')}>{Object.entries(METHODS).map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></Labeled>
        <Labeled label={['UPI', 'BANK_TRANSFER', 'CHEQUE'].includes(f.method) ? 'Reference *' : 'Reference'}><input data-testid="mg-pay-ref" className={inputCls} value={f.reference} onChange={set('reference')} maxLength={80} /></Labeled>
        <div className="col-span-2"><Labeled label="Note"><input className={inputCls} value={f.note} onChange={set('note')} maxLength={200} /></Labeled></div>
        <div className="col-span-2"><Labeled label="Upload receipt (optional)" hint="PDF, JPG, PNG or WEBP, up to 5 MB"><input type="file" data-testid="mg-pay-receipt" className={inputCls} accept=".pdf,.jpg,.jpeg,.png,.webp" onChange={pickReceipt} /></Labeled></div>
      </div>
    </Modal>
  );
  if (dialogOnly) return payModal || (p.status === 'RECORDED' && balance > 0 ? null : problem('Nothing is due on this purchase.'));

  return (
    <div className="space-y-3 rounded-xl border border-slate-200 bg-slate-50/60 p-3" data-testid="manage-bar">
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <p className="m-0 text-xs font-extrabold uppercase tracking-wide text-slate-500">Payment</p>
        <PayChip status={payStatus} />
      </div>
      <div className="grid grid-cols-3 gap-2 text-sm">
        <div><p className="m-0 text-[11px] text-slate-500">Total</p><p className="m-0 font-bold" data-testid="mg-total">{fmtMoney(total)}</p></div>
        <div><p className="m-0 text-[11px] text-slate-500">Paid</p><p className="m-0 font-bold text-emerald-700" data-testid="mg-paid">{fmtMoney(paid)}</p></div>
        <div><p className="m-0 text-[11px] text-slate-500">Balance</p><p className={`m-0 font-bold ${balance > 0 ? 'text-amber-600' : 'text-emerald-700'}`} data-testid="mg-balance">{fmtMoney(balance)}</p></div>
      </div>
      {error && !mode && <Notice type="error">{error}</Notice>}
      {livePays.length > 0 && (
        <ul className="m-0 p-0 list-none space-y-1.5" data-testid="mg-payments">
          {livePays.map((x) => (
            <li key={x.id} className={`flex items-center justify-between gap-2 text-xs ${x.reversed ? 'opacity-50 line-through' : ''}`}>
              <span className="text-slate-600 min-w-0 truncate">{x.paidOn} · {METHODS[x.method] || x.method}{x.reference ? ` · ${x.reference}` : ''}{x.by ? ` · ${x.by}` : ''}{x.reversed ? ` · reversed (${x.reverseReason})` : ''}</span>
              <span className="flex items-center gap-1.5 shrink-0"><b>{fmtMoney(x.amountPaise)}</b>
                {x.receipt && <button type="button" data-testid="mg-receipt" className="inline-flex items-center gap-0.5 text-[11px] font-semibold text-emerald-700 bg-transparent border-0 cursor-pointer p-0.5" title={x.receipt.name} onClick={() => purchaseManageService.receipt(kind, id, x.id, x.receipt.name).catch((e) => setError(e.message))}><Paperclip size={13} /> Receipt</button>}
                <button type="button" className="text-slate-500 hover:text-emerald-700 bg-transparent border-0 cursor-pointer p-0.5" title="Download slip" aria-label="Download slip" onClick={() => purchaseManageService.slip(kind, id, x.id).catch((e) => setError(e.message))}><Download size={14} /></button>
                {!x.reversed && <button type="button" data-perm="super.only" data-testid="mg-reverse" className="text-[11px] font-semibold text-rose-600 bg-transparent border-0 cursor-pointer p-0.5" onClick={() => { setTarget(x); start('reverse'); }}>Reverse</button>}
              </span>
            </li>
          ))}
        </ul>
      )}
      <div className="flex flex-wrap gap-2">
        {open && balance > 0 && <button type="button" data-perm="purchases.manage" data-testid="mg-pay" className={btnPrimary} onClick={() => start('pay')}><Wallet size={14} /> Pay</button>}
        {!payOnly && p.status !== 'CANCELLED' && <button type="button" data-perm="purchases.edit" data-testid="mg-edit" className={btnGhost} onClick={() => start('edit')}><Pencil size={14} /> Edit</button>}
        {!payOnly && <button type="button" data-perm="purchases.delete" data-testid="mg-delete" className={btnDanger} onClick={() => start('delete')}><Trash2 size={14} /> Delete</button>}
      </div>

      {mode === 'edit' && (
        <Modal title="Edit purchase" onClose={() => setMode(null)} testId="mg-edit-modal" footer={<><button type="button" className={btnGhost} onClick={() => setMode(null)}>Close</button><button type="button" data-testid="mg-edit-save" className={btnPrimary} disabled={busy} onClick={submitEdit}>{busy ? 'Saving…' : 'Save changes'}</button></>}>
          <div className="grid sm:grid-cols-2 gap-3">
            {error && <div className="sm:col-span-2"><Notice type="error">{error}</Notice></div>}
            {isDung ? (<>
              <Labeled label="Farmer name"><input className={inputCls} value={f.farmerName} onChange={set('farmerName')} /></Labeled>
              <Labeled label="Phone"><input className={inputCls} value={f.farmerPhone} onChange={set('farmerPhone')} /></Labeled>
              <Labeled label="Village"><input className={inputCls} value={f.village} onChange={set('village')} /></Labeled>
              <Labeled label="Date"><input type="date" className={inputCls} max={today()} value={f.purchaseDate} onChange={set('purchaseDate')} /></Labeled>
              <Labeled label="Type"><select className={inputCls} value={f.dungType} onChange={set('dungType')}><option value="COW">Cow</option><option value="BUFFALO">Buffalo</option><option value="MIXED">Mixed</option><option value="OTHER">Other</option></select></Labeled>
              <Labeled label="Vehicle no."><input className={inputCls} value={f.vehicleNo} onChange={set('vehicleNo')} /></Labeled>
              <Labeled label="Quantity"><input className={inputCls} disabled={lockedAmount} value={f.quantity} onChange={set('quantity')} /></Labeled>
              <Labeled label="Unit"><select className={inputCls} disabled={lockedAmount} value={f.unit} onChange={set('unit')}><option value="KG">Kg</option><option value="QUINTAL">Quintal</option><option value="TONNE">Tonne</option></select></Labeled>
              <Labeled label="Rate per unit (₹)"><input className={inputCls} disabled={lockedAmount} value={f.rate} onChange={set('rate')} /></Labeled>
              {lockedAmount && <p className="sm:col-span-2 m-0 text-xs text-amber-700">Quantity and rate are locked because a payment or biogas return exists. Reverse the payments first, or delete and re-enter the purchase.</p>}
            </>) : (<>
              <Labeled label="Supplier name"><input className={inputCls} value={f.supplierName} onChange={set('supplierName')} /></Labeled>
              <SupplierStateFields gstin={f.supplierGstin} stateCode={f.supplierStateCode} inputClass={inputCls} onChange={(patch) => setF((x) => ({ ...x, ...patch }))} />
              <Labeled label="Supplier phone"><input className={inputCls} value={f.supplierPhone} onChange={set('supplierPhone')} /></Labeled>
              {kind === 'admin' && <Labeled label="Supplier email"><input className={inputCls} value={f.supplierEmail} onChange={set('supplierEmail')} /></Labeled>}
              {kind === 'admin' && <Labeled label="Supplier address"><input className={inputCls} value={f.supplierAddress} onChange={set('supplierAddress')} /></Labeled>}
              <Labeled label="Invoice no."><input className={inputCls} value={f.invoiceNumber} onChange={set('invoiceNumber')} /></Labeled>
              {kind === 'seller' && <Labeled label="HSN code" hint="4 to 8 digits"><input data-testid="mg-hsn" className={inputCls} inputMode="numeric" maxLength={8} value={f.hsnCode} onChange={(e) => setF((x) => ({ ...x, hsnCode: e.target.value.replace(/\D/g, '').slice(0, 8) }))} /></Labeled>}
              {kind === 'seller' && <Labeled label="GST rate %" hint={priceLocked ? 'Locked: a payment was recorded' : 'GST is added on the price'}><input data-testid="mg-gst" className={inputCls} inputMode="decimal" disabled={priceLocked} value={f.gstPercent} onChange={set('gstPercent')} /></Labeled>}
              {kind === 'seller' && <Labeled label="Price per unit (₹)" hint={priceLocked ? 'Locked: a payment was recorded' : `Quantity ${p.quantity} stays the same; the total follows the price`}><input data-testid="mg-unitprice" className={inputCls} inputMode="decimal" disabled={priceLocked} value={f.unitPrice} onChange={set('unitPrice')} /></Labeled>}
              <Labeled label="Purchase date"><input type="date" className={inputCls} max={today()} value={f.purchaseDate} onChange={set('purchaseDate')} /></Labeled>
              <div className="sm:col-span-2"><PurchaseHeadSelector mode="form" headId={f.purchaseHeadId} subHeadId={f.purchaseSubHeadId} selectClassName={inputCls} labelClassName="block text-xs font-semibold text-slate-600 mb-1" onChange={({ purchaseHeadId, purchaseSubHeadId }) => setF((x) => ({ ...x, purchaseHeadId, purchaseSubHeadId }))} /></div>
              <p className="sm:col-span-2 m-0 text-xs text-slate-500">{kind === 'seller' ? 'Product and quantity are locked because they changed the stock.' : 'Products, quantity and price are locked because they changed the stock.'} To change them, delete this purchase (the stock is taken back) and enter it again.</p>
            </>)}
            <div className="sm:col-span-2"><Labeled label="Notes"><input className={inputCls} value={f.notes} onChange={set('notes')} maxLength={500} /></Labeled></div>
            <div className="sm:col-span-2"><Labeled label="Reason for the change *"><input data-testid="mg-edit-reason" className={inputCls} value={f.reason} onChange={set('reason')} maxLength={300} /></Labeled></div>
          </div>
        </Modal>
      )}
      {payModal}
      {mode === 'delete' && (
        <Modal title="Delete this purchase permanently?" onClose={() => setMode(null)} testId="mg-delete-modal" footer={<><button type="button" className={btnGhost} onClick={() => setMode(null)}>Keep it</button><button type="button" data-testid="mg-delete-confirm" className={btnDanger} disabled={busy || !f.reason?.trim()} onClick={() => run(() => purchaseManageService.remove(kind, id, f.reason), () => onDeleted?.())}>{busy ? 'Deleting…' : 'Delete permanently'}</button></>}>
          {error && <Notice type="error">{error}</Notice>}
          <p className="m-0 mb-3 text-sm text-slate-600">{kind === 'dung' ? 'The purchase and its payment records are removed and no longer counted anywhere.' : 'The stock this purchase added is taken back first. This only works if that stock has not been sold or removed.'} This can not be undone. A record of who deleted it and why is kept in the audit log.</p>
          <Labeled label="Reason *"><input data-testid="mg-delete-reason" className={inputCls} value={f.reason} onChange={set('reason')} maxLength={300} /></Labeled>
        </Modal>
      )}
      {mode === 'reverse' && target && (
        <Modal title="Reverse this payment?" onClose={() => { setMode(null); setTarget(null); }} testId="mg-reverse-modal" footer={<><button type="button" className={btnGhost} onClick={() => { setMode(null); setTarget(null); }}>Keep it</button><button type="button" data-testid="mg-reverse-confirm" className={btnDanger} disabled={busy || !f.reason?.trim()} onClick={() => run(() => purchaseManageService.reverse(kind, id, target.id, f.reason))}>Reverse payment</button></>}>
          {error && <Notice type="error">{error}</Notice>}
          <p className="m-0 mb-3 text-sm text-slate-600">{fmtMoney(target.amountPaise)} paid on {target.paidOn} will stop counting and the balance goes back up. The payment stays in the history marked as reversed.</p>
          <Labeled label="Reason *"><input className={inputCls} value={f.reason} onChange={set('reason')} maxLength={300} /></Labeled>
        </Modal>
      )}
    </div>
  );
}
