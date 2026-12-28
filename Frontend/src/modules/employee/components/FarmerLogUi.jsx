import React, { useCallback, useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { Camera, Download, FileText, X } from 'lucide-react';
import { Badge, Empty, Field, Notice, Spinner, btnDanger, btnGhost, btnPrimary, inputCls, todayIST } from './ui';

export const inr = (paise) => `₹${(Math.abs(paise || 0) / 100).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
export const num = (n) => Number(n || 0).toLocaleString('en-IN', { maximumFractionDigits: 3 });
export const day = (d) => (d ? d.split('-').reverse().join('-') : '—');
export const TYPE_LABEL = { DUNG: 'Gives dung', GAS: 'Takes gas', BOTH: 'Dung + gas' };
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

const useBlobUrl = (blob) => {
  const [url, setUrl] = useState('');
  useEffect(() => {
    if (!blob) { setUrl(''); return undefined; }
    const u = URL.createObjectURL(blob);
    setUrl(u);
    return () => URL.revokeObjectURL(u);
  }, [blob]);
  return url;
};

/** Opens a payment's invoice on screen, with a download button; says so when it cannot. */
export const InvoiceButton = ({ load, name, label = 'Invoice', className }) => {
  const [busy, setBusy] = useState(false);
  const [shown, setShown] = useState(null);
  const get = async () => {
    setBusy(true);
    try { setShown(await load()); } catch (e) { window.alert(e.message); }
    setBusy(false);
  };
  return (
    <>
      <button type="button" className={className || btnGhost} disabled={busy} onClick={get} data-testid="invoice"><FileText className="w-4 h-4 inline mr-1" />{busy ? 'Opening…' : label}</button>
      {shown && createPortal(<ProofViewer blob={shown} name={`invoice-${name}.pdf`} onClose={() => setShown(null)} />, document.body)}
    </>
  );
};

/** A photo or PDF shown large, with a download button. */
export const ProofViewer = ({ blob, name, onClose }) => {
  const url = useBlobUrl(blob);
  return (
    <Modal wide title={name || 'Proof'} onClose={onClose} testId="proof-viewer">
      <div className="flex flex-col gap-3">
        {url && (blob.type === 'application/pdf'
          ? <iframe title={name || 'Proof'} src={url} className="w-full h-[65dvh] border border-slate-200 rounded-xl" />
          : <img src={url} alt={name || 'Proof'} className="max-w-full max-h-[65dvh] object-contain mx-auto rounded-xl" />)}
        <button type="button" className={`${btnGhost} self-end`} onClick={() => saveBlob(blob, name || 'proof')}><Download className="w-4 h-4 inline mr-1" />Download</button>
      </div>
    </Modal>
  );
};

/** The file just chosen on a form, so it can be checked before sending. Click to see it large. */
export const ChosenFile = ({ file, onRemove }) => {
  const [open, setOpen] = useState(false);
  const url = useBlobUrl(file);
  if (!file || !url) return null;
  return (
    <div className="flex items-center gap-2">
      <button type="button" onClick={() => setOpen(true)} data-testid="proof-preview" className="flex items-center gap-3 p-2 rounded-xl border border-slate-200 bg-slate-50 text-left cursor-pointer w-full">
        {file.type.startsWith('image/')
          ? <img src={url} alt="Chosen proof" className="w-20 h-20 object-cover rounded-lg shrink-0" />
          : <span className="w-20 h-20 rounded-lg bg-white border border-slate-200 flex items-center justify-center text-xs font-bold text-slate-500 shrink-0">PDF</span>}
        <span className="min-w-0"><span className="block text-[13px] font-semibold text-slate-800 truncate">{file.name}</span><span className="block text-xs font-semibold text-emerald-700">Click to view</span></span>
      </button>
      {onRemove && <button type="button" onClick={onRemove} aria-label={`Remove ${file.name}`} className="p-2 rounded-lg border-0 bg-transparent text-rose-500 hover:bg-rose-50 cursor-pointer shrink-0"><X className="w-4 h-4" /></button>}
      {open && <ProofViewer blob={file} name={file.name} onClose={() => setOpen(false)} />}
    </div>
  );
};

/** One farmer's month: the day-wise sheet, PDF / Excel download, and the entries behind it. */
export const FarmerSheet = ({ service, farmerId, canCancel, onChanged }) => {
  const [month, setMonth] = useState(() => todayIST().slice(0, 7));
  const [sheet, setSheet] = useState(null);
  const [error, setError] = useState('');
  const [cancel, setCancel] = useState(null);
  const [reason, setReason] = useState('');
  const [viewing, setViewing] = useState(null);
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
                  <span className="text-slate-600">{day(e.date)} · {e.kind === 'reading' ? `Meter ${num(e.reading)} (${num(e.units)} units)` : e.kind === 'dung' ? `Paid for dung ${e.code}` : e.direction === 'TO_FARMER' ? 'Paid to farmer' : 'Received from farmer'} · {e.by}</span>
                  <span className="flex items-center gap-3"><b>{inr(e.amountPaise)}</b>{e.kind === 'reading' && e.proof && <button type="button" className="inline-flex items-center gap-1 text-sky-700 text-xs font-semibold bg-transparent border-0 cursor-pointer whitespace-nowrap" data-testid="sheet-reading-photo" onClick={async () => { try { setViewing({ blob: await service.readingProof(e.id), name: e.proof.name || `meter-${sheet.farmer.name}-${e.date}` }); } catch (err) { setError(err.message); } }}><Camera className="w-3.5 h-3.5" />Photo</button>}{e.kind !== 'reading' && <InvoiceButton load={() => service.farmerInvoice(farmerId, e.id)} name={`${sheet.farmer.name}-${e.date}`} className="text-emerald-700 text-xs font-semibold bg-transparent border-0 cursor-pointer whitespace-nowrap" />}{canCancel && e.kind !== 'dung' && <button type="button" className="text-rose-600 text-xs font-semibold bg-transparent border-0 cursor-pointer" onClick={() => { setCancel(e); setReason(''); }}>Cancel</button>}</span>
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
      {viewing && createPortal(<ProofViewer {...viewing} onClose={() => setViewing(null)} />, document.body)}
    </div>
  );
};

export { Badge, btnPrimary };
