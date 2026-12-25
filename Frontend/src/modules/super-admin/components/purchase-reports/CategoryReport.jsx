import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft, Eye, FileDown, FileSpreadsheet, FileText, Loader2, Search } from 'lucide-react';
import { superAdminService } from '../../../../services/superAdminService';
import { Card, Empty, Notice, Spinner, Stat, btnGhost, inputCls } from '../../../employee/components/ui';
import PurchaseDetails from './PurchaseDetails';
import { CATEGORIES, DateFilter, dmy, inr, num, useDateFilter } from './shared';

const PAGE_SIZE = 20;
const FORMATS = [['xlsx', 'Excel', FileSpreadsheet], ['pdf', 'PDF', FileText], ['csv', 'CSV', FileDown]];
import { hsnOf, ratesOf } from '../../../../utils/gst';

const items = (n) => `${n} ${n === 1 ? 'Product' : 'Products'}`;

export default function CategoryReport({ category, brandId }) {
  const c = CATEGORIES[category];
  const filter = useDateFilter();
  const { from, to, invalid, dateQuery } = filter;
  const [text, setText] = useState('');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [reload, setReload] = useState(0);
  const [openId, setOpenId] = useState('');
  const [busy, setBusy] = useState('');
  const [downloadError, setDownloadError] = useState('');

  useEffect(() => { const t = setTimeout(() => setSearch(text.trim()), 350); return () => clearTimeout(t); }, [text]);
  useEffect(() => { setPage(1); }, [from, to, search, brandId]);

  useEffect(() => {
    if (invalid) return undefined;
    let live = true;
    setLoading(true); setError('');
    superAdminService.getPurchaseRecords(category, { from, to, search, brandId, page, limit: PAGE_SIZE })
      .then((r) => { if (live) setData(r); })
      .catch((e) => { if (live) { setData(null); setError(e.response?.data?.message || 'Could not load the purchases.'); } })
      .finally(() => { if (live) setLoading(false); });
    return () => { live = false; };
  }, [category, from, to, search, brandId, page, invalid, reload]);

  const download = async (format) => {
    setBusy(format); setDownloadError('');
    try {
      const blob = await superAdminService.exportPurchaseRecords(category, { format, from, to, search: text.trim(), brandId });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url; a.download = `${category}-purchase-report_${from || 'all'}_to_${to || 'all'}.${format}`;
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch {
      setDownloadError('Could not create the download. Please try again.');
    } finally { setBusy(''); }
  };

  const s = data?.summary;
  const rows = data?.purchases || [];

  return (
    <div className="space-y-4" data-testid={`pr-report-${category}`}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link to={`/super-admin/purchase-reports?${dateQuery}`} className={`${btnGhost} no-underline`}><ArrowLeft size={15} /> Back to Purchase Reports</Link>
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-[12.5px] font-semibold text-slate-500">Download {c.role} Purchase Report:</span>
          {FORMATS.map(([format, label, Icon]) => (
            <button key={format} type="button" className={btnGhost} disabled={Boolean(busy) || invalid} onClick={() => download(format)} data-testid={`pr-export-${format}`}>
              {busy === format ? <Loader2 size={15} className="animate-spin" /> : <Icon size={15} />} {label}
            </button>
          ))}
        </div>
      </div>
      {downloadError && <Notice type="error">{downloadError}</Notice>}

      <Card>
        <div className="space-y-3">
          <DateFilter filter={filter} />
          <label className="relative block">
            <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <input className={`${inputCls} pl-9`} value={text} maxLength={80} onChange={(e) => setText(e.target.value)} placeholder={`Search purchase ID, invoice number, ${c.role.toLowerCase()} name, product or vendor`} aria-label="Search purchases" />
          </label>
        </div>
      </Card>

      {s && (
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <Stat label="Total purchase amount" value={inr(s.totalAmount)} tone="green" />
          <Stat label="Purchase transactions" value={num(s.totalPurchases)} />
          <Stat label="Products purchased" value={num(s.totalProducts)} />
          <Stat label={c.quantityLabel} value={num(s.totalQuantity)} />
        </div>
      )}

      {error && <Notice type="error">{error} <button type="button" className={`${btnGhost} ml-2`} onClick={() => setReload((n) => n + 1)}>Try again</button></Notice>}

      {!invalid && !error && (
        <Card>
          {loading ? <Spinner /> : rows.length === 0 ? (
            <Empty>No {c.role.toLowerCase()} purchases found for these filters.</Empty>
          ) : (
            <>
              <div className="hidden overflow-x-auto md:block">
                <table className="w-full text-[13px]">
                  <thead>
                    <tr className="border-b border-slate-200 text-left text-[11px] uppercase tracking-wide text-slate-500">
                      <th className="px-3 py-2">Purchase ID</th><th className="px-3 py-2">Purchased by</th><th className="px-3 py-2">Brand</th><th className="px-3 py-2">Purchase date</th><th className="px-3 py-2">Vendor</th><th className="px-3 py-2 text-right">Total items</th><th className="px-3 py-2">HSN</th><th className="px-3 py-2 text-right">GST rate</th><th className="px-3 py-2 text-right">CGST</th><th className="px-3 py-2 text-right">SGST</th><th className="px-3 py-2 text-right">IGST</th><th className="px-3 py-2 text-right">GST amount</th><th className="px-3 py-2 text-right">Total amount</th><th className="px-3 py-2" />
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {rows.map((p) => (
                      <tr key={p.id} className="cursor-pointer hover:bg-slate-50" onClick={() => setOpenId(p.id)}>
                        <td className="px-3 py-2.5 font-mono text-[12.5px] font-semibold text-slate-800">{p.purchaseId}{p.invoiceNumber && <span className="block font-sans text-[11.5px] font-normal text-slate-400">Invoice {p.invoiceNumber}</span>}</td>
                        <td className="px-3 py-2.5"><span className={`mr-1.5 rounded-full px-2 py-0.5 text-[10.5px] font-bold ${c.chip}`}>{p.purchaserRole}</span>{p.purchaserName}</td>
                        <td className="px-3 py-2.5" data-testid="pr-brand">{p.brandName || '—'}</td>
                        <td className="whitespace-nowrap px-3 py-2.5">{dmy(p.date)}</td>
                        <td className="px-3 py-2.5">{p.vendorName || '—'}</td>
                        <td className="whitespace-nowrap px-3 py-2.5 text-right">{items(p.totalItems)}</td>
                        <td className="px-3 py-2.5 font-mono text-[12px]">{hsnOf(p.lines)}</td>
                        <td className="whitespace-nowrap px-3 py-2.5 text-right">{ratesOf(p.lines)}</td>
                        {[p.cgst, p.sgst, p.igst].map((v, n) => <td key={n} className="whitespace-nowrap px-3 py-2.5 text-right font-mono">{v == null ? '—' : inr(v)}</td>)}
                        <td className="whitespace-nowrap px-3 py-2.5 text-right font-mono">{ratesOf(p.lines) === '—' ? '—' : inr(p.tax)}</td>
                        <td className="whitespace-nowrap px-3 py-2.5 text-right font-mono font-bold text-emerald-700">{inr(p.grandTotal)}</td>
                        <td className="px-3 py-2.5 text-right"><button type="button" className="inline-flex cursor-pointer items-center gap-1 whitespace-nowrap rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-[12px] font-semibold text-slate-700 hover:bg-slate-50" onClick={(e) => { e.stopPropagation(); setOpenId(p.id); }}><Eye size={13} /> View Details</button></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <ul className="m-0 list-none space-y-2.5 p-0 md:hidden">
                {rows.map((p) => (
                  <li key={p.id}>
                    <button type="button" onClick={() => setOpenId(p.id)} className="w-full cursor-pointer rounded-xl border border-slate-200 bg-white p-3 text-left">
                      <span className="flex items-start justify-between gap-2"><span className="font-mono text-[12px] font-semibold text-slate-800">{p.purchaseId}</span><span className="font-mono text-[13px] font-bold text-emerald-700">{inr(p.grandTotal)}</span></span>
                      <span className="mt-1 block text-[13px] font-semibold text-slate-700">{p.purchaserName}</span>
                      {p.brandName && <span className="mt-0.5 block text-[12px] text-slate-500">{p.brandName}</span>}
                      <span className="mt-0.5 block text-[12px] text-slate-500">{dmy(p.date)} · {items(p.totalItems)}{p.vendorName ? ` · ${p.vendorName}` : ''}</span>
                      <span className="mt-1.5 inline-flex items-center gap-1 text-[12px] font-semibold text-emerald-700"><Eye size={13} /> View Details</span>
                    </button>
                  </li>
                ))}
              </ul>
              {data.pages > 1 && (
                <div className="mt-3 flex items-center justify-between gap-3 text-[12.5px] text-slate-500">
                  <button type="button" className={btnGhost} disabled={data.page <= 1} onClick={() => setPage(data.page - 1)}>Previous</button>
                  <span>Page {data.page} of {data.pages} · {data.total} purchases</span>
                  <button type="button" className={btnGhost} disabled={data.page >= data.pages} onClick={() => setPage(data.page + 1)}>Next</button>
                </div>
              )}
            </>
          )}
        </Card>
      )}

      {openId && <PurchaseDetails category={category} id={openId} brandId={brandId} onClose={() => setOpenId('')} />}
    </div>
  );
}
