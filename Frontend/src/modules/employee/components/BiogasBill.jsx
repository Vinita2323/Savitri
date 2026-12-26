import React, { useState } from 'react';
import { Download, FileSpreadsheet, Settings2 } from 'lucide-react';
import { Field, Notice, btnGhost, btnPrimary, inputCls, todayIST } from './ui';
import { Modal, day, saveBlob } from './FarmerLogUi';

const MODE = { CASH: 'Cash', UPI: 'UPI', BANK_TRANSFER: 'Bank transfer', OTHER: 'Other' };
const rs = (p) => Math.round(p) / 100;
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

/** The same register as the Excel file, laid out for the PDF. The browser draws it, so Hindi headings print correctly. */
const billHtml = (b) => {
  const anyPaid = b.rows.some((r) => r.paidPaise);
  const head = ['S.No.', 'Name of Consumer', 'Biogas Meter No.', 'Previous Month', 'Current Month', 'Total Reading', 'Rate', 'Amount', 'Dung From Farmer', 'Rate', 'Amount for Dung Purchase', 'Total Bill Payable', 'Previous Due Amount', 'Net Payable Amount', 'Payment received', ...(anyPaid ? ['Paid to Farmer'] : []), 'Payment Due', 'Payment Date', 'Payment Mode', 'Consumer Signature', 'Site Incharge Signature'];
  const td = 'border:1px solid #000;padding:4px 3px;text-align:center;word-break:break-word';
  const tr = (cells, tag = 'td', extra = '') => `<tr style="page-break-inside:avoid;${extra}">${cells.map((c) => `<${tag} style="${td}">${c === null || c === undefined ? '' : esc(c)}</${tag}>`).join('')}</tr>`;
  const sum = (k) => b.rows.reduce((t, r) => t + (r[k] || 0), 0);
  const red = 'color:#e00';
  return `<div style="font-family:'Nirmala UI','Noto Sans Devanagari',Arial,sans-serif;color:#000;width:1060px">
    <div style="background:#ff0;text-align:center;font:bold 20px 'Times New Roman',serif;padding:6px">MONTHLY REPORT : BIOGAS BILL</div>
    <div style="border:1px solid #000;text-align:center;font-weight:bold;font-size:14px;padding:4px;margin-top:8px">${esc(b.heading)} | Monthly Bio-Gas Sell Record - Month : <span style="${red}">${esc(b.monthName)}</span> FY: <span style="${red}">${esc(b.fy)}</span></div>
    <div style="border:1px solid #000;border-top:0;text-align:center;font-weight:bold;font-size:14px;padding:4px">${esc(b.address)}</div>
    <table style="border-collapse:collapse;width:100%;table-layout:fixed;font-size:9px"><colgroup>${head.map((h) => `<col style="width:${h === 'Name of Consumer' ? 9 : h === 'S.No.' ? 3.2 : h === 'Rate' ? 3 : 5}%">`).join('')}</colgroup>
    <thead>${tr(head, 'th')}</thead><tbody>
    ${b.rows.map((r, i) => tr([i + 1, r.name, r.meterNo, r.previousReading, r.currentReading, r.units, rs(r.gasRatePaise), rs(r.gasPaise), r.dungKg, rs(r.dungRatePaise), rs(r.dungPaise), rs(r.billPaise), rs(r.previousDuePaise), rs(r.netPaise), rs(r.receivedPaise), ...(anyPaid ? [rs(r.paidPaise)] : []), rs(r.duePaise), r.paymentDate ? day(r.paymentDate) : '', MODE[r.paymentMode] || '', '', ''])).join('')}
    ${tr(['', 'Total', '', '', '', sum('units'), '', rs(sum('gasPaise')), sum('dungKg'), '', rs(sum('dungPaise')), rs(sum('billPaise')), rs(sum('previousDuePaise')), rs(sum('netPaise')), rs(sum('receivedPaise')), ...(anyPaid ? [rs(sum('paidPaise'))] : []), rs(sum('duePaise')), '', '', '', ''], 'td', 'font-weight:bold')}
    </tbody></table></div>`;
};

