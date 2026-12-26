import React, { useCallback, useEffect, useState } from 'react';
import { Pencil } from 'lucide-react';
import { Empty, Notice, Spinner, btnGhost, btnPrimary, inputCls, todayIST } from './ui';
import { day, inr, num } from './FarmerLogUi';

const MODE = { CASH: 'Cash', UPI: 'UPI', BANK_TRANSFER: 'Bank transfer', OTHER: 'Other' };
const signedInr = (paise) => `${(paise || 0) < 0 ? '-' : ''}${inr(paise)}`;
const cellBorder = 'border-r border-slate-100 last:border-r-0';
const headBorder = 'border-r border-slate-200/80 last:border-r-0';

const monthEnd = (month) => {
  const [y, m] = month.split('-').map(Number);
  return `${month}-${String(new Date(Date.UTC(y, m, 0)).getUTCDate()).padStart(2, '0')}`;
};

/** Type or edit this month's meter reading for one farmer, right in the list. */
const EnterReading = ({ row, date, service, onSaved, editing = false, onCancel }) => {
  const [value, setValue] = useState(editing ? String(row.currentReading) : '');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const units = value === '' ? null : Number(value) - row.previousReading;
  const save = async (e) => {
    e.preventDefault(); setError(''); setBusy(true);
    try {
      if (editing) {
        await service.editReading(row.readingId, { reading: value });
      } else {
        await service.addReading(row.id, { date, reading: value });
      }
      await onSaved();
    } catch (err) { setError(err.message); }
    setBusy(false);
  };
  return (
    <form onSubmit={save} className="flex flex-col gap-1">
      <div className="flex gap-1.5 items-center">
        <input className={`${inputCls} !w-24`} inputMode="decimal" value={value} onChange={(e) => { setValue(e.target.value); setError(''); }} placeholder="Meter no." aria-label={`Meter reading of ${row.name}`} autoFocus={editing} data-testid="reading-input" />
        <button type="submit" className={btnPrimary} disabled={busy || value === ''} data-testid="reading-save">{busy ? 'Saving…' : 'Save'}</button>
        {editing && <button type="button" className={btnGhost} disabled={busy} onClick={onCancel} data-testid="reading-cancel">Cancel</button>}
      </div>
      {units !== null && !error && <span className={`text-xs font-semibold ${units < 0 ? 'text-rose-600' : 'text-sky-700'}`}>{units < 0 ? 'Cannot be less than the previous reading' : `${num(units)} units = ${inr(units * row.gasRatePaise)}`}</span>}
      {error && <span className="text-xs font-semibold text-rose-600 whitespace-normal">{error}</span>}
    </form>
  );
};

