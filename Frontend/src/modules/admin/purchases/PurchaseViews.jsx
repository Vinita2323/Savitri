import React, { useCallback, useEffect, useState } from 'react';
import { Download, Eye, Lock, Trash2 } from 'lucide-react';
import adminPurchaseService from '../../../services/adminPurchaseService';
import purchaseManageService from '../../../services/purchaseManageService';
import { rateText } from '../../../utils/gst';
import { SplitLines } from '../../../components/GstSplitFields';
import BillLinks from '../../../components/BillLinks';
import PurchaseHeadSelector from '../../../components/PurchaseHeadSelector';
import PurchaseManageBar from './PurchaseManageBar';
import { downloadPurchasePdf } from './purchasePdf';
import { downloadTablePdf, pdfMoney } from '../../super-admin/utils/tablePdf';
import { Card, Empty, Notice, Spinner, btnGhost, btnPrimary, btnDanger, inputCls } from '../../employee/components/ui';
import { Drawer, Labeled, Modal, Pager, Stat, PayChip, StatusChip, fmtMoney, fmtDate, fmtDateTime, useDebounced, METHODS, today } from './purchaseUi';

const monthStart = () => `${today().slice(0, 7)}-01`;

/** shows a stored file from a temporary in-memory URL (no token in any link) */
const FileModal = ({ title, loader, mime, onClose }) => {
  const [url, setUrl] = useState('');
  const [error, setError] = useState('');
  useEffect(() => {
    let made = '';
    loader().then((b) => { made = URL.createObjectURL(b); setUrl(made); }).catch((e) => setError(e.message));
    return () => { if (made) URL.revokeObjectURL(made); };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <Modal title={title} onClose={onClose} wide testId="file-modal">
      {error && <p className="m-0 text-sm text-rose-700" data-testid="file-error">{error}</p>}
      {!url && !error && <p className="m-0 text-sm text-slate-500">Opening…</p>}
      {url && (mime === 'application/pdf' ? <iframe title={title} data-testid="file-pdf" src={url} className="w-full h-[70vh] rounded-xl border border-slate-200" /> : <img data-testid="file-image" src={url} alt={title} className="max-w-full max-h-[70vh] mx-auto rounded-xl" />)}
    </Modal>
  );
};

const Table = ({ children, testId }) => <div className="overflow-x-auto -mx-5 -my-5"><table className="w-full text-sm" data-testid={testId}>{children}</table></div>;
const TH = ({ children, right }) => <th className={`px-3 py-3 font-semibold ${right ? 'text-right' : ''}`}>{children}</th>;
const headCls = 'bg-slate-50 text-left text-xs uppercase tracking-wide text-slate-500';

// ───────────────────────── dashboard ─────────────────────────

export function Dashboard({ go }) {
  const [f, setF] = useState({ from: monthStart(), to: today(), period: 'day' });
  const [d, setD] = useState(null);
  const [error, setError] = useState('');
  useEffect(() => { setError(''); adminPurchaseService.dashboard(f).then(setD).catch((e) => setError(e.message)); }, [f]);
  const series = (rows, tid) => (rows.length === 0 ? <Empty>No purchases in this range.</Empty> : (
    <Table testId={tid}><thead><tr className={headCls}><TH>Period</TH><TH right>Purchases</TH><TH right>Units</TH><TH right>Amount</TH></tr></thead>
      <tbody className="divide-y divide-slate-100">{rows.map((r) => <tr key={r._id}><td className="px-3 py-2">{r.label}</td><td className="px-3 py-2 text-right">{r.purchases}</td><td className="px-3 py-2 text-right">{r.quantity}</td><td className="px-3 py-2 text-right font-semibold">{fmtMoney(r.amount)}</td></tr>)}</tbody></Table>
  ));
  return (
    <div className="space-y-5" data-testid="pd">
      <Card>
        <div className="flex flex-wrap items-end gap-3">
          <label className="text-xs font-semibold text-slate-500">From<input data-testid="pd-from" type="date" className={`${inputCls} mt-1`} value={f.from} onChange={(e) => e.target.value && setF({ ...f, from: e.target.value })} /></label>
          <label className="text-xs font-semibold text-slate-500">To<input data-testid="pd-to" type="date" className={`${inputCls} mt-1`} value={f.to} onChange={(e) => e.target.value && setF({ ...f, to: e.target.value })} /></label>
          <label className="text-xs font-semibold text-slate-500">Summary by<select data-testid="pd-period" className={`${inputCls} mt-1`} value={f.period} onChange={(e) => setF({ ...f, period: e.target.value })}><option value="day">Day</option><option value="week">Week</option><option value="month">Month</option></select></label>
        </div>
      </Card>
      {error && <Notice type="error">{error}</Notice>}
      {!d && !error && <Spinner />}
      {d && (
        <>
          <div>
            <p className="m-0 mb-2 text-xs font-extrabold uppercase tracking-wide text-slate-500">My store purchases</p>
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3" data-testid="pd-mine">
              <Stat label="Total admin purchases" value={d.myStore.purchases} testId="pd-m-count" />
              <Stat label="Total purchase amount" value={fmtMoney(d.myStore.amountPaise)} tone="green" testId="pd-m-amount" />
              <Stat label="Total purchased quantity" value={d.myStore.quantity} testId="pd-m-qty" />
              <Stat label="Still to pay suppliers" value={fmtMoney(d.myStore.outstandingPaise)} tone="amber" testId="pd-m-out" />
            </div>
          </div>
          <div>
            <p className="m-0 mb-2 text-xs font-extrabold uppercase tracking-wide text-slate-500 flex items-center gap-1.5">Associated sellers <span className="inline-flex items-center gap-1 normal-case font-semibold text-slate-400"><Lock size={11} /> read only, reported separately</span></p>
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3" data-testid="pd-sellers">
              <Stat label="Total associated sellers" value={d.sellers.associatedSellers} testId="pd-s-sellers" />
              <Stat label="Total seller purchases" value={d.sellers.purchases} testId="pd-s-count" />
              <Stat label="Total seller purchase amount" value={fmtMoney(d.sellers.amountPaise)} tone="blue" testId="pd-s-amount" />
              <Stat label="Units bought by sellers" value={d.sellers.quantity} testId="pd-s-qty" />
            </div>
          </div>
          <div className="grid lg:grid-cols-2 gap-4">
            <Card title="My store: summary by period">{series(d.myStoreSeries, 'pd-my-series')}</Card>
            <Card title="Associated sellers: summary by period">{series(d.sellerSeries, 'pd-seller-series')}</Card>
          </div>
          <div className="grid lg:grid-cols-2 gap-4">
            <Card title="Recent purchases (my store)" action={<button type="button" className={btnGhost} onClick={() => go('history')}>View all</button>}>
              {d.recentMine.length === 0 ? <Empty>No purchases yet.</Empty> : <ul className="m-0 p-0 list-none divide-y divide-slate-100 text-sm" data-testid="pd-recent-mine">{d.recentMine.map((p) => <li key={p.id} className="py-2 flex justify-between gap-3"><span><b>{p.purchaseId}</b> · {p.supplierName}<br /><span className="text-xs text-slate-500">{p.productsText}</span></span><span className="text-right whitespace-nowrap font-semibold">{fmtMoney(p.finalPaise)}</span></li>)}</ul>}
            </Card>
            <Card title="Recent seller purchases" action={<button type="button" className={btnGhost} onClick={() => go('sellers')}>View all</button>}>
              {d.recentSellerPurchases.length === 0 ? <Empty>No seller purchases yet.</Empty> : <ul className="m-0 p-0 list-none divide-y divide-slate-100 text-sm" data-testid="pd-recent-sellers">{d.recentSellerPurchases.map((p) => <li key={p.id} className="py-2 flex justify-between gap-3"><span><b>{p.purchaseId}</b> · {p.sellerName}<br /><span className="text-xs text-slate-500">{p.productName} × {p.quantity}</span></span><span className="text-right whitespace-nowrap font-semibold">{fmtMoney(p.amountPaise)}</span></li>)}</ul>}
            </Card>
          </div>
        </>
      )}
    </div>
  );
}

// ───────────────────────── my purchase details ─────────────────────────

/** Small preview of one proof photo; the file is private, so it is fetched with the signed-in admin's session. */
const ProofThumb = ({ loader, name, onOpen }) => {
  const [url, setUrl] = useState('');
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let made = '';
    loader().then((b) => { made = URL.createObjectURL(b); setUrl(made); }).catch(() => setFailed(true));
    return () => { if (made) URL.revokeObjectURL(made); };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <button type="button" data-testid="pur-proof-thumb" onClick={onOpen} title={name} className="h-20 w-20 overflow-hidden rounded-xl border border-slate-200 bg-slate-50 p-0 cursor-pointer">
      {url ? <img src={url} alt={name} className="h-full w-full object-cover" /> : <span className="text-[11px] text-slate-400">{failed ? 'Missing' : '…'}</span>}
    </button>
  );
};

