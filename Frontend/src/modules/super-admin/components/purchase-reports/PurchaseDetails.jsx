import React, { useEffect, useState } from 'react';
import { FileSpreadsheet, FileText, Loader2, X } from 'lucide-react';
import { superAdminService } from '../../../../services/superAdminService';
import { Notice, Spinner } from '../../../employee/components/ui';
import { dmy, inr, num } from './shared';

const describe = (l) => [l.sku && `SKU: ${l.sku}`, l.category].filter(Boolean).join('  ·  ');

/** The purchase as an invoice sheet; the PDF and Excel downloads use the same layout. */
function InvoiceSheet({ p, company, brandName }) {
  const meta = [['Purchase ID', p.purchaseId], ['Invoice No.', p.invoiceNumber], ['Purchase Date', dmy(p.date)], ['Payment Method', p.paymentMethod], ['Reference', p.transactionReference], ['Payment Status', p.paymentStatus]];
  const summary = [
    ...(p.cgst == null ? [['Tax / GST', inr(p.tax)]] : [['CGST', inr(p.cgst)], ['SGST', inr(p.sgst)], ['IGST', inr(p.igst)]]),
    ...(p.otherCharges ? [['Other Charges', inr(p.otherCharges)]] : []),
    ...(p.discount ? [['Discount', `− ${inr(p.discount)}`]] : []),
    ['Total', inr(p.grandTotal)],
    ['Paid', inr(p.paid)],
    ['Balance Due', inr(p.balance)],
  ];
  const cell = 'border border-slate-800 px-3 py-3 align-top';

  return (
    <article className="mx-auto w-full min-w-[640px] max-w-[760px] bg-white p-6 text-slate-900 shadow-lg sm:p-9" data-testid="pr-invoice">
      <header className="flex items-end justify-between gap-4 border border-slate-800 px-4 py-4">
        <div className="min-w-0">
          <p className="m-0 text-lg font-extrabold">{company}</p>
          <p className="m-0 mt-0.5 text-[12.5px] text-slate-500">{brandName}</p>
        </div>
        <h2 className="m-0 text-right text-2xl font-light tracking-wide text-[#14399A] sm:text-3xl">PURCHASE INVOICE</h2>
      </header>

      <div className="grid grid-cols-2 border-x border-slate-800">
        <dl className="m-0 space-y-1.5 border-r border-slate-800 px-4 py-3 text-[12.5px]">
          {meta.map(([label, value]) => (
            <div key={label} className="grid grid-cols-[112px_1fr] gap-2"><dt className="text-slate-500">{label}</dt><dd className="m-0 break-all font-bold">{value || '—'}</dd></div>
          ))}
        </dl>
        <div />
      </div>

      <div className="grid grid-cols-2 border border-slate-800">
        <p className="m-0 border-r border-slate-800 bg-slate-100 px-4 py-2 text-[13px]">Vendor</p>
        <p className="m-0 bg-slate-100 px-4 py-2 text-[13px]">Purchased By</p>
        <div className="border-r border-t border-slate-800 px-4 py-3">
          <p className="m-0 text-[14px] font-bold">{p.vendorName || '—'}</p>
          {p.vendorPhone && <p className="m-0 mt-1 text-[12.5px] text-slate-500">Phone: {p.vendorPhone}</p>}
          <p className="m-0 mt-1 text-[12.5px] text-slate-500">GSTIN: <strong className="text-slate-800">{p.vendorGstin || 'Not added'}</strong></p>
        </div>
        <div className="border-t border-slate-800 px-4 py-3">
          <p className="m-0 text-[14px] font-bold">{p.purchaserName}</p>
          <p className="m-0 mt-1 text-[12.5px] text-slate-500">{p.purchaserRole}</p>
          <p className="m-0 mt-1 text-[12.5px] text-slate-500">GSTIN: <strong className="text-slate-800">{p.purchaserGstin || 'Not added'}</strong></p>
        </div>
      </div>

      <table className="w-full border-collapse text-[12.5px] tabular-nums">
        <thead>
          <tr className="bg-[#14399A] text-white">
            {[['#', 'w-10 text-left'], ['Item & Description', 'text-left'], ['HSN', 'w-20 text-left'], ['Qty', 'w-16 text-right'], ['Rate', 'w-24 text-right'], ['GST %', 'w-16 text-right'], ['GST Amt', 'w-24 text-right'], ['Amount', 'w-28 text-right']].map(([label, style]) => (
              <th key={label} className={`border border-slate-800 px-3 py-2.5 font-medium ${style}`}>{label}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {p.lines.map((l, i) => (
            <tr key={`${l.sku}-${i}`}>
              <td className={cell}>{i + 1}</td>
              <td className={cell}>{l.productName}{describe(l) && <span className="mt-0.5 block text-[11.5px] text-slate-500">{describe(l)}</span>}</td>
              <td className={cell} data-testid="pr-hsn">{l.hsnCode || '—'}</td>
              <td className={`${cell} text-right`}>{num(l.quantity)}{l.unit && <span className="mt-0.5 block text-[11.5px] text-slate-500">{l.unit}</span>}</td>
              <td className={`${cell} text-right`}>{inr(l.price)}</td>
              <td className={`${cell} text-right`} data-testid="pr-gst">{l.gstPercent == null ? '—' : `${l.gstPercent}%`}</td>
              <td className={`${cell} text-right`} data-testid="pr-gstamt">{l.gstPercent == null ? '—' : inr(l.gst)}</td>
              <td className={`${cell} text-right`}>{inr(l.amount)}</td>
            </tr>
          ))}
          <tr>
            <td className="border border-slate-800 px-3 py-2" colSpan={7}>
              <span className="flex items-center justify-between gap-3"><span className="text-[11.5px] text-slate-500">Products: {num(p.totalItems)} · Total quantity: {num(p.totalQuantity)}</span><strong>Sub Total</strong></span>
            </td>
            <td className="border border-slate-800 px-3 py-2 text-right">{inr(p.subtotal)}</td>
          </tr>
        </tbody>
      </table>

      <div className="grid grid-cols-[1fr_300px] items-start border-x border-b border-slate-800">
        <div className="space-y-3 px-4 py-3 text-[12.5px]">
          <div>
            <p className="m-0 text-[11.5px] text-slate-500">Amount in words</p>
            <p className="m-0 mt-0.5 font-bold">{p.amountInWords}</p>
          </div>
          {p.notes && <div><p className="m-0 text-[11.5px] text-slate-500">Notes</p><p className="m-0 mt-0.5">{p.notes}</p></div>}
        </div>
        <dl className="m-0 space-y-1.5 border-b border-l border-slate-800 bg-[#B7CEF7] px-4 py-3 text-[13.5px] font-bold tabular-nums">
          {summary.map(([label, value]) => <div key={label} className="flex justify-between gap-3"><dt>{label}</dt><dd className="m-0">{value}</dd></div>)}
        </dl>
      </div>

      <div className="flex justify-end border-x border-b border-slate-800 px-4 pb-3 pt-10">
        <p className="m-0 w-48 border-t border-slate-400 pt-1 text-center text-[11.5px] text-slate-500">Authorised Signature</p>
      </div>
    </article>
  );
}

/** Everything bought in one transaction, with its own PDF and Excel download. */
export default function PurchaseDetails({ category, id, brandId, onClose }) {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState('');
  const [downloadError, setDownloadError] = useState('');
  const p = data?.purchase;

  useEffect(() => {
    let live = true;
    superAdminService.getPurchaseRecord(category, id, { brandId })
      .then((r) => { if (live) setData(r); })
      .catch((e) => { if (live) setError(e.response?.data?.message || 'Could not load the purchase.'); });
    return () => { live = false; };
  }, [category, id, brandId]);

  useEffect(() => {
    const esc = (e) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', esc);
    return () => window.removeEventListener('keydown', esc);
  }, [onClose]);

  const download = async (format) => {
    setBusy(format); setDownloadError('');
    try {
      const blob = await superAdminService.exportPurchaseRecord(category, id, { format, brandId });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url; a.download = `${p.purchaseId}.${format}`;
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch {
      setDownloadError('Could not create the download. Please try again.');
    } finally { setBusy(''); }
  };

  const button = (format, label, Icon, style) => (
    <button type="button" disabled={!p || Boolean(busy)} onClick={() => download(format)} data-testid={`pr-voucher-${format}`} className={`inline-flex cursor-pointer items-center gap-2 rounded-lg border px-3.5 py-2 text-[13px] font-bold disabled:cursor-not-allowed disabled:opacity-60 ${style}`}>
      {busy === format ? <Loader2 size={15} className="animate-spin" /> : <Icon size={15} />} {label}
    </button>
  );

  return (
    <div className="fixed inset-0 z-[70] flex items-end justify-center bg-slate-900/60 sm:items-center sm:p-4" role="dialog" aria-modal="true" aria-label="Purchase invoice" onClick={onClose}>
      <div className="flex max-h-[96vh] w-full max-w-4xl flex-col overflow-hidden rounded-t-2xl bg-slate-200 shadow-2xl sm:rounded-2xl" onClick={(e) => e.stopPropagation()} data-testid="pr-details">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-white px-4 py-3">
          <h2 className="m-0 text-[15px] font-extrabold text-slate-900">Purchase invoice</h2>
          <div className="flex items-center gap-2">
            {button('xlsx', 'Download Excel', FileSpreadsheet, 'border-slate-300 bg-white text-slate-700 hover:bg-slate-100')}
            {button('pdf', 'Download PDF', FileText, 'border-[#14399A] bg-[#14399A] text-white hover:bg-[#0f2c78]')}
            <button type="button" onClick={onClose} aria-label="Close" className="cursor-pointer rounded-lg border-0 bg-transparent p-1.5 text-slate-500 hover:bg-slate-100"><X size={19} /></button>
          </div>
        </div>
        {downloadError && <p role="alert" className="m-0 bg-rose-50 px-4 py-2 text-[12.5px] font-semibold text-rose-700">{downloadError}</p>}
        <div className="overflow-auto p-3 sm:p-5">
          {error && <Notice type="error">{error}</Notice>}
          {!p && !error && <Spinner />}
          {p && <InvoiceSheet p={p} company={data.company} brandName={p.brandName || data.brandName} />}
        </div>
      </div>
    </div>
  );
}