/** All farmers of one site with their monthly biogas bill register columns. Employees can enter and edit same-day readings (`canEnter`); admins can edit saved readings. */
export default function BiogasReadings({ service, brands, canEnter }) {
  const [month, setMonth] = useState(() => todayIST().slice(0, 7));
  const [picked, setPicked] = useState('');
  const brandId = picked || brands?.[0]?.[0] || '';
  const [bill, setBill] = useState(null);
  const [error, setError] = useState('');
  const [editingId, setEditingId] = useState('');
  const load = useCallback(
    () => service.bill({ month, ...(brandId ? { brandId } : {}) }).then((r) => { setBill(r.bill); setError(''); }).catch((e) => setError(e.message)),
    [service, month, brandId]
  );
  useEffect(() => { setBill(null); setError(''); setEditingId(''); load(); }, [load]);
  // the reading belongs to the month chosen: today for the running month, its last day for an earlier one
  const date = month === todayIST().slice(0, 7) ? todayIST() : monthEnd(month);
  const rows = bill?.rows || [];
  const gasRows = rows.filter((r) => r.currentReading !== null);
  const waiting = gasRows.filter((r) => !r.readingDate).length;
  const anyPaid = rows.some((r) => r.paidPaise);
  const sum = (k) => rows.reduce((t, r) => t + (r[k] || 0), 0);
  const head = [
    'S.No.',
    'Name of Consumer',
    'Biogas Meter No.',
    'Previous Month',
    'Current Month',
    'Total Reading',
    'Rate',
    'Amount',
    'Dung From Farmer',
    'Rate',
    'Amount for Dung Purchase',
    'Total Bill Payable',
    'Previous Due Amount',
    'Net Payable Amount',
    'Payment received',
    ...(anyPaid ? ['Paid to Farmer'] : []),
    'Payment Due',
    'Payment Date',
    'Payment Mode',
    'Consumer Signature',
    'Site Incharge Signature',
  ];

  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-4 flex flex-col gap-3" data-testid="biogas-readings">
      <div className="flex flex-wrap items-end gap-2">
        {brands?.length > 1 && <label className="text-xs font-semibold text-slate-500">Site<select className={`${inputCls} mt-1`} value={brandId} onChange={(e) => setPicked(e.target.value)}>{brands.map(([id, name]) => <option key={id} value={id}>{name}</option>)}</select></label>}
        <label className="text-xs font-semibold text-slate-500">Month<input type="month" className={`${inputCls} mt-1`} value={month} max={todayIST().slice(0, 7)} onChange={(e) => e.target.value && setMonth(e.target.value)} /></label>
        {bill && gasRows.length > 0 && <p className={`m-0 pb-2 text-sm font-semibold ${waiting ? 'text-amber-700' : 'text-emerald-700'}`}>{waiting ? `${waiting} of ${gasRows.length} readings still to be entered` : 'All readings are entered'}</p>}
      </div>
      {error && <Notice type="error">{error}</Notice>}
      {!bill && !error && <Spinner />}
      {bill && rows.length === 0 && <Empty>No farmers yet. Add a farmer first.</Empty>}
      {bill && rows.length > 0 && (
        <>
          <div className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-700">
            <span className="font-bold">{bill.heading}</span> · Monthly Bio-Gas Sell Record · Month: <b className="text-rose-600">{bill.monthName}</b> · FY: <b className="text-rose-600">{bill.fy}</b>
            {bill.address && <span className="block text-slate-500 mt-0.5">{bill.address}</span>}
          </div>
          <div className="overflow-x-auto border border-slate-200 rounded-xl">
            <table className="w-full text-sm whitespace-nowrap border-collapse">
              <thead>
                <tr className="bg-slate-50 text-center text-xs text-slate-600 border-b border-slate-200">
                  {head.map((h, i) => (
                    <th key={`${h}-${i}`} className={`px-3 py-2.5 font-semibold align-middle ${headBorder}`}>{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {rows.map((r, i) => {
                  const hasGas = r.currentReading !== null;
                  return (
                    <tr key={r.id} className="border-t border-slate-100 hover:bg-slate-50/60" data-testid="reading-row">
                      <td className={`px-3 py-2 text-center text-slate-500 ${cellBorder}`}>{i + 1}</td>
                      <td className={`px-3 py-2 font-semibold text-slate-900 ${cellBorder}`}>{r.name}</td>
                      <td className={`px-3 py-2 text-center ${cellBorder}`}>{r.meterNo || '—'}</td>
                      <td className={`px-3 py-2 text-right ${cellBorder}`}>{hasGas ? num(r.previousReading) : '—'}</td>
                      <td className={`px-3 py-2 ${cellBorder}`}>
                        {!hasGas ? (
                          <span className="text-slate-400">—</span>
                        ) : r.readingDate ? (
                          editingId === r.readingId ? (
                            <EnterReading
                              key={`edit-${r.readingId}-${r.currentReading}`}
                              row={r}
                              date={date}
                              service={service}
                              editing
                              onCancel={() => setEditingId('')}
                              onSaved={async () => { setEditingId(''); await load(); }}
                            />
                          ) : (
                            <div className="flex items-start justify-between gap-2">
                              <div>
                                <b>{num(r.currentReading)}</b>
                                <span className="block text-xs text-slate-400">read on {day(r.readingDate)}</span>
                              </div>
                              {r.readingId && r.canEditReading && (
                                <button
                                  type="button"
                                  onClick={() => setEditingId(r.readingId)}
                                  title="Edit reading"
                                  aria-label={`Edit reading of ${r.name}`}
                                  data-testid="reading-edit"
                                  className="inline-flex items-center gap-1 px-2 py-1 text-xs font-semibold text-emerald-700 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 rounded-lg cursor-pointer"
                                >
                                  <Pencil className="w-3 h-3" />Edit
                                </button>
                              )}
                            </div>
                          )
                        ) : canEnter ? (
                          <EnterReading key={`${r.id}-${month}`} row={r} date={date} service={service} onSaved={load} />
                        ) : (
                          <span className="text-xs font-semibold text-amber-700">Not entered</span>
                        )}
                      </td>
                      <td className={`px-3 py-2 text-right font-bold ${cellBorder}`}>{hasGas && r.readingDate ? num(r.units) : '—'}</td>
                      <td className={`px-3 py-2 text-right ${cellBorder}`}>{hasGas ? inr(r.gasRatePaise) : '—'}</td>
                      <td className={`px-3 py-2 text-right font-bold ${cellBorder}`}>{r.readingDate || r.gasPaise ? inr(r.gasPaise) : '—'}</td>
                      <td className={`px-3 py-2 text-right ${cellBorder}`}>{num(r.dungKg)}</td>
                      <td className={`px-3 py-2 text-right ${cellBorder}`}>{inr(r.dungRatePaise)}</td>
                      <td className={`px-3 py-2 text-right font-semibold ${cellBorder}`}>{inr(r.dungPaise)}</td>
                      <td className={`px-3 py-2 text-right font-bold ${r.billPaise < 0 ? 'text-emerald-700' : 'text-slate-900'} ${cellBorder}`}>{signedInr(r.billPaise)}</td>
                      <td className={`px-3 py-2 text-right ${cellBorder}`}>{signedInr(r.previousDuePaise)}</td>
                      <td className={`px-3 py-2 text-right font-semibold ${cellBorder}`}>{signedInr(r.netPaise)}</td>
                      <td className={`px-3 py-2 text-right ${cellBorder}`}>{inr(r.receivedPaise)}</td>
                      {anyPaid && <td className={`px-3 py-2 text-right ${cellBorder}`}>{inr(r.paidPaise)}</td>}
                      <td className={`px-3 py-2 text-right font-bold ${r.duePaise < 0 ? 'text-emerald-700' : r.duePaise > 0 ? 'text-amber-700' : 'text-slate-900'} ${cellBorder}`}>{signedInr(r.duePaise)}</td>
                      <td className={`px-3 py-2 text-center ${cellBorder}`}>{r.paymentDate ? day(r.paymentDate) : '—'}</td>
                      <td className={`px-3 py-2 text-center ${cellBorder}`}>{MODE[r.paymentMode] || '—'}</td>
                      <td className={`px-3 py-2 min-w-[110px] ${cellBorder}`} />
                      <td className="px-3 py-2 min-w-[110px]" />
                    </tr>
                  );
                })}
              </tbody>
              <tfoot>
                <tr className="bg-slate-50 border-t-2 border-slate-200 font-bold text-slate-900">
                  <td className={`px-3 py-2 ${cellBorder}`} />
                  <td className={`px-3 py-2 ${cellBorder}`}>Total</td>
                  <td className={`px-3 py-2 ${cellBorder}`} />
                  <td className={`px-3 py-2 ${cellBorder}`} />
                  <td className={`px-3 py-2 ${cellBorder}`} />
                  <td className={`px-3 py-2 text-right ${cellBorder}`}>{num(sum('units'))}</td>
                  <td className={`px-3 py-2 ${cellBorder}`} />
                  <td className={`px-3 py-2 text-right ${cellBorder}`}>{inr(sum('gasPaise'))}</td>
                  <td className={`px-3 py-2 text-right ${cellBorder}`}>{num(sum('dungKg'))}</td>
                  <td className={`px-3 py-2 ${cellBorder}`} />
                  <td className={`px-3 py-2 text-right ${cellBorder}`}>{inr(sum('dungPaise'))}</td>
                  <td className={`px-3 py-2 text-right ${cellBorder}`}>{signedInr(sum('billPaise'))}</td>
                  <td className={`px-3 py-2 text-right ${cellBorder}`}>{signedInr(sum('previousDuePaise'))}</td>
                  <td className={`px-3 py-2 text-right ${cellBorder}`}>{signedInr(sum('netPaise'))}</td>
                  <td className={`px-3 py-2 text-right ${cellBorder}`}>{inr(sum('receivedPaise'))}</td>
                  {anyPaid && <td className={`px-3 py-2 text-right ${cellBorder}`}>{inr(sum('paidPaise'))}</td>}
                  <td className={`px-3 py-2 text-right ${cellBorder}`}>{signedInr(sum('duePaise'))}</td>
                  <td className={`px-3 py-2 ${cellBorder}`} />
                  <td className={`px-3 py-2 ${cellBorder}`} />
                  <td className={`px-3 py-2 ${cellBorder}`} />
                  <td className="px-3 py-2" />
                </tr>
              </tfoot>
            </table>
          </div>
        </>
      )}
    </div>
  );
}