export function PurchaseDetail({ id, onClose, onChanged, fetcher = adminPurchaseService.get, canCancel = true, invoiceLoader }) {
  const [d, setD] = useState(null);
  const [error, setError] = useState('');
  const [msg, setMsg] = useState('');
  const [ask, setAsk] = useState(false);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [file, setFile] = useState(null); // the bill opened on screen
  const [photo, setPhoto] = useState(null); // proof photo opened large
  const load = useCallback(() => fetcher(id).then(setD).catch((e) => setError(e.message)), [id, fetcher]);
  useEffect(() => { load(); }, [load]);

  const cancel = async () => {
    if (!reason.trim()) { setError('Give a reason for cancelling.'); return; }
    setBusy(true); setError('');
    try { await adminPurchaseService.cancel(id, reason.trim()); setAsk(false); setReason(''); setMsg('Purchase cancelled and its stock reversed.'); await load(); onChanged?.(); } catch (e) { setError(e.message); setAsk(false); } finally { setBusy(false); }
  };
  const billBlob = (n, asDownload) => (invoiceLoader ? invoiceLoader(asDownload, n) : adminPurchaseService.invoiceBlob(id, asDownload, n));
  const download = async (bill) => {
    try { const b = await billBlob(bill.n, true); const url = URL.createObjectURL(b); const a = document.createElement('a'); a.href = url; a.download = bill.name || 'invoice'; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 4000); } catch (e) { setError(e.message); }
  };
  const p = d?.purchase;
  const bills = p?.invoiceFiles || (p?.invoiceFile ? [{ ...p.invoiceFile, n: 0 }] : []);
  const canPreview = (mime) => mime === 'application/pdf' || String(mime).startsWith('image/'); // Word files are download only
  return (
    <Drawer title={p ? `${p.purchaseId} · ${p.supplierName}` : 'Purchase'} subtitle={p ? `${p.storeName} · ${fmtDate(p.purchaseDate)}` : ''} onClose={onClose} testId="pur-drawer">
      {!d && !error && <Spinner />}
      {error && <Notice type="error"><span data-testid="pur-error">{error}</span></Notice>}
      {msg && <Notice type="success">{msg}</Notice>}
      {p && (
        <div className="space-y-5 mt-3" data-testid="pur-detail">
          <div className="flex flex-wrap items-center gap-2"><StatusChip status={p.status} /><PayChip status={p.paymentStatus} />{p.paymentMethod && <span className="text-xs text-slate-500">{METHODS[p.paymentMethod]}</span>}
            <button data-perm="purchases.export" type="button" data-testid="pur-pdf" className={`${btnGhost} ml-auto`} onClick={() => { try { downloadPurchasePdf(d); } catch (e) { setError(`Could not create the PDF: ${e.message}`); } }}><Download size={14} className="inline mr-1" />Download PDF</button></div>
          <div className="grid sm:grid-cols-3 gap-3 rounded-xl bg-slate-50 p-3 text-sm">
            <div><p className="m-0 text-[11px] text-slate-500">Supplier</p><p className="m-0 font-bold">{p.supplierName}</p><p className="m-0 text-xs text-slate-500">{[p.supplierPhone, p.supplierEmail].filter(Boolean).join(' · ')}</p>{p.supplierAddress && <p className="m-0 text-xs text-slate-500">{p.supplierAddress}</p>}</div>
            <div><p className="m-0 text-[11px] text-slate-500">Brand</p><p className="m-0 font-bold text-[#1A2E0A]">{p.brandName || p.brandId || '—'}</p></div>
            <div><p className="m-0 text-[11px] text-slate-500">Purchased By</p><p className="m-0 font-bold">{p.adminName || '—'}</p></div>
            <div><p className="m-0 text-[11px] text-slate-500">Invoice no.</p><p className="m-0 font-bold">{p.invoiceNumber || '-'}</p></div>
            <div><p className="m-0 text-[11px] text-slate-500">Recorded</p><p className="m-0 font-bold">{fmtDateTime(p.createdAt)}</p></div>
            <div><p className="m-0 text-[11px] text-slate-500">Purchase Head / Sub-Head</p><p className="m-0 font-bold">{[p.purchaseHeadName, p.purchaseSubHeadName].filter(Boolean).join(' / ') || 'Uncategorized'}</p></div>
          </div>
          <div className="overflow-x-auto rounded-xl border border-slate-200">
            <table className="w-full text-sm" data-testid="pur-lines">
              <thead><tr className={headCls}><TH>Product</TH><TH>SKU</TH><TH>HSN</TH><TH right>Qty</TH><TH right>Price</TH><TH right>GST rate</TH><TH right>CGST</TH><TH right>SGST</TH><TH right>IGST</TH><TH right>GST amt</TH><TH right>Amount</TH><TH right>Stock before</TH><TH right>Stock after</TH></tr></thead>
              <tbody className="divide-y divide-slate-100">{p.lines.map((l, i) => <tr key={i} data-testid="pur-line"><td className="px-3 py-2 font-semibold">{l.productName}{l.variantTitle && <span className="text-xs text-slate-500"> ({l.variantTitle})</span>}</td><td className="px-3 py-2">{l.sku || '-'}</td><td className="px-3 py-2">{l.hsnCode || '—'}</td><td className="px-3 py-2 text-right">{l.quantity}</td><td className="px-3 py-2 text-right">{fmtMoney(l.unitPricePaise)}</td><td className="px-3 py-2 text-right">{rateText(l.gstPercentX100 / 100)}</td><td className="px-3 py-2 text-right">{l.cgstPaise == null ? '—' : fmtMoney(l.cgstPaise)}</td><td className="px-3 py-2 text-right">{l.sgstPaise == null ? '—' : fmtMoney(l.sgstPaise)}</td><td className="px-3 py-2 text-right">{l.igstPaise == null ? '—' : fmtMoney(l.igstPaise)}</td><td className="px-3 py-2 text-right">{fmtMoney(l.gstPaise)}</td><td className="px-3 py-2 text-right font-semibold">{fmtMoney(l.subtotalPaise + l.gstPaise)}</td><td className="px-3 py-2 text-right" data-testid="pur-prev">{l.previousStock ?? '-'}</td><td className="px-3 py-2 text-right" data-testid="pur-new">{l.newStock ?? '-'}</td></tr>)}</tbody>
            </table>
          </div>
          <div className="ml-auto max-w-xs text-sm space-y-1" data-testid="pur-totals">
            <p className="m-0 flex justify-between"><span>Subtotal</span><span>{fmtMoney(p.subtotalPaise)}</span></p>
            <p className="m-0 flex justify-between"><span>GST</span><span>{fmtMoney(p.gstPaise)}</span></p>
            <SplitLines split={p.cgstPaise == null ? null : { cgst: p.cgstPaise, sgst: p.sgstPaise, igst: p.igstPaise }} format={fmtMoney} />
            <p className="m-0 flex justify-between"><span>Additional expenses</span><span>{fmtMoney(p.additionalExpensesPaise)}</span></p>
            <p className="m-0 flex justify-between"><span>Discount</span><span>-{fmtMoney(p.discountPaise)}</span></p>
            <p className="m-0 flex justify-between font-extrabold text-base border-t pt-1"><span>Final amount</span><span data-testid="pur-final">{fmtMoney(p.finalPaise)}</span></p>
            <p className="m-0 flex justify-between"><span>Paid</span><span>{fmtMoney(p.paidPaise)}</span></p>
            <p className="m-0 flex justify-between font-bold"><span>Balance</span><span>{fmtMoney(p.balancePaise)}</span></p>
          </div>
          {p.notes && <p className="m-0 text-sm text-slate-600">Notes: {p.notes}</p>}
          {bills.length > 0 && (
            <div className="space-y-2" data-testid="pur-invoice">
              <p className="m-0 text-sm">Bills ({bills.length})</p>
              {bills.map((bill) => (
                <div key={bill.n} className="flex flex-wrap items-center gap-2" data-testid="pur-bill">
                  <span className="text-sm break-all"><b>{bill.name}</b></span>
                  {canPreview(bill.mime) && <button type="button" data-testid="pur-invoice-view" className={btnGhost} onClick={() => setFile(bill)}><Eye size={14} className="inline mr-1" />View</button>}
                  <button type="button" data-testid="pur-invoice-dl" className={btnGhost} onClick={() => download(bill)}><Download size={14} className="inline mr-1" />Download</button>
                </div>
              ))}
            </div>
          )}
          {p.proofPhotos?.length > 0 && (
            <div data-testid="pur-proof">
              <p className="m-0 mb-2 text-sm">Proof photos ({p.proofPhotos.length})</p>
              <div className="flex flex-wrap gap-2">
                {p.proofPhotos.map((ph) => <ProofThumb key={ph.n} name={ph.name} loader={() => adminPurchaseService.proofBlob(id, ph.n)} onOpen={() => setPhoto(ph)} />)}
              </div>
            </div>
          )}
          <PurchaseManageBar kind="admin" id={id} onChanged={() => onChanged?.()} onDeleted={() => { onChanged?.(); onClose(); }} />
          {p.status === 'CANCELLED' && <Notice type="warning">Cancelled {fmtDateTime(p.cancelledAt)} by {p.cancelledBy}: {p.cancelReason}. The stock was taken back out.</Notice>}
          {canCancel && p.status === 'RECORDED' && <button data-perm="purchases.edit" type="button" data-testid="pur-cancel" className={btnDanger} onClick={() => { setError(''); setAsk(true); }}>Cancel purchase and reverse stock</button>}
          {d.movements?.length > 0 && (
            <div>
              <p className="m-0 mb-2 text-xs font-extrabold uppercase tracking-wide text-slate-500">Stock movements (permanent record)</p>
              <table className="w-full text-xs" data-testid="pur-movements"><thead><tr className="text-left uppercase text-slate-500"><th className="py-1">When</th><th>Type</th><th>Product</th><th className="text-right">Change</th><th className="text-right">Before</th><th className="text-right">After</th></tr></thead>
                <tbody className="divide-y divide-slate-100">{d.movements.map((m) => <tr key={m.id} data-testid="pur-move"><td className="py-1">{fmtDateTime(m.at)}</td><td>{m.type.replace('PURCHASE_', '').replace('_', ' ').toLowerCase()}</td><td>{m.productName}</td><td className={`text-right font-bold ${m.change > 0 ? 'text-emerald-700' : 'text-rose-700'}`}>{m.change > 0 ? '+' : ''}{m.change}</td><td className="text-right">{m.previousStock ?? '-'}</td><td className="text-right">{m.newStock ?? '-'}</td></tr>)}</tbody></table>
            </div>
          )}
          <div>
            <p className="m-0 mb-1 text-xs font-extrabold uppercase tracking-wide text-slate-500">History</p>
            <ul className="m-0 p-0 list-none text-xs text-slate-600 space-y-1">{[...p.history].reverse().map((h, i) => <li key={i}><b>{h.action.toLowerCase().replace('_', ' ')}</b> · {h.by} · {fmtDateTime(h.at)}{h.note ? ` · ${h.note}` : ''}</li>)}</ul>
          </div>
        </div>
      )}
      {ask && (
        <Modal title="Cancel this purchase?" onClose={() => setAsk(false)} testId="pur-ask" footer={<><button data-perm="purchases.edit" type="button" className={btnGhost} onClick={() => setAsk(false)}>Keep it</button><button data-perm="purchases.edit" type="button" data-testid="pur-ask-ok" className={btnPrimary} disabled={busy} onClick={cancel}>Cancel purchase</button></>}>
          <p className="m-0 mb-3 text-sm text-slate-600">The stock this purchase added will be taken back. This only works if that stock has not been sold or removed.</p>
          <Labeled label="Reason (kept in the history)"><textarea data-testid="pur-ask-text" rows={3} className={inputCls} value={reason} onChange={(e) => setReason(e.target.value)} /></Labeled>
        </Modal>
      )}
      {photo && <FileModal title={photo.name} mime={photo.mime} loader={() => adminPurchaseService.proofBlob(id, photo.n)} onClose={() => setPhoto(null)} />}
      {file && <FileModal title={file.name} mime={file.mime} loader={() => billBlob(file.n, false)} onClose={() => setFile(null)} />}
    </Drawer>
  );
}

