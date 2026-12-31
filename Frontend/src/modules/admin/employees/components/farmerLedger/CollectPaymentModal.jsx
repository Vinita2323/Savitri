import React, { useCallback, useEffect, useState } from 'react';
import { Badge, Field, Notice, Spinner, btnGhost, btnPrimary, inputCls, todayIST } from '../../../../employee/components/ui';
import { ChosenFile, METHODS, Modal, day, inr } from '../../../../employee/components/FarmerLogUi';

const newKey = () => `pay-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;

const MODE_OPTIONS = [
  ['BIOGAS_RECEIVABLE', 'Biogas Receivable', 'Collect money from farmer (reduces biogas dues)'],
  ['DUNG_PAYABLE', 'Dung Payable', 'Pay money to farmer (reduces dung dues)'],
  ['COMBINED', 'Combined Settlement', 'Adjust both dung & biogas dues together (oldest first)'],
];

/** Payment Collection / Payout Modal with live FIFO preview, explicit confirmation, and optional proof. */
export const CollectPaymentModal = ({ service, farmer, defaultMode = 'BIOGAS_RECEIVABLE', allowCombined = true, onClose }) => {
  const modeOptions = allowCombined ? MODE_OPTIONS : MODE_OPTIONS.filter(([v]) => v !== 'COMBINED');
  const [mode, setMode] = useState(defaultMode === 'COMBINED' && !allowCombined ? 'BIOGAS_RECEIVABLE' : defaultMode);
  const [amount, setAmount] = useState('');
  const [date, setDate] = useState(todayIST());
  const [method, setMethod] = useState('CASH');
  const [reference, setReference] = useState('');
  const [note, setNote] = useState('');
  const [file, setFile] = useState(null);
  const [preview, setPreview] = useState(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [step, setStep] = useState('form'); // 'form' | 'confirm' | 'done'
  const [result, setResult] = useState(null);
  const [idemKey] = useState(newKey);

  const loadPreview = useCallback(async (selectedMode, amt) => {
    setLoading(true);
    setError('');
    try {
      const r = await service.previewPayment(farmer.id, { mode: selectedMode, amount: amt });
      setPreview(r.preview);
    } catch (err) {
      setError(err.message);
    }
    setLoading(false);
  }, [service, farmer.id]);

  useEffect(() => {
    const timer = setTimeout(() => { loadPreview(mode, amount); }, amount ? 250 : 0);
    return () => clearTimeout(timer);
  }, [mode, amount, loadPreview]);

  const handleConfirmStep = (e) => {
    e.preventDefault();
    setError('');
    if (!preview?.valid) {
      setError(preview?.validationError || 'Enter a valid amount within the total eligible outstanding balance.');
      return;
    }
    if ((method === 'UPI' || method === 'BANK_TRANSFER') && !reference.trim()) {
      setError('Enter the transaction reference for UPI / bank transfer.');
      return;
    }
    setStep('confirm');
  };

  const handleSave = async () => {
    setBusy(true);
    setError('');
    try {
      const r = await service.collectPayment(
        farmer.id,
        { mode, amount, date, method, reference, note, idempotencyKey: idemKey },
        file
      );
      setResult(r);
      setStep('done');
    } catch (err) {
      setError(err.message);
      setStep('form');
    }
    setBusy(false);
  };

  return (
    <Modal wide title={`Payment Collection & Adjustment · ${farmer.name}`} onClose={() => !busy && onClose(step === 'done')} testId="collect-payment-modal">
      {step === 'done' && result ? (
        <div className="flex flex-col gap-4">
          <Notice type="success">
            {result.duplicate ? 'Duplicate request detected — existing payment returned.' : `Payment ${result.payment.code} saved successfully and allocated FIFO.`}
          </Notice>
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 text-sm">
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
              <div className="text-xs text-slate-500">Amount</div>
              <div className="font-bold text-slate-900">{inr(result.payment.amountPaise)}</div>
            </div>
            {result.balancesAfter && (
              <>
                <div className="rounded-xl border border-amber-200 bg-amber-50 p-3">
                  <div className="text-xs text-amber-700">Remaining Dung Payable</div>
                  <div className="font-bold text-amber-900">{inr(result.balancesAfter.dungPayablePaise)}</div>
                </div>
                <div className="rounded-xl border border-sky-200 bg-sky-50 p-3">
                  <div className="text-xs text-sky-700">Remaining Biogas Receivable</div>
                  <div className="font-bold text-sky-900">{inr(result.balancesAfter.biogasReceivablePaise)}</div>
                </div>
              </>
            )}
          </div>
          <div>
            <p className="m-0 mb-2 text-xs font-bold uppercase text-slate-500">Recorded Allocations</p>
            <div className="overflow-x-auto border border-slate-200 rounded-xl">
              <table className="w-full text-xs">
                <thead className="bg-slate-50 text-slate-500">
                  <tr>
                    <th className="text-left px-3 py-2">Entry</th>
                    <th className="text-left px-3 py-2">Due Date</th>
                    <th className="text-right px-3 py-2">Allocated</th>
                    <th className="text-right px-3 py-2">New Balance</th>
                  </tr>
                </thead>
                <tbody>
                  {(result.allocations || []).map((a, i) => (
                    <tr key={i} className="border-t border-slate-100">
                      <td className="px-3 py-2 font-medium text-slate-800">{a.label || a.targetCode}</td>
                      <td className="px-3 py-2 text-slate-500">{day(a.dueDateUsed)}</td>
                      <td className="px-3 py-2 text-right font-bold text-emerald-700">{inr(a.amountPaise)}</td>
                      <td className="px-3 py-2 text-right text-slate-700">{inr(a.newBalancePaise)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
          <div className="flex justify-end">
            <button type="button" className={btnPrimary} onClick={() => onClose(true)}>Done</button>
          </div>
        </div>
      ) : (
        <div className="flex flex-col gap-4">
          {error && <Notice type="error">{error}</Notice>}

          {/* Mode Selector: Separate default modes + explicit Combined Settlement */}
          <div className={`grid grid-cols-1 ${allowCombined ? 'sm:grid-cols-3' : 'sm:grid-cols-2'} gap-2`}>
            {modeOptions.map(([val, title, desc]) => (
              <button
                key={val}
                type="button"
                disabled={step === 'confirm'}
                onClick={() => { setMode(val); setStep('form'); }}
                data-testid={`pay-mode-${val.toLowerCase()}`}
                className={`text-left p-3 rounded-xl border cursor-pointer transition-colors ${mode === val ? 'border-emerald-500 bg-emerald-50' : 'border-slate-200 bg-white hover:bg-slate-50'}`}
              >
                <div className="text-xs font-bold text-slate-900 flex items-center gap-1.5">
                  {title}
                  {val === 'COMBINED' && <Badge tone="amber">Explicit</Badge>}
                </div>
                <div className="text-[11px] text-slate-500 mt-0.5">{desc}</div>
              </button>
            ))}
          </div>

          {preview && (
            <>
              {preview.legacyOpeningDuePaise !== 0 && !preview.legacyOpeningConverted && (
                <Notice type="warning">
                  Unconverted <b>Legacy Opening Balance</b> of <b>{inr(Math.abs(preview.legacyOpeningDuePaise))}</b> ({preview.legacyOpeningDuePaise < 0 ? 'Company owes farmer' : 'Farmer owes company'}) is excluded from FIFO allocation until manually converted from the Farmer Ledger.
                </Notice>
              )}

              {/* Separate Outstanding Breakdown Cards */}
              <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 text-xs">
                <div className="rounded-xl border border-amber-200 bg-amber-50/70 p-2.5">
                  <div className="text-amber-700 font-medium">Previous Dung Dues</div>
                  <div className="text-sm font-bold text-amber-900 mt-0.5">{inr(preview.previousDungOutstandingPaise)}</div>
                </div>
                <div className="rounded-xl border border-amber-200 bg-white p-2.5">
                  <div className="text-amber-700 font-medium">Current Dung Dues</div>
                  <div className="text-sm font-bold text-amber-900 mt-0.5">{inr(preview.currentDungOutstandingPaise)}</div>
                </div>
                <div className="rounded-xl border border-sky-200 bg-sky-50/70 p-2.5">
                  <div className="text-sky-700 font-medium">Previous Biogas Dues</div>
                  <div className="text-sm font-bold text-sky-900 mt-0.5">{inr(preview.previousBiogasOutstandingPaise)}</div>
                </div>
                <div className="rounded-xl border border-sky-200 bg-white p-2.5">
                  <div className="text-sky-700 font-medium">Current Biogas Dues</div>
                  <div className="text-sm font-bold text-sky-900 mt-0.5">{inr(preview.currentBiogasOutstandingPaise)}</div>
                </div>
                <div className="rounded-xl border border-emerald-300 bg-emerald-50 p-2.5 col-span-2 sm:col-span-1">
                  <div className="text-emerald-800 font-semibold">Total Eligible</div>
                  <div className="text-sm font-bold text-emerald-900 mt-0.5" data-testid="eligible-outstanding">{inr(preview.totalEligibleOutstandingPaise)}</div>
                </div>
              </div>
            </>
          )}

          {step === 'form' ? (
            <form onSubmit={handleConfirmStep} className="flex flex-col gap-3">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <Field label={mode === 'DUNG_PAYABLE' ? 'Amount paying to farmer (₹) *' : 'Amount being collected (₹) *'}>
                  <input className={inputCls} inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="8000.00" required data-testid="collect-amount" />
                </Field>
                <Field label="Payment date *">
                  <input type="date" className={inputCls} value={date} max={todayIST()} onChange={(e) => setDate(e.target.value)} required />
                </Field>
                <Field label="Payment mode *">
                  <select className={inputCls} value={method} onChange={(e) => setMethod(e.target.value)}>
                    {METHODS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
                  </select>
                </Field>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <Field label={method === 'UPI' || method === 'BANK_TRANSFER' ? 'Transaction reference *' : 'Reference (optional)'}>
                  <input className={inputCls} value={reference} onChange={(e) => setReference(e.target.value)} maxLength={80} placeholder="UTR / receipt no." />
                </Field>
                <Field label="Remarks (optional)">
                  <input className={inputCls} value={note} onChange={(e) => setNote(e.target.value)} maxLength={300} placeholder="Optional note" />
                </Field>
              </div>
              <Field label="Payment proof (optional for all payment methods)">
                <input type="file" accept=".pdf,.jpg,.jpeg,.png,.webp" className="text-xs text-slate-600" onChange={(e) => setFile(e.target.files?.[0] || null)} />
                {file && <div className="mt-2"><ChosenFile file={file} onRemove={() => setFile(null)} /></div>}
              </Field>

              {loading && <Spinner />}
              {preview?.validationError && <Notice type="error">{preview.validationError}</Notice>}

              {/* Live Automatic FIFO Adjustment Preview */}
              {preview && preview.proposedAllocations.length > 0 && (
                <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 flex flex-col gap-2">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <span className="font-bold text-slate-800">Automatic FIFO Adjustment Preview (Oldest Dues First)</span>
                    <span className="text-slate-600">
                      Remaining after save: <b className="text-amber-700">Dung {inr(preview.remainingDungOutstandingPaise)}</b> · <b className="text-sky-700">Biogas {inr(preview.remainingBiogasOutstandingPaise)}</b>
                    </span>
                  </div>
                  <div className="overflow-x-auto bg-white rounded-lg border border-slate-200">
                    <table className="w-full text-xs">
                      <thead className="bg-slate-50 text-slate-500">
                        <tr>
                          <th className="text-left px-3 py-1.5">Transaction</th>
                          <th className="text-left px-3 py-1.5">Category</th>
                          <th className="text-left px-3 py-1.5">Due / Date</th>
                          <th className="text-right px-3 py-1.5">Before</th>
                          <th className="text-right px-3 py-1.5">Adjusted</th>
                          <th className="text-right px-3 py-1.5">After</th>
                        </tr>
                      </thead>
                      <tbody>
                        {preview.proposedAllocations.map((a, i) => (
                          <tr key={i} className="border-t border-slate-100" data-testid="preview-alloc-row">
                            <td className="px-3 py-1.5 font-medium text-slate-800">{a.label}</td>
                            <td className="px-3 py-1.5"><Badge tone={a.category === 'DUNG' ? 'amber' : 'blue'}>{a.category === 'DUNG' ? 'Dung Payable' : 'Biogas Recv.'}</Badge></td>
                            <td className="px-3 py-1.5 text-slate-500">{day(a.dueDateUsed)}</td>
                            <td className="px-3 py-1.5 text-right text-slate-600">{inr(a.previousBalancePaise)}</td>
                            <td className="px-3 py-1.5 text-right font-bold text-emerald-700">{inr(a.amountPaise)}</td>
                            <td className="px-3 py-1.5 text-right text-slate-800">{inr(a.newBalancePaise)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              <div className="flex justify-end gap-2 pt-2">
                <button type="button" className={btnGhost} onClick={() => onClose(false)}>Cancel</button>
                <button type="submit" className={btnPrimary} disabled={loading || !preview?.valid} data-testid="collect-review-btn">
                  Review & Confirm
                </button>
              </div>
            </form>
          ) : (
            <div className="flex flex-col gap-3 rounded-xl border border-emerald-200 bg-emerald-50/50 p-4">
              <p className="m-0 text-sm font-bold text-slate-900">Confirm Payment Allocation</p>
              <p className="m-0 text-xs text-slate-600">
                Save <b>{inr(preview?.amountPaise)}</b> ({mode === 'COMBINED' ? 'Combined Settlement' : mode === 'DUNG_PAYABLE' ? 'Dung Payable' : 'Biogas Receivable'}) via <b>{method}</b> on <b>{day(date)}</b>?
                This will adjust <b>{preview?.proposedAllocations?.length || 0}</b> outstanding entr{preview?.proposedAllocations?.length === 1 ? 'y' : 'ies'} atomically.
              </p>
              <div className="text-xs text-slate-700">
                Remaining Dung Payable: <b>{inr(preview?.remainingDungOutstandingPaise)}</b> · Remaining Biogas Receivable: <b>{inr(preview?.remainingBiogasOutstandingPaise)}</b>
              </div>
              <div className="flex justify-end gap-2 pt-1">
                <button type="button" className={btnGhost} disabled={busy} onClick={() => setStep('form')}>Back</button>
                <button type="button" className={btnPrimary} disabled={busy} onClick={handleSave} data-testid="collect-confirm-save">
                  {busy ? 'Saving…' : 'Confirm & Save Payment'}
                </button>
              </div>
            </div>
          )}
        </div>
      )}
    </Modal>
  );
};

export default CollectPaymentModal;
