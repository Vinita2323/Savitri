import React, { useState } from 'react';
import { Field, Notice, btnGhost, btnPrimary, inputCls, todayIST } from '../../../../employee/components/ui';
import { ChosenFile, Modal, inr } from '../../../../employee/components/FarmerLogUi';

const newKey = () => `opn-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;

/** Modal to add a new Opening Balance / Previous Dues entry, convert Legacy Opening Balance, or adjust an existing one. */
export const OpeningBalanceModal = ({ service, farmer, mode = 'create', opening = null, onClose }) => {
  const isConvert = mode === 'convert';
  const isAdjust = mode === 'adjust';

  const legacyAmount = Math.abs(farmer?.openingDuePaise || 0);
  const [form, setForm] = useState({
    type: isAdjust ? opening.type : (isConvert ? (farmer?.openingDuePaise < 0 ? 'DUNG_PURCHASE' : 'BIOGAS_SALE') : 'DUNG_PURCHASE'),
    amount: isAdjust ? String((opening.amountPaise || 0) / 100) : (isConvert ? String(legacyAmount / 100) : ''),
    entryDate: isAdjust ? opening.entryDate : todayIST(),
    dueDate: isAdjust ? (opening.dueDate || '') : '',
    remarks: isAdjust ? (opening.remarks || '') : '',
    reason: '',
  });
  const [file, setFile] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [needDupConfirm, setNeedDupConfirm] = useState(false);
  const [idemKey] = useState(newKey);

  const set = (k) => (e) => {
    setError('');
    setNeedDupConfirm(false);
    setForm((p) => ({ ...p, [k]: e.target.value }));
  };

  const submit = async (e, confirmDuplicate = false) => {
    e?.preventDefault();
    setBusy(true);
    setError('');
    try {
      if (isConvert) {
        await service.convertLegacyOpening(farmer.id, {
          type: form.type,
          entryDate: form.entryDate,
          dueDate: form.dueDate,
          remarks: form.remarks,
        });
      } else if (isAdjust) {
        await service.adjustOpeningBalance(opening.id, {
          amount: form.amount,
          dueDate: form.dueDate,
          remarks: form.remarks,
          reason: form.reason,
        });
      } else {
        await service.addOpeningBalance(
          farmer.id,
          {
            type: form.type,
            amount: form.amount,
            entryDate: form.entryDate,
            dueDate: form.dueDate,
            remarks: form.remarks,
            idempotencyKey: idemKey,
            confirmDuplicate: confirmDuplicate ? 'true' : 'false',
          },
          file
        );
      }
      onClose(true);
    } catch (err) {
      const msg = err.message || 'Could not save.';
      if (!isConvert && !isAdjust && /already exists.*Confirm/i.test(msg)) {
        setNeedDupConfirm(true);
      }
      setError(msg);
    }
    setBusy(false);
  };

  const title = isConvert
    ? `Convert Legacy Opening Balance · ${farmer.name}`
    : isAdjust
      ? `Adjust Opening Balance · ${opening.code}`
      : `Add Previous Dues · ${farmer.name}`;

  return (
    <Modal title={title} onClose={() => !busy && onClose(false)} testId="opening-balance-modal">
      <form onSubmit={(e) => submit(e, false)} className="flex flex-col gap-3">
        {isConvert && (
          <Notice type="info">
            Current <b>Legacy Opening Balance</b> is <b>{inr(legacyAmount)}</b> ({farmer.openingDuePaise < 0 ? 'Company owes farmer' : 'Farmer owes company'}).
            The legacy field will remain untouched as a historical record. Choose which ledger category it belongs to below.
          </Notice>
        )}
        {isAdjust && (
          <Notice type="info">
            Current amount: <b>{inr(opening.amountPaise)}</b> · Already settled: <b>{inr(opening.paidPaise)}</b> · Remaining: <b>{inr(opening.balancePaise)}</b>.
            Adjustments are logged in the audit history and never silently overwrite previous values.
          </Notice>
        )}
        {error && <Notice type="error">{error}</Notice>}

        {!isAdjust && (
          <Field label="Opening balance type *">
            <select className={inputCls} value={form.type} onChange={set('type')} data-testid="opening-type">
              <option value="DUNG_PURCHASE">Dung Purchase (Payable — Company owes farmer)</option>
              <option value="BIOGAS_SALE">Biogas Sales (Receivable — Farmer owes company)</option>
            </select>
          </Field>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {!isConvert && (
            <Field label={isAdjust ? 'New amount (₹) *' : 'Previous outstanding amount (₹) *'}>
              <input className={inputCls} inputMode="decimal" value={form.amount} onChange={set('amount')} placeholder="5000.00" required data-testid="opening-amount" />
            </Field>
          )}
          {!isAdjust && (
            <Field label="Entry date *">
              <input type="date" className={inputCls} value={form.entryDate} max={todayIST()} onChange={set('entryDate')} required data-testid="opening-entry-date" />
            </Field>
          )}
          <Field label="Original due date (optional)">
            <input type="date" className={inputCls} value={form.dueDate} onChange={set('dueDate')} data-testid="opening-due-date" />
          </Field>
        </div>

        {isAdjust && (
          <Field label="Reason for adjustment *">
            <input className={inputCls} value={form.reason} onChange={set('reason')} maxLength={300} placeholder="e.g. Revised per signed paper register" required data-testid="opening-reason" />
          </Field>
        )}

        <Field label="Remarks">
          <textarea className={inputCls} rows={2} value={form.remarks} onChange={set('remarks')} maxLength={500} placeholder="Optional reference note or register page" />
        </Field>

        {!isConvert && !isAdjust && (
          <Field label="Supporting document / photo (optional)">
            <input type="file" accept=".pdf,.jpg,.jpeg,.png,.webp" className="text-xs text-slate-600" onChange={(e) => setFile(e.target.files?.[0] || null)} />
            {file && <div className="mt-2"><ChosenFile file={file} onRemove={() => setFile(null)} /></div>}
          </Field>
        )}

        <div className="flex justify-end gap-2 pt-2">
          <button type="button" className={btnGhost} disabled={busy} onClick={() => onClose(false)}>Cancel</button>
          {needDupConfirm ? (
            <button type="button" className={btnPrimary} disabled={busy} onClick={() => submit(null, true)}>
              {busy ? 'Saving…' : 'Confirm & Save Duplicate'}
            </button>
          ) : (
            <button type="submit" className={btnPrimary} disabled={busy} data-testid="opening-save">
              {busy ? 'Saving…' : isConvert ? 'Convert Legacy Balance' : isAdjust ? 'Record Adjustment' : 'Save Opening Balance'}
            </button>
          )}
        </div>
      </form>
    </Modal>
  );
};

export default OpeningBalanceModal;