// ───────────────────────── my purchase history ─────────────────────────

export function History({ version, onChanged, listFn = adminPurchaseService.list, detailFetcher, showAdmin = true, showBrand = true, showBrandFilter = false, extraFilters = null, readOnlyDetail = false, adminOptions = [], invoiceLoaderFor, exportExcel }) {
  const [f, setF] = useState({ search: '', status: '', paymentStatus: '', purchaseHeadId: '', purchaseSubHeadId: '', from: '', to: '', adminId: '', filterBrandId: '' });
  const [page, setPage] = useState(1);
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [open, setOpen] = useState(null);
  const search = useDebounced(f.search);
  const load = useCallback(() => { setError(''); return listFn({ ...f, search, page, limit: 20 }).then(setData).catch((e) => setError(e.message)); }, [f.status, f.paymentStatus, f.purchaseHeadId, f.purchaseSubHeadId, f.from, f.to, f.adminId, f.filterBrandId, search, page, version, listFn]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { load(); }, [load]);
  const set = (p) => { setF({ ...f, ...p }); setPage(1); };
  const [pdfBusy, setPdfBusy] = useState(false);
  // PDF of every purchase the current filters match (not only the page on screen)
  const exportPdf = async () => {
    setPdfBusy(true); setError('');
    try {
      const all = [];
      for (let pg = 1; pg <= 100; pg += 1) {
        // eslint-disable-next-line no-await-in-loop
        const res = await listFn({ ...f, search, page: pg, limit: 100 });
        all.push(...(res.purchases || []));
        if (pg >= (res.pages || 1)) break;
      }
      const rec = all.filter((p) => p.status === 'RECORDED');
      const money = (paise) => pdfMoney((Number(paise) || 0) / 100);
      const adminName = (data?.admins || adminOptions).find((a) => a.id === f.adminId)?.name;
      const used = Object.entries({ ...f, search, adminId: adminName || '' }).filter(([, v]) => v).map(([k, v]) => `${k === 'adminId' ? 'admin' : k === 'paymentStatus' ? 'payment' : k}: ${v}`).join(', ');
      const units = Math.round(rec.reduce((t, p) => t + (p.totalQuantity || 0), 0) * 1000) / 1000;
      const grand = rec.reduce((t, p) => t + (p.finalPaise || 0), 0);
      const brand = (p) => (showBrand ? [p.brandName || p.brandId || '—'] : []);
      const admin = (p) => (showAdmin ? [p.adminName || ''] : []);
      const extraCols = (showBrand ? 1 : 0) + (showAdmin ? 1 : 0);
      downloadTablePdf({
        title: 'Purchase History',
        subtitle: `${used ? `Filters: ${used}. ` : 'All purchases. '}Recorded purchases: ${rec.length}  |  Total items purchased: ${units}  |  Total amount: ${money(grand)}`,
        columns: ['Date', 'Purchase ID', ...(showBrand ? ['Brand'] : []), ...(showAdmin ? ['Purchased By'] : []), 'Head / Sub-Head', 'Supplier', 'Products', 'HSN', 'Qty', 'GST rate', 'CGST', 'SGST', 'IGST', 'GST amt', 'Amount', 'Payment', 'Status'],
        rows: all.map((p) => [fmtDate(p.purchaseDate), p.purchaseId, ...brand(p), ...admin(p), [p.purchaseHeadName, p.purchaseSubHeadName].filter(Boolean).join(' / ') || 'Uncategorized', p.supplierName, p.productsText || '', p.hsnText || '—', String(p.totalQuantity ?? ''), p.gstRateText || '—', ...[p.cgstPaise, p.sgstPaise, p.igstPaise].map((v) => (v == null ? '—' : money(v))), money(p.gstPaise), money(p.finalPaise), p.paymentStatus, p.status]),
        totals: ['Total (recorded)', '', ...(showBrand ? [''] : []), ...(showAdmin ? [''] : []), '', '', '', '', String(units), '', ...['cgstPaise', 'sgstPaise', 'igstPaise', 'gstPaise'].map((k) => money(rec.reduce((t, p) => t + (p[k] || 0), 0))), money(grand), '', ''],
        numericColumns: [6 + extraCols, 7 + extraCols, 8 + extraCols, 9 + extraCols, 10 + extraCols, 11 + extraCols, 12 + extraCols],
        filename: `purchases-${new Date().toISOString().slice(0, 10)}.pdf`,
      });
    } catch (e) { setError(e.message || 'Could not create the PDF.'); } finally { setPdfBusy(false); }
  };
  const [xlsBusy, setXlsBusy] = useState(false);
  const downloadExcel = async () => {
    setXlsBusy(true); setError('');
    try {
      const url = URL.createObjectURL(await exportExcel({ ...f, search }));
      const a = document.createElement('a');
      a.href = url; a.download = `admin-purchases-${today()}.xlsx`;
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 4000);
    } catch { setError('Could not create the Excel file.'); } finally { setXlsBusy(false); }
  };
  return (
    <div className="space-y-4" data-testid="history">
      <Card>
        <div className="flex flex-wrap items-end gap-3">
          <label className="text-xs font-semibold text-slate-500 flex-1 min-w-[180px]">Search<input data-testid="h-search" className={`${inputCls} mt-1`} placeholder="Purchase ID, admin, supplier, product, SKU" value={f.search} onChange={(e) => set({ search: e.target.value })} /></label>
          {showBrandFilter && (data?.brands?.length > 0) && (
            <label className="text-xs font-semibold text-slate-500">Brand
              <select data-testid="h-brand" className={`${inputCls} mt-1`} value={f.filterBrandId} onChange={(e) => set({ filterBrandId: e.target.value, adminId: '' })}>
                <option value="">All brands</option>
                {data.brands.map((b) => <option key={b.brandId} value={b.brandId}>{b.name}</option>)}
              </select>
            </label>
          )}
          {showAdmin && <label className="text-xs font-semibold text-slate-500">Purchased By<select data-testid="h-admin" className={`${inputCls} mt-1`} value={f.adminId} onChange={(e) => set({ adminId: e.target.value })}><option value="">All admins</option>{(data?.admins || adminOptions).map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}</select></label>}
          <label className="text-xs font-semibold text-slate-500">Status<select data-testid="h-status" className={`${inputCls} mt-1`} value={f.status} onChange={(e) => set({ status: e.target.value })}><option value="">All</option><option value="RECORDED">Recorded</option><option value="CANCELLED">Cancelled</option></select></label>
          <label className="text-xs font-semibold text-slate-500">Payment<select data-testid="h-pay" className={`${inputCls} mt-1`} value={f.paymentStatus} onChange={(e) => set({ paymentStatus: e.target.value })}><option value="">All</option><option value="PAID">Paid</option><option value="PARTIAL">Partial</option><option value="UNPAID">Unpaid</option></select></label>
          <PurchaseHeadSelector
            mode="filter"
            includeInactive
            headId={f.purchaseHeadId}
            subHeadId={f.purchaseSubHeadId}
            selectClassName={`${inputCls} mt-1`}
            labelClassName="block text-xs font-semibold text-slate-500"
            headTestId="h-head"
            subHeadTestId="h-subhead"
            onChange={({ purchaseHeadId, purchaseSubHeadId }) => set({ purchaseHeadId, purchaseSubHeadId })}
          />
          <label className="text-xs font-semibold text-slate-500">From<input data-testid="h-from" type="date" className={`${inputCls} mt-1`} value={f.from} onChange={(e) => set({ from: e.target.value })} /></label>
          <label className="text-xs font-semibold text-slate-500">To<input data-testid="h-to" type="date" className={`${inputCls} mt-1`} value={f.to} onChange={(e) => set({ to: e.target.value })} /></label>
          {extraFilters}
          <button data-perm="purchases.export" type="button" data-testid="h-export-pdf" disabled={pdfBusy || !data?.purchases?.length} onClick={exportPdf} className={`${btnGhost} disabled:opacity-50`}><Download size={14} className="inline mr-1" />{pdfBusy ? 'Preparing...' : 'Export PDF'}</button>
          {exportExcel && <button data-perm="purchases.export" type="button" data-testid="h-export-excel" disabled={xlsBusy || !data?.purchases?.length} onClick={downloadExcel} className={`${btnGhost} disabled:opacity-50`}><Download size={14} className="inline mr-1" />{xlsBusy ? 'Preparing...' : 'Export Excel'}</button>}
        </div>
      </Card>
      {error && <Notice type="error">{error}</Notice>}
      {!data && !error && <Spinner />}
      {data && (
        <>
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3" data-testid="h-summary">
            <Stat label="Purchases" value={data.summary.purchases} testId="h-s-count" />
            <Stat label="Amount" value={fmtMoney(data.summary.amountPaise)} tone="green" testId="h-s-amount" />
            <Stat label="Units" value={data.summary.quantity} testId="h-s-qty" />
            <Stat label={showAdmin ? 'Admins' : 'Still to pay'} value={showAdmin ? data.summary.admins : fmtMoney(data.summary.outstandingPaise)} tone="amber" testId="h-s-extra" />
          </div>
          <Card>
            {data.purchases.length === 0 ? <Empty>No purchases found.</Empty> : (
              <Table testId="h-table">
                <thead><tr className={headCls}><TH>Purchase</TH>{showBrand && <TH>Brand</TH>}{showAdmin && <TH>Purchased By</TH>}<TH>Head / Sub-Head</TH><TH>Supplier</TH><TH>Items</TH><TH>HSN</TH><TH>Date</TH><TH right>Qty</TH><TH right>GST rate</TH><TH right>CGST</TH><TH right>SGST</TH><TH right>IGST</TH><TH right>GST amt</TH><TH right>Amount</TH><TH>Payment</TH><TH>Status</TH><TH /></tr></thead>
                <tbody className="divide-y divide-slate-100">
                  {data.purchases.map((p) => (
                    <tr key={p.id} data-testid="h-row" data-id={p.purchaseId} data-status={p.status}>
                      <td className="px-3 py-3 font-bold whitespace-nowrap">{p.purchaseId}</td>
                      {showBrand && <td className="px-3 py-3 text-xs font-semibold text-[#1A2E0A] whitespace-nowrap">{p.brandName || p.brandId || '—'}</td>}
                      {showAdmin && <td className="px-3 py-3 text-xs font-medium text-slate-800 whitespace-nowrap">{p.adminName || '—'}</td>}
                      <td className="px-3 py-3 text-xs">
                        {p.purchaseHeadName ? <><div className="font-semibold text-slate-800">{p.purchaseHeadName}</div><div className="text-slate-400">{p.purchaseSubHeadName}</div></> : <span className="text-slate-400">Uncategorized</span>}
                      </td>
                      <td className="px-3 py-3">{p.supplierName}</td>
                      <td className="px-3 py-3 text-xs text-slate-700 max-w-[220px]" title={p.productsText}>
                        <div className="truncate font-medium">{p.firstProductName || p.productsText || '—'}</div>
                        {p.extraProductCount > 0 && (
                          <span className="mt-0.5 inline-block rounded border border-emerald-200 bg-emerald-50 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-700">
                            +{p.extraProductCount} more
                          </span>
                        )}
                      </td>
                      <td className="px-3 py-3 text-xs">{p.hsnText || '—'}</td>
                      <td className="px-3 py-3 whitespace-nowrap">{fmtDate(p.purchaseDate)}</td>
                      <td className="px-3 py-3 text-right">{p.totalQuantity}</td>
                      <td className="px-3 py-3 text-right">{p.gstRateText || '—'}</td>
                      <td className="px-3 py-3 text-right">{p.cgstPaise == null ? '—' : fmtMoney(p.cgstPaise)}</td><td className="px-3 py-3 text-right">{p.sgstPaise == null ? '—' : fmtMoney(p.sgstPaise)}</td><td className="px-3 py-3 text-right">{p.igstPaise == null ? '—' : fmtMoney(p.igstPaise)}</td>
                      <td className="px-3 py-3 text-right">{fmtMoney(p.gstPaise)}</td>
                      <td className="px-3 py-3 text-right font-semibold">{fmtMoney(p.finalPaise)}</td>
                      <td className="px-3 py-3"><PayChip status={p.paymentStatus} /></td>
                      <td className="px-3 py-3"><StatusChip status={p.status} /></td>
                      <td className="px-3 py-3 text-right"><button type="button" data-testid="h-open" className={btnGhost} onClick={() => setOpen(p.id)}>Details</button></td>
                    </tr>
                  ))}
                </tbody>
              </Table>
            )}
          </Card>
          <Pager page={data.page} pages={data.pages} onPage={setPage} />
        </>
      )}
      {open && <PurchaseDetail id={open} onClose={() => setOpen(null)} onChanged={() => { load(); onChanged?.(); }} fetcher={detailFetcher || adminPurchaseService.get} canCancel={!readOnlyDetail} invoiceLoader={invoiceLoaderFor ? (asDownload, n) => invoiceLoaderFor(open, asDownload, n) : undefined} />}
    </div>
  );
}

