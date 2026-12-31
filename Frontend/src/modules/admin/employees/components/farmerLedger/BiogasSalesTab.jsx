import React, { useCallback, useEffect, useState } from 'react';
import { Badge, Card, Empty, Field, Notice, Spinner, btnDanger, btnGhost, btnPrimary, inputCls, todayIST } from '../../../../employee/components/ui';
import { ChosenFile, METHODS, Modal, ProofViewer, day, inr, num } from '../../../../employee/components/FarmerLogUi';

const newKey = () => `bgs-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
const th = 'px-3 py-2';
const STATUS_TONE = { PAID: 'green', PARTIAL: 'amber', UNPAID: 'red' };

/** Separate Biogas Sales Management tab (creates receivables — farmer owes company). */
export const BiogasSalesTab = ({ service, brand }) => {
  const [farmers, setFarmers] = useState([]);
  const [data, setData] = useState(null);
  const [filters, setFilters] = useState({ from: '', to: '', farmerId: '', payStatus: '' });
  const [error, setError] = useState('');
  const [openNew, setOpenNew] = useState(false);
  const [cancelRow, setCancelRow] = useState(null);
  const [cancelReason, setCancelReason] = useState('');
  const [viewing, setViewing] = useState(null);
  const [busy, setBusy] = useState(false);

  const loadFarmers = useCallback(() => service.farmers().then((r) => setFarmers(r.farmers || [])).catch(() => {}), [service]);
  const load = useCallback(() => {
    const clean = Object.fromEntries(Object.entries(filters).filter(([, v]) => v));
    return service.biogasSales(clean).then(setData).catch((e) => setError(e.message));
  }, [service, filters]);

  useEffect(() => { loadFarmers(); }, [loadFarmers, brand]);
  useEffect(() => { setData(null); setError(''); load(); }, [load, brand]);

  const setF = (k) => (e) => setFilters((p) => ({ ...p, [k]: e.target.value }));

  const doCancel = async () => {
    setBusy(true);
    setError('');
    try {
      await service.cancelBiogasSale(cancelRow.id, cancelReason);
      setCancelRow(null);
      setCancelReason('');
      await load();
    } catch (e) { setError(e.message); }
    setBusy(false);
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="flex flex-wrap items-end gap-2">
          <label className="text-xs font-semibold text-slate-500">From<input type="date" className={`${inputCls} mt-1`} value={filters.from} onChange={setF('from')} /></label>
          <label className="text-xs font-semibold text-slate-500">To<input type="date" className={`${inputCls} mt-1`} value={filters.to} onChange={setF('to')} /></label>
          <label className="text-xs font-semibold text-slate-500">Farmer<select className={`${inputCls} mt-1`} value={filters.farmerId} onChange={setF('farmerId')}><option value="">All farmers</option>{farmers.map((f) => <option key={f.id} value={f.id}>{f.name}</option>)}</select></label>
          <label className="text-xs font-semibold text-slate-500">Status<select className={`${inputCls} mt-1`} value={filters.payStatus} onChange={setF('payStatus')}><option value="">All</option><option value="UNPAID">Unpaid</option><option value="PARTIAL">Partially Paid</option><option value="PAID">Paid</option></select></label>
        </div>
        <button type="button" data-perm="employees.manage" className={btnPrimary} onClick={() => setOpenNew(true)} data-testid="new-biogas-sale-btn">
          + New Biogas Sale
        </button>
      </div>

      {error && <Notice type="error">{error}</Notice>}
      {!data && !error && <Spinner />}
      {data && (
        <Card title={`Biogas Sales (${data.totals.count}) · Total ${inr(data.totals.amountPaise)} · Received ${inr(data.totals.receivedPaise)} · Pending ${inr(data.totals.balancePaise)}`}>
          {data.sales.length === 0 ? <Empty>No biogas sales recorded yet.</Empty> : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="text-left text-xs text-slate-500">
                    {['Code', 'Date', 'Farmer', 'Qty / Unit', 'Total', 'Received', 'Remaining', 'Status', 'Proof', ''].map((h) => <th key={h} className={th}>{h}</th>)}
                  </tr>
                </thead>
                <tbody>
                  {data.sales.map((s) => (
                    <tr key={s.id} className="border-t border-slate-100" data-testid="biogas-sale-row">
                      <td className={`${th} font-mono text-xs`}>{s.code}</td>
                      <td className={`${th} whitespace-nowrap`}>{day(s.saleDate)}{s.dueDate ? <span className="block text-[11px] text-slate-400">Due {day(s.dueDate)}</span> : ''}</td>
                      <td className={th}><b>{s.farmerName}</b>{s.farmerPhone && <span className="block text-xs text-slate-400">{s.farmerPhone}</span>}</td>
                      <td className={th}>{s.quantity ? `${num(s.quantity)} ${s.unit}` : 'Direct amount'}</td>
                      <td className={`${th} font-bold whitespace-nowrap`}>{inr(s.amountPaise)}</td>
                      <td className={`${th} text-emerald-700 whitespace-nowrap`}>{inr(s.receivedPaise)}</td>
                      <td className={`${th} font-semibold text-sky-700 whitespace-nowrap`}>{s.status === 'CANCELLED' ? '—' : inr(s.balancePaise)}</td>
                      <td className={th}>
                        {s.status === 'CANCELLED'
                          ? <Badge tone="slate">Cancelled</Badge>
                          : <Badge tone={STATUS_TONE[s.payStatus]}>{s.payStatus === 'PARTIAL' ? 'Partially Paid' : s.payStatus === 'PAID' ? 'Paid' : 'Unpaid'}</Badge>}
                      </td>
                      <td className={th}>
                        {s.proof ? (
                          <button type="button" className={btnGhost} onClick={async () => { try { setViewing({ blob: await service.biogasSaleProof(s.id), name: s.proof.name }); } catch (e) { setError(e.message); } }}>
                            View
                          </button>
                        ) : '—'}
                      </td>
                      <td className={`${th} text-right`}>
                        {s.status === 'RECORDED' && s.receivedPaise === 0 && (
                          <button type="button" data-perm="employees.manage" className="text-xs font-semibold text-rose-600 bg-transparent border-0 cursor-pointer hover:underline" onClick={() => { setCancelRow(s); setCancelReason(''); }}>
                            Cancel
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      )}

      {openNew && <NewBiogasSaleModal service={service} farmers={farmers} onClose={(saved) => { setOpenNew(false); if (saved) load(); }} />}
      {cancelRow && (
        <Modal title={`Cancel ${cancelRow.code}?`} onClose={() => !busy && setCancelRow(null)}>
          <div className="flex flex-col gap-3">
            <Field label="Reason for cancellation *"><input className={inputCls} value={cancelReason} onChange={(e) => setCancelReason(e.target.value)} maxLength={300} /></Field>
            <div className="flex justify-end gap-2">
              <button type="button" className={btnGhost} disabled={busy} onClick={() => setCancelRow(null)}>Keep</button>
              <button type="button" className={btnDanger} disabled={busy || !cancelReason.trim()} onClick={doCancel}>{busy ? 'Cancelling…' : 'Cancel Sale'}</button>
            </div>
          </div>
        </Modal>
      )}
      {viewing && <ProofViewer {...viewing} onClose={() => setViewing(null)} />}
    </div>
  );
};

const NewBiogasSaleModal = ({ service, farmers, onClose }) => {
  const [form, setForm] = useState({
    farmerId: farmers[0]?.id || '',
    saleDate: todayIST(),
    dueDate: '',
    quantity: '',
    unit: 'UNIT',
    rate: '',
    amount: '',
    amountReceived: '',
    paymentMethod: 'CASH',
    reference: '',
    remarks: '',
  });
  const [file, setFile] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [idemKey] = useState(newKey);

  const set = (k) => (e) => {
    const val = e.target.value;
    setError('');
    setForm((p) => {
      const next = { ...p, [k]: val };
      if ((k === 'quantity' || k === 'rate') && next.quantity && next.rate) {
        const q = Number(next.quantity);
        const r = Number(next.rate);
        if (Number.isFinite(q) && Number.isFinite(r) && q > 0 && r > 0) {
          next.amount = (q * r).toFixed(2);
        }
      }
      return next;
    });
  };

  const remaining = Math.max(0, (Number(form.amount) || 0) - (Number(form.amountReceived) || 0));

  const save = async (e) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      await service.addBiogasSale({ ...form, idempotencyKey: idemKey }, file);
      onClose(true);
    } catch (err) {
      setError(err.message);
    }
    setBusy(false);
  };

  return (
    <Modal title="Record Biogas Sale (Receivable)" onClose={() => !busy && onClose(false)} testId="biogas-sale-modal">
      <form onSubmit={save} className="flex flex-col gap-3">
        {error && <Notice type="error">{error}</Notice>}
        <Field label="Farmer / Customer *">
          <select className={inputCls} value={form.farmerId} onChange={set('farmerId')} required data-testid="bgs-farmer">
            <option value="">Select farmer…</option>
            {farmers.map((f) => <option key={f.id} value={f.id}>{f.name} {f.phone ? `(${f.phone})` : ''}</option>)}
          </select>
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Sale date *"><input type="date" className={inputCls} value={form.saleDate} max={todayIST()} onChange={set('saleDate')} required /></Field>
          <Field label="Due date (optional)"><input type="date" className={inputCls} value={form.dueDate} onChange={set('dueDate')} /></Field>
          <Field label="Quantity"><input className={inputCls} inputMode="decimal" value={form.quantity} onChange={set('quantity')} placeholder="e.g. 10" /></Field>
          <Field label="Unit">
            <select className={inputCls} value={form.unit} onChange={set('unit')}>
              <option value="UNIT">Meter Unit</option>
              <option value="M3">m³</option>
              <option value="KG">kg</option>
              <option value="CYLINDER">Cylinder</option>
            </select>
          </Field>
          <Field label="Rate (₹)"><input className={inputCls} inputMode="decimal" value={form.rate} onChange={set('rate')} placeholder="25.00" /></Field>
          <Field label="Total sale amount (₹) *"><input className={inputCls} inputMode="decimal" value={form.amount} onChange={set('amount')} placeholder="1000.00" required data-testid="bgs-amount" /></Field>
          <Field label="Amount received now (₹)"><input className={inputCls} inputMode="decimal" value={form.amountReceived} onChange={set('amountReceived')} placeholder="0.00" data-testid="bgs-received" /></Field>
          <Field label="Remaining receivable"><div className="px-3 py-2 rounded-xl border border-sky-200 bg-sky-50 text-sm font-bold text-sky-800">₹{remaining.toFixed(2)}</div></Field>
        </div>
        {(Number(form.amountReceived) || 0) > 0 && (
          <div className="grid grid-cols-2 gap-3">
            <Field label="Payment mode"><select className={inputCls} value={form.paymentMethod} onChange={set('paymentMethod')}>{METHODS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></Field>
            <Field label={form.paymentMethod === 'UPI' || form.paymentMethod === 'BANK_TRANSFER' ? 'Reference *' : 'Reference (optional)'}><input className={inputCls} value={form.reference} onChange={set('reference')} maxLength={80} /></Field>
          </div>
        )}
        <Field label="Remarks"><input className={inputCls} value={form.remarks} onChange={set('remarks')} maxLength={500} placeholder="Optional note" /></Field>
        <Field label="Supporting receipt / document (optional)">
          <input type="file" accept=".pdf,.jpg,.jpeg,.png,.webp" className="text-xs text-slate-600" onChange={(e) => setFile(e.target.files?.[0] || null)} />
          {file && <div className="mt-2"><ChosenFile file={file} onRemove={() => setFile(null)} /></div>}
        </Field>
        <div className="flex justify-end gap-2 pt-2">
          <button type="button" className={btnGhost} disabled={busy} onClick={() => onClose(false)}>Cancel</button>
          <button type="submit" className={btnPrimary} disabled={busy} data-testid="bgs-save">{busy ? 'Saving…' : 'Save Biogas Sale'}</button>
        </div>
      </form>
    </Modal>
  );
};

export default BiogasSalesTab;