/** Monthly biogas bill of one site: every farmer on one sheet. `brands` = [[brandId, name]] for admins with several. */
export default function BiogasBill({ service, brands, canEdit }) {
  const [month, setMonth] = useState(() => todayIST().slice(0, 7));
  const [picked, setPicked] = useState('');
  const brandId = picked || brands?.[0]?.[0] || '';
  const params = { month, ...(brandId ? { brandId } : {}) };
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const [form, setForm] = useState(null);

  const run = async (what, fn) => { setBusy(what); setError(''); try { await fn(); } catch (e) { setError(e.message); } setBusy(''); };
  const excel = () => run('xlsx', async () => saveBlob(await service.billExcel(params), `biogas-bill-${month}.xlsx`));
  const pdf = () => run('pdf', async () => {
    const { bill } = await service.bill(params);
    if (!bill.rows.length) throw new Error('There are no farmers for this site yet.');
    const html2pdf = (await import('html2pdf.js')).default;
    // the app's base styles make every <img> a block, which pushes html2canvas text down onto the borders: undo it while drawing
    const fix = document.head.appendChild(Object.assign(document.createElement('style'), { textContent: 'img { display: inline-block; }' }));
    try {
      await html2pdf().set({ margin: 8, filename: `biogas-bill-${month}.pdf`, html2canvas: { scale: 2 }, jsPDF: { unit: 'mm', format: 'a4', orientation: 'landscape' }, pagebreak: { mode: ['css', 'legacy'] } }).from(billHtml(bill)).save();
    } finally { fix.remove(); }
  });
  const editHeadings = () => run('head', async () => {
    const { bill } = await service.bill(params);
    setForm({
      heading: bill.heading,
      address: bill.address,
      gasRate: String((bill.gasRatePaise ?? 2500) / 100),
      dungRate: String((bill.dungRatePaise ?? 50) / 100),
      applyToExisting: false,
    });
  });
  const save = (e) => { e.preventDefault(); run('save', async () => { await service.saveBillHeader({ ...form, brandId }); setForm(null); }); };
  const set = (k) => (e) => setForm((p) => ({ ...p, [k]: e.target.value }));

  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-4 flex flex-col gap-3" data-testid="biogas-bill">
      <p className="m-0 font-bold text-slate-900">Monthly report: biogas bill <span className="font-normal text-xs text-slate-500">· all farmers on one sheet</span></p>
      <div className="flex flex-wrap items-end gap-2">
        {brands?.length > 1 && <label className="text-xs font-semibold text-slate-500">Site<select className={`${inputCls} mt-1`} value={brandId} onChange={(e) => setPicked(e.target.value)}>{brands.map(([id, name]) => <option key={id} value={id}>{name}</option>)}</select></label>}
        <label className="text-xs font-semibold text-slate-500">Month<input type="month" className={`${inputCls} mt-1`} value={month} max={todayIST().slice(0, 7)} onChange={(e) => e.target.value && setMonth(e.target.value)} /></label>
        <button type="button" className={btnPrimary} disabled={!!busy} onClick={excel} data-testid="bill-excel"><FileSpreadsheet className="w-4 h-4 inline mr-1" />Excel</button>
        <button type="button" className={btnGhost} disabled={!!busy} onClick={pdf} data-testid="bill-pdf"><Download className="w-4 h-4 inline mr-1" />{busy === 'pdf' ? 'Preparing…' : 'PDF'}</button>
        {canEdit && <button type="button" className={btnGhost} disabled={!!busy} onClick={editHeadings} data-testid="bill-headings"><Settings2 className="w-4 h-4 inline mr-1" />Headings &amp; rates</button>}
      </div>
      {error && <Notice type="error">{error}</Notice>}
      {form && (
        <Modal title="Report headings & standard rates" onClose={() => setForm(null)}>
          <form onSubmit={save} className="flex flex-col gap-3">
            <Field label="Scheme / unit name (second line)"><input className={inputCls} value={form.heading} onChange={set('heading')} maxLength={200} placeholder="लोहिया स्वच्छ बिहार अभियान | गोबर-धन इकाई" data-testid="bill-heading" /></Field>
            <Field label="Address (third line)"><input className={inputCls} value={form.address} onChange={set('address')} maxLength={200} placeholder="Village - … , Panchayat - … , Block - … , District - …" data-testid="bill-address" /></Field>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Standard biogas rate (₹ / unit)"><input className={inputCls} inputMode="decimal" value={form.gasRate} onChange={set('gasRate')} data-testid="bill-gas-rate" /></Field>
              <Field label="Standard dung rate (₹ / kg)"><input className={inputCls} inputMode="decimal" value={form.dungRate} onChange={set('dungRate')} data-testid="bill-dung-rate" /></Field>
            </div>
            <label className="flex items-start gap-2 text-xs text-slate-600 cursor-pointer">
              <input type="checkbox" className="mt-0.5" checked={form.applyToExisting} onChange={(e) => setForm((p) => ({ ...p, applyToExisting: e.target.checked }))} />
              <span>Also update existing active gas / dung+gas farmers to this biogas rate (applies to future readings only).</span>
            </label>
            <button type="submit" className={btnPrimary} disabled={busy === 'save'} data-testid="bill-save">Save settings</button>
          </form>
        </Modal>
      )}
    </div>
  );
}