// ───────────────────────── stock updates ─────────────────────────

export function StockUpdates({ version }) {
  const [f, setF] = useState({ search: '', type: '', from: '', to: '' });
  const [page, setPage] = useState(1);
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const search = useDebounced(f.search);
  useEffect(() => { setError(''); adminPurchaseService.stockUpdates({ ...f, search, page, limit: 25 }).then(setData).catch((e) => setError(e.message)); }, [f.type, f.from, f.to, search, page, version]); // eslint-disable-line react-hooks/exhaustive-deps
  const set = (p) => { setF({ ...f, ...p }); setPage(1); };
  return (
    <div className="space-y-4" data-testid="stock">
      <Card>
        <div className="flex flex-wrap items-end gap-3">
          <label className="text-xs font-semibold text-slate-500 flex-1 min-w-[180px]">Search<input data-testid="st-search" className={`${inputCls} mt-1`} placeholder="Product, SKU or purchase ID" value={f.search} onChange={(e) => set({ search: e.target.value })} /></label>
          <label className="text-xs font-semibold text-slate-500">Type<select data-testid="st-type" className={`${inputCls} mt-1`} value={f.type} onChange={(e) => set({ type: e.target.value })}><option value="">All</option><option value="PURCHASE">Purchase (added)</option><option value="PURCHASE_REVERSAL">Reversal (taken back)</option><option value="PURCHASE_ROLLBACK">Rollback</option><option value="TRANSFER_OUT">Given to seller</option><option value="TRANSFER_BACK">Taken back from seller</option></select></label>
          <label className="text-xs font-semibold text-slate-500">From<input data-testid="st-from" type="date" className={`${inputCls} mt-1`} value={f.from} onChange={(e) => set({ from: e.target.value })} /></label>
          <label className="text-xs font-semibold text-slate-500">To<input data-testid="st-to" type="date" className={`${inputCls} mt-1`} value={f.to} onChange={(e) => set({ to: e.target.value })} /></label>
        </div>
      </Card>
      {error && <Notice type="error">{error}</Notice>}
      {!data && !error && <Spinner />}
      {data && (
        <Card>
          {data.movements.length === 0 ? <Empty>No stock updates yet.</Empty> : (
            <Table testId="st-table"><thead><tr className={headCls}><TH>When</TH><TH>Purchase</TH><TH>Product</TH><TH>SKU</TH><TH>Type</TH><TH right>Change</TH><TH right>Previous</TH><TH right>Updated</TH><TH>By</TH></tr></thead>
              <tbody className="divide-y divide-slate-100">{data.movements.map((m) => <tr key={m.id} data-testid="st-row" data-type={m.type}><td className="px-3 py-2.5 whitespace-nowrap">{fmtDateTime(m.at)}</td><td className="px-3 py-2.5 font-bold">{m.purchaseId}</td><td className="px-3 py-2.5">{m.productName}</td><td className="px-3 py-2.5">{m.variantSku || m.sku || '-'}</td><td className="px-3 py-2.5">{m.type.replace('PURCHASE_', '').replace('_', ' ').toLowerCase()}</td><td className={`px-3 py-2.5 text-right font-bold ${m.change > 0 ? 'text-emerald-700' : 'text-rose-700'}`}>{m.change > 0 ? '+' : ''}{m.change}</td><td className="px-3 py-2.5 text-right">{m.previousStock ?? '-'}</td><td className="px-3 py-2.5 text-right font-semibold">{m.newStock ?? '-'}</td><td className="px-3 py-2.5">{m.by}</td></tr>)}</tbody></Table>
          )}
        </Card>
      )}
      {data && <Pager page={data.page} pages={data.pages} onPage={setPage} />}
    </div>
  );
}

