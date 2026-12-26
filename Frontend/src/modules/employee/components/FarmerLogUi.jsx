import React, { useCallback, useEffect, useState } from 'react';
import { Download, X } from 'lucide-react';
import { Badge, Empty, Field, Notice, Spinner, btnDanger, btnGhost, btnPrimary, inputCls, todayIST } from './ui';

export const inr = (paise) => `₹${(Math.abs(paise || 0) / 100).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
export const num = (n) => Number(n || 0).toLocaleString('en-IN', { maximumFractionDigits: 3 });
export const day = (d) => (d ? d.split('-').reverse().join('-') : '—');
export const TYPE_LABEL = { DUNG: 'Gives dung', GAS: 'Takes gas', BOTH: 'Dung + gas' };
export const CATEGORIES = [['MESS', 'Mess'], ['NATURAL_FARM', 'Natural Farm'], ['BIOGAS_PLANT', 'Biogas Plant'], ['VERMICOMPOST', 'Vermicompost'], ['WASTE_SERVICES', 'Waste Services'], ['OTHER', 'Other / Miscellaneous']];
export const EXPENSE_TONE = { PENDING: 'amber', APPROVED: 'green', REJECTED: 'red' };
export const METHODS = [['CASH', 'Cash'], ['UPI', 'UPI'], ['BANK_TRANSFER', 'Bank transfer'], ['OTHER', 'Other']];

export const Balance = ({ paise }) => (
  paise > 0 ? <b className="text-amber-600">To pay farmer {inr(paise)}</b>
    : paise < 0 ? <b className="text-sky-700">Farmer owes {inr(paise)}</b>
      : <b className="text-emerald-600">Nothing due</b>
);

export const Modal = ({ title, onClose, children, testId, wide }) => (
  <div className="fixed inset-0 z-[70] flex items-end sm:items-center justify-center sm:p-4 bg-slate-900/50" role="dialog" aria-label={title} data-testid={testId}>
    <div className={`bg-white w-full ${wide ? 'sm:max-w-4xl' : 'sm:max-w-lg'} rounded-t-2xl sm:rounded-2xl shadow-2xl max-h-[94dvh] flex flex-col overflow-hidden`}>
      <div className="flex items-center justify-between px-4 sm:px-5 py-3 border-b border-slate-100">
        <p className="m-0 text-base font-bold text-slate-900">{title}</p>
        <button type="button" onClick={onClose} aria-label="Close" className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-500 border-0 bg-transparent cursor-pointer"><X className="w-5 h-5" /></button>
      </div>
      <div className="overflow-y-auto p-4 sm:p-5">{children}</div>
    </div>
  </div>
);

export const saveBlob = (data, name) => {
  const url = URL.createObjectURL(data);
  const a = document.createElement('a');
  a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
};

/** One farmer's month: the day-wise sheet, PDF / Excel download, and the entries behind it. */
export const FarmerSheet = ({ service, farmerId, canCancel, onChanged }) => {
  const [month, setMonth] = useState(() => todayIST().slice(0, 7));
  const [sheet, setSheet] = useState(null);
  const [error, setError] = useState('');
  const [cancel, setCancel] = useState(null);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState('');

  const load = useCallback(() => service.sheet(farmerId, month).then((r) => setSheet(r.sheet)).catch((e) => setError(e.message)), [service, farmerId, month]);
  useEffect(() => { setSheet(null); setError(''); load(); }, [load]);

  const download = async (format) => {
    setBusy(format); setError('');
    try { saveBlob(await service.sheetFile(farmerId, month, format), `farmer-${sheet.farmer.name}-${month}.${format}`); } catch (e) { setError(e.message); }
    setBusy('');
  };
  const doCancel = async () => {
    setBusy('cancel'); setError('');
    try { await service.cancelEntry(cancel.kind, cancel.id, reason); setCancel(null); setReason(''); await load(); onChanged?.(); } catch (e) { setError(e.message); }
    setBusy('');
  };
  const t = sheet?.totals;
  const cell = (v, f) => (v ? f(v) : '—');

  return (
    <div className="flex flex-col gap-3" data-testid="farmer-sheet">
      <div className="flex flex-wrap items-end gap-2 justify-between">
        <label className="text-xs font-semibold text-slate-500">Month<input type="month" className={`${inputCls} mt-1`} value={month} max={todayIST().slice(0, 7)} onChange={(e) => e.target.value && setMonth(e.target.value)} /></label>
        <div className="flex gap-2">
          <button type="button" className={btnGhost} disabled={!sheet || !!busy} onClick={() => download('pdf')}><Download className="w-4 h-4 inline mr-1" />PDF</button>
          <button type="button" className={btnGhost} disabled={!sheet || !!busy} onClick={() => download('xlsx')}><Download className="w-4 h-4 inline mr-1" />Excel</button>
        </div>
      </div>
      {error && <Notice type="error">{error}</Notice>}
      {!sheet && !error && <Spinner />}
      {sheet && (
        <>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-[13px]">
            {[['Dung', `${num(t.dungKgMilli / 1000)} kg · ${inr(t.dungPaise)}`], ['Gas', `${num(t.unitsMilli / 1000)} units · ${inr(t.gasPaise)}`], ['Brought forward', <Balance key="o" paise={sheet.openingPaise} />], ['Balance now', <Balance key="c" paise={sheet.closingPaise} />]].map(([k, v]) => (
              <div key={k} className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2"><p className="m-0 text-xs text-slate-500">{k}</p><p className="m-0 font-bold text-slate-900">{v}</p></div>
            ))}
          </div>
          {sheet.rows.length === 0 ? <Empty>No entries in this month.</Empty> : (
            <div className="overflow-x-auto"><table className="w-full text-[13px] whitespace-nowrap">
              <thead><tr className="bg-slate-50 text-left text-xs text-slate-500">{['Date', 'Dung (kg)', 'Dung ₹', 'Meter', 'Gas units', 'Gas ₹', 'Paid to farmer', 'Received'].map((h) => <th key={h} className="px-2.5 py-2">{h}</th>)}</tr></thead>
              <tbody>{sheet.rows.map((r) => (
                <tr key={r.date} className="border-t border-slate-100">
                  <td className="px-2.5 py-2 font-semibold">{day(r.date)}</td><td className="px-2.5">{cell(r.dungKgMilli / 1000, num)}</td><td className="px-2.5">{cell(r.dungPaise, inr)}</td>
                  <td className="px-2.5">{r.readingMilli === null ? '—' : num(r.readingMilli / 1000)}</td><td className="px-2.5">{cell(r.unitsMilli / 1000, num)}</td><td className="px-2.5">{cell(r.gasPaise, inr)}</td>
                  <td className="px-2.5">{cell(r.paidPaise, inr)}</td><td className="px-2.5">{cell(r.receivedPaise, inr)}</td>
                </tr>
              ))}</tbody>
            </table></div>
          )}
          {sheet.entries.length > 0 && (
            <div><p className="m-0 mb-1 text-xs font-bold text-slate-600">Meter readings and payments</p>
              {sheet.entries.map((e) => (
                <div key={e.id} className="flex justify-between items-center gap-3 py-1.5 text-[13px] border-b border-slate-100">
                  <span className="text-slate-600">{day(e.date)} · {e.kind === 'reading' ? `Meter ${num(e.reading)} (${num(e.units)} units)` : e.direction === 'TO_FARMER' ? 'Paid to farmer' : 'Received from farmer'} · {e.by}</span>
                  <span className="flex items-center gap-3"><b>{inr(e.amountPaise)}</b>{canCancel && <button type="button" className="text-rose-600 text-xs font-semibold bg-transparent border-0 cursor-pointer" onClick={() => { setCancel(e); setReason(''); }}>Cancel</button>}</span>
                </div>
              ))}
            </div>
          )}
          {cancel && (
            <div className="rounded-xl border border-rose-200 bg-rose-50/60 p-3 flex flex-col gap-2">
              <Field label={`Why cancel the ${cancel.kind} of ${day(cancel.date)}? *`}><input className={inputCls} value={reason} onChange={(e) => setReason(e.target.value)} maxLength={300} /></Field>
              <div className="flex gap-2"><button type="button" className={`${btnGhost} flex-1`} onClick={() => setCancel(null)}>Back</button><button type="button" className={`${btnDanger} flex-1`} disabled={busy === 'cancel' || !reason.trim()} onClick={doCancel}>Cancel entry</button></div>
            </div>
          )}
        </>
      )}
    </div>
  );
};

export { Badge, btnPrimary };