// ───────────────────────── associated seller purchases (read only) ─────────────────────────

const SellerPurchaseDetail = ({ id, onClose, payNow = false, onDeleted }) => {
  const [d, setD] = useState(null);
  const [error, setError] = useState('');
  const [delOpen, setDelOpen] = useState(false);
  const [delReason, setDelReason] = useState('');
  const [delBusy, setDelBusy] = useState(false);
  useEffect(() => { adminPurchaseService.sellerPurchase(id).then(setD).catch((e) => setError(e.message)); }, [id]);
  const p = d?.purchase;
  const confirmDelete = async () => {
    if (!delReason.trim()) { setError('Give a reason for deleting.'); return; }
    setDelBusy(true); setError('');
    try {
      await purchaseManageService.remove('seller', id, delReason.trim());
      setDelOpen(false);
      onDeleted?.();
      onClose();
    } catch (e) { setError(e.message); setDelOpen(false); } finally { setDelBusy(false); }
  };
  return (
    <Drawer title={p ? `${p.purchaseId} · ${p.seller.name}` : 'Seller purchase'} subtitle={p ? `${p.seller.storeName} · ${fmtDate(p.purchaseDate)}` : ''} onClose={onClose} testId="sp-drawer">
      {!d && !error && <Spinner />}
      {error && <Notice type="error">{error}</Notice>}
      {p && (
        <div className="space-y-4 mt-3" data-testid="sp-detail">
          <div className="flex flex-wrap items-center gap-2">
            <StatusChip status={p.status} />
            <PayChip status={p.paymentStatus} />
            <button type="button" data-perm="purchases.delete" data-testid="sp-detail-delete" onClick={() => { setError(''); setDelReason(''); setDelOpen(true); }} className="ml-auto inline-flex cursor-pointer items-center gap-1 rounded-lg border border-rose-200 bg-rose-50 px-3 py-1.5 text-xs font-bold text-rose-700 hover:bg-rose-100"><Trash2 size={13} /> Delete</button>
          </div>
          <div className="grid sm:grid-cols-3 gap-3 rounded-xl bg-slate-50 p-3 text-sm">
            <div><p className="m-0 text-[11px] text-slate-500">Seller</p><p className="m-0 font-bold">{p.seller.name}</p><p className="m-0 text-xs text-slate-500">{p.seller.storeName} · {p.seller.phone}</p></div>
            <div><p className="m-0 text-[11px] text-slate-500">Supplier</p><p className="m-0 font-bold">{p.supplierName}</p><p className="m-0 text-xs text-slate-500">{p.supplierPhone}</p></div>
            <div><p className="m-0 text-[11px] text-slate-500">Invoice no.</p><p className="m-0 font-bold">{p.invoiceNumber || '-'}</p></div>
            <div><p className="m-0 text-[11px] text-slate-500">Purchase Head</p><p className="m-0 font-bold">{p.purchaseHeadName || 'Uncategorized'}</p></div>
            <div><p className="m-0 text-[11px] text-slate-500">Purchase Sub-Head</p><p className="m-0 font-bold">{p.purchaseSubHeadName || 'Uncategorized'}</p></div>
          </div>
          <table className="w-full text-sm rounded-xl border border-slate-200" data-testid="sp-products"><thead><tr className={headCls}><TH>Product</TH><TH>SKU</TH><TH>HSN</TH><TH right>Qty</TH><TH right>Price</TH><TH right>GST rate</TH><TH right>CGST</TH><TH right>SGST</TH><TH right>IGST</TH><TH right>GST amt</TH><TH right>Amount</TH></tr></thead>
            <tbody>{p.products.map((x, i) => <tr key={i}><td className="px-3 py-2 font-semibold">{x.productName}{x.variantTitle && ` (${x.variantTitle})`}</td><td className="px-3 py-2">{x.sku || '-'}</td><td className="px-3 py-2">{x.hsnCode || '—'}</td><td className="px-3 py-2 text-right">{x.quantity}</td><td className="px-3 py-2 text-right">{fmtMoney(x.unitPricePaise)}</td><td className="px-3 py-2 text-right">{rateText(x.gstPercent)}</td><td className="px-3 py-2 text-right">{x.cgstPaise == null ? '—' : fmtMoney(x.cgstPaise)}</td><td className="px-3 py-2 text-right">{x.sgstPaise == null ? '—' : fmtMoney(x.sgstPaise)}</td><td className="px-3 py-2 text-right">{x.igstPaise == null ? '—' : fmtMoney(x.igstPaise)}</td><td className="px-3 py-2 text-right">{x.gstPercent == null ? '—' : fmtMoney(x.gstPaise)}</td><td className="px-3 py-2 text-right font-semibold">{fmtMoney(x.amountPaise)}</td></tr>)}</tbody></table>
          <p className="m-0 text-right font-extrabold" data-testid="sp-total">Total {fmtMoney(p.totalAmountPaise)}</p>
          {p.stockUpdated && <p className="m-0 text-xs text-slate-500">Seller stock: {p.previousStock} to {p.newStock}</p>}
          {p.status === 'RECORDED' && <PurchaseManageBar kind="seller" id={p.id} payOnly autoOpen={payNow ? 'pay' : ''} onChanged={() => adminPurchaseService.sellerPurchase(id).then(setD).catch(() => {})} />}
          {p.notes && <p className="m-0 text-sm text-slate-600">Notes: {p.notes}</p>}
          {p.status === 'CANCELLED' && <Notice type="warning">Cancelled by the seller. {p.cancelReason}</Notice>}
          {p.invoices?.length || p.invoice ? (
            <div data-testid="sp-invoice"><p className="m-0 mb-1 text-sm">The seller's bills</p><BillLinks files={p.invoices?.length ? p.invoices : [p.invoice]} /></div>
          ) : <p className="m-0 text-xs text-slate-400">No bill was attached.</p>}
        </div>
      )}
      {delOpen && p && (
        <Modal title="Delete this seller purchase?" onClose={() => setDelOpen(false)} testId="sp-del-modal" footer={<><button type="button" className={btnGhost} onClick={() => setDelOpen(false)}>Keep it</button><button type="button" data-testid="sp-del-confirm" className={btnDanger} disabled={delBusy || !delReason.trim()} onClick={confirmDelete}>{delBusy ? 'Deleting…' : 'Delete permanently'}</button></>}>
          <p className="m-0 mb-3 text-sm text-slate-600">Purchase <b>{p.purchaseId}</b> ({fmtMoney(p.totalAmountPaise)}) will be permanently deleted and any stock it added will be reversed (if still available). A record is kept in the audit log.</p>
          <Labeled label="Reason *"><input data-testid="sp-del-reason" className={inputCls} value={delReason} maxLength={300} placeholder="e.g. Duplicate or test entry" onChange={(e) => setDelReason(e.target.value)} /></Labeled>
        </Modal>
      )}
    </Drawer>
  );
};

export function SellerPurchases({ showSummary = false }) {
  const [sellers, setSellers] = useState([]);
  const [f, setF] = useState({ search: '', sellerId: '', paymentStatus: '', status: '', purchaseHeadId: '', purchaseSubHeadId: '', from: '', to: '' });
  const [page, setPage] = useState(1);
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [msg, setMsg] = useState('');
  const [open, setOpen] = useState(null);
  const [payNow, setPayNow] = useState(false);
  const [delTarget, setDelTarget] = useState(null);
  const [delReason, setDelReason] = useState('');
  const [delBusy, setDelBusy] = useState(false);
  const [tick, setTick] = useState(0); // bumped when the detail closes or a record is deleted
  const search = useDebounced(f.search);
  useEffect(() => { adminPurchaseService.sellers().then((r) => setSellers(r.sellers)).catch(() => {}); }, []);
  useEffect(() => { setError(''); adminPurchaseService.sellerPurchases({ ...f, search, page, limit: 20 }).then(setData).catch((e) => setError(e.message)); }, [f.sellerId, f.paymentStatus, f.status, f.purchaseHeadId, f.purchaseSubHeadId, f.from, f.to, search, page, tick]); // eslint-disable-line react-hooks/exhaustive-deps
  const set = (p) => { setF({ ...f, ...p }); setPage(1); };
  const confirmRowDelete = async () => {
    if (!delTarget || !delReason.trim()) return;
    setDelBusy(true); setError(''); setMsg('');
    try {
      await purchaseManageService.remove('seller', delTarget.id, delReason.trim());
      setMsg(`Deleted seller purchase ${delTarget.purchaseId}.`);
      setDelTarget(null);
      setDelReason('');
      setTick((n) => n + 1);
    } catch (e) {
      setError(e.message);
      setDelTarget(null);
    } finally {
      setDelBusy(false);
    }
  };
  return (
    <div className="space-y-4" data-testid="sellers">
      <Notice type="info"><span className="inline-flex items-center gap-1.5"><Lock size={13} /> Purchases made by your associated sellers. You can view them, record payments, or delete entries (if you have delete permission).</span></Notice>
      {msg && <Notice type="success">{msg}</Notice>}
      <Card>
        <div className="flex flex-wrap items-end gap-3">
          <label className="text-xs font-semibold text-slate-500 flex-1 min-w-[180px]">Search<input data-testid="sp-search" className={`${inputCls} mt-1`} placeholder="Seller name or purchase ID" value={f.search} onChange={(e) => set({ search: e.target.value })} /></label>
          <label className="text-xs font-semibold text-slate-500">Seller<select data-testid="sp-seller" className={`${inputCls} mt-1`} value={f.sellerId} onChange={(e) => set({ sellerId: e.target.value })}><option value="">All my sellers</option>{sellers.map((s) => <option key={s.id} value={s.id}>{s.name} ({s.storeName})</option>)}</select></label>
          <label className="text-xs font-semibold text-slate-500">Payment status<select data-testid="sp-pay" className={`${inputCls} mt-1`} value={f.paymentStatus} onChange={(e) => set({ paymentStatus: e.target.value })}><option value="">All</option><option value="NOT_RECORDED">Not recorded</option><option value="PAID">Paid</option><option value="PARTIAL">Partial</option><option value="UNPAID">Unpaid</option></select></label>
          <label className="text-xs font-semibold text-slate-500">Status<select data-testid="sp-status" className={`${inputCls} mt-1`} value={f.status} onChange={(e) => set({ status: e.target.value })}><option value="">All</option><option value="RECORDED">Recorded</option><option value="CANCELLED">Cancelled</option></select></label>
          <PurchaseHeadSelector
            mode="filter"
            includeInactive
            headId={f.purchaseHeadId}
            subHeadId={f.purchaseSubHeadId}
            selectClassName={`${inputCls} mt-1`}
            labelClassName="block text-xs font-semibold text-slate-500"
            headTestId="sp-head"
            subHeadTestId="sp-subhead"
            onChange={({ purchaseHeadId, purchaseSubHeadId }) => set({ purchaseHeadId, purchaseSubHeadId })}
          />
          <label className="text-xs font-semibold text-slate-500">From<input data-testid="sp-from" type="date" className={`${inputCls} mt-1`} value={f.from} onChange={(e) => set({ from: e.target.value })} /></label>
          <label className="text-xs font-semibold text-slate-500">To<input data-testid="sp-to" type="date" className={`${inputCls} mt-1`} value={f.to} onChange={(e) => set({ to: e.target.value })} /></label>
        </div>
        <p className="m-0 mt-2 text-[11px] text-slate-400">Sellers record what they bought. A purchase starts as Unpaid, and you can record the payment from "Pay" once it is paid.</p>
      </Card>
      <SellerWiseSummary
        defaultOpen={showSummary}
        filters={{ search, sellerId: f.sellerId, paymentStatus: f.paymentStatus, status: f.status, from: f.from, to: f.to }}
        onOpenSeller={(id) => { set({ sellerId: id }); setTimeout(() => document.querySelector('[data-testid="sp-summary"]')?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 50); }}
      />
      {error && <Notice type="error">{error}</Notice>}
      {!data && !error && <Spinner />}
      {data && (
        <>
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3" data-testid="sp-summary">
            <Stat label="Seller purchases" value={data.summary.purchases} testId="sp-s-count" />
            <Stat label="Total amount" value={fmtMoney(data.summary.amountPaise)} tone="blue" testId="sp-s-amount" />
            <Stat label="Units" value={data.summary.quantity} testId="sp-s-qty" />
            <Stat label="Sellers with purchases" value={data.summary.sellers} testId="sp-s-sellers" />
          </div>
          <Card>
            {data.purchases.length === 0 ? <Empty>No seller purchases found.</Empty> : (
              <Table testId="sp-table">
                <thead><tr className={headCls}><TH>Seller</TH><TH>Seller ID</TH><TH>Store</TH><TH>Purchase ID</TH><TH>Head / Sub-Head</TH><TH>Product</TH><TH>SKU</TH><TH>HSN</TH><TH>Supplier</TH><TH>Date</TH><TH right>Qty</TH><TH right>GST rate</TH><TH right>CGST</TH><TH right>SGST</TH><TH right>IGST</TH><TH right>GST amt</TH><TH right>Amount</TH><TH>Payment</TH><TH>Status</TH><th className="sticky right-0 bg-slate-50 px-3 py-3 text-right font-semibold shadow-[-6px_0_10px_-6px_rgba(15,23,42,0.12)]">Actions</th></tr></thead>
                <tbody className="divide-y divide-slate-100">
                  {data.purchases.map((p) => (
                    <tr key={p.id} data-testid="sp-row" data-seller={p.sellerName} data-id={p.purchaseId}>
                      <td className="px-3 py-3 font-semibold whitespace-nowrap">{p.sellerName}</td><td className="px-3 py-3 text-xs text-slate-500" title={p.sellerId}>{p.sellerId.slice(-8)}</td><td className="px-3 py-3">{p.storeName}</td>
                      <td className="px-3 py-3 font-bold whitespace-nowrap">{p.purchaseId}</td>
                      <td className="px-3 py-3 text-xs">{p.purchaseHeadName ? <><div className="font-semibold text-slate-800">{p.purchaseHeadName}</div><div className="text-slate-400">{p.purchaseSubHeadName}</div></> : <span className="text-slate-400">Uncategorized</span>}</td>
                      <td className="px-3 py-3">{p.productName}</td><td className="px-3 py-3">{p.sku || '-'}</td><td className="px-3 py-3">{p.hsnCode || '—'}</td><td className="px-3 py-3">{p.supplierName}</td>
                      <td className="px-3 py-3 whitespace-nowrap">{fmtDate(p.purchaseDate)}</td><td className="px-3 py-3 text-right">{p.quantity}</td><td className="px-3 py-3 text-right">{rateText(p.gstPercent)}</td><td className="px-3 py-3 text-right">{p.cgstPaise == null ? '—' : fmtMoney(p.cgstPaise)}</td><td className="px-3 py-3 text-right">{p.sgstPaise == null ? '—' : fmtMoney(p.sgstPaise)}</td><td className="px-3 py-3 text-right">{p.igstPaise == null ? '—' : fmtMoney(p.igstPaise)}</td><td className="px-3 py-3 text-right">{p.gstPercent == null ? '—' : fmtMoney(p.gstPaise)}</td><td className="px-3 py-3 text-right font-semibold">{fmtMoney(p.amountPaise)}</td>
                      <td className="px-3 py-3"><PayChip status={p.paymentStatus} /></td><td className="px-3 py-3"><StatusChip status={p.status} /></td>
                      <td className="sticky right-0 bg-white px-3 py-3 text-right whitespace-nowrap shadow-[-6px_0_10px_-6px_rgba(15,23,42,0.12)]">
                        <button type="button" data-testid="sp-open" className={btnGhost} onClick={() => { setPayNow(false); setOpen(p.id); }}>View</button>
                        {p.status === 'RECORDED' && p.paymentStatus !== 'PAID' && <button type="button" data-perm="purchases.manage" data-testid="sp-pay" className="ml-1.5 cursor-pointer rounded-lg border-0 bg-emerald-600 px-3 py-1.5 text-xs font-bold text-white" onClick={() => { setPayNow(true); setOpen(p.id); }}>Pay</button>}
                        <button type="button" data-perm="purchases.delete" data-testid="sp-delete" onClick={() => { setError(''); setMsg(''); setDelReason(''); setDelTarget(p); }} className="ml-1.5 inline-flex cursor-pointer items-center gap-1 rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1.5 text-xs font-bold text-rose-700 hover:bg-rose-100"><Trash2 size={13} /> Delete</button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </Table>
            )}
          </Card>
          <Pager page={data.page} pages={data.pages} onPage={setPage} />
        </>
      )}
      {open && <SellerPurchaseDetail id={open} payNow={payNow} onDeleted={() => { setMsg('Seller purchase deleted.'); setTick((n) => n + 1); }} onClose={() => { setOpen(null); setPayNow(false); setTick((n) => n + 1); }} />}
      {delTarget && (
        <Modal title="Delete this seller purchase?" onClose={() => setDelTarget(null)} testId="sp-row-del-modal" footer={<><button type="button" className={btnGhost} onClick={() => setDelTarget(null)}>Keep it</button><button type="button" data-testid="sp-row-del-confirm" className={btnDanger} disabled={delBusy || !delReason.trim()} onClick={confirmRowDelete}>{delBusy ? 'Deleting…' : 'Delete permanently'}</button></>}>
          <p className="m-0 mb-3 text-sm text-slate-600">Purchase <b>{delTarget.purchaseId}</b> ({delTarget.productName} · {fmtMoney(delTarget.amountPaise)}) will be permanently deleted and any stock it added will be reversed (if still available). A record is kept in the audit log.</p>
          <Labeled label="Reason *"><input data-testid="sp-row-del-reason" className={inputCls} value={delReason} maxLength={300} placeholder="e.g. Duplicate or test entry" onChange={(e) => setDelReason(e.target.value)} /></Labeled>
        </Modal>
      )}
    </div>
  );
}

// ───────────────────────── seller-wise summary (a section of the Associated Seller Purchases page) ─────────────────────────

/** Totals per seller, from the same records and the same filters as the list below it (the server uses one shared filter for both). */
function SellerWiseSummary({ filters, onOpenSeller, defaultOpen }) {
  const [open, setOpen] = useState(defaultOpen);
  // the old-address redirect may deliver the "open it" request just after the page has appeared
  useEffect(() => { if (defaultOpen) setOpen(true); }, [defaultOpen]);
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const key = JSON.stringify(filters);
  useEffect(() => {
    if (!open) return undefined;
    let live = true;
    setError('');
    adminPurchaseService.sellerSummary(filters).then((d) => live && setData(d)).catch((e) => live && setError(e.message));
    return () => { live = false; };
  }, [open, key]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <Card>
      <button type="button" data-testid="sw-toggle" aria-expanded={open} onClick={() => setOpen(!open)} className="w-full flex items-center justify-between bg-transparent border-0 cursor-pointer p-0 text-left">
        <span className="text-base font-extrabold text-slate-900">Seller-wise Purchase Summary</span>
        <span className="text-xs font-bold text-slate-500">{open ? 'Hide' : 'Show'}</span>
      </button>
      {open && (
        <div className="mt-3" data-testid="bysellers">
          {error && <Notice type="error">{error}</Notice>}
          {!data && !error && <Spinner />}
          {data && (data.sellers.length === 0 ? <Empty>No seller purchases for these filters.</Empty> : (
            <>
              <div className="overflow-x-auto"><table className="w-full text-sm" data-testid="sw-table"><thead><tr className={headCls}><TH>Seller</TH><TH>Store</TH><TH right>Total purchases</TH><TH right>Total units</TH><TH right>CGST</TH><TH right>SGST</TH><TH right>IGST</TH><TH right>GST amt</TH><TH right>Total purchase amount</TH><TH>Last purchase</TH><TH right>Suppliers</TH><TH /></tr></thead>
                <tbody className="divide-y divide-slate-100">{data.sellers.map((s) => <tr key={s.id} data-testid="sw-row" data-seller={s.name}><td className="px-3 py-3 font-bold">{s.name}</td><td className="px-3 py-3">{s.storeName}</td><td className="px-3 py-3 text-right" data-testid="sw-count">{s.purchases}</td><td className="px-3 py-3 text-right" data-testid="sw-qty">{s.quantity}</td><td className="px-3 py-3 text-right">{fmtMoney(s.cgstPaise)}</td><td className="px-3 py-3 text-right">{fmtMoney(s.sgstPaise)}</td><td className="px-3 py-3 text-right">{fmtMoney(s.igstPaise)}</td><td className="px-3 py-3 text-right">{fmtMoney(s.gstPaise)}</td><td className="px-3 py-3 text-right font-semibold" data-testid="sw-amount">{fmtMoney(s.amountPaise)}</td><td className="px-3 py-3">{fmtDate(s.lastPurchaseDate)}</td><td className="px-3 py-3 text-right">{s.suppliers}</td><td className="px-3 py-3 text-right"><button type="button" data-testid="sw-open" className={btnGhost} onClick={() => onOpenSeller(s.id)}>Purchase details</button></td></tr>)}</tbody></table></div>
              <p className="m-0 mt-3 text-sm text-slate-600">All sellers shown together: <b data-testid="sw-total">{fmtMoney(data.totalAmountPaise)}</b></p>
            </>
          ))}
          <p className="m-0 mt-2 text-[11px] text-slate-400">Counts recorded purchases only (cancelled ones are left out), using the search, seller, status and date filters above.</p>
        </div>
      )}
    </Card>
  );
}
