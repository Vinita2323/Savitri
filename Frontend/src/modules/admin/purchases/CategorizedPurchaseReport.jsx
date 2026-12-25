import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { ChevronDown, ChevronRight, Download, Layers, Package, Search, Tag } from 'lucide-react';
import adminPurchaseService from '../../../services/adminPurchaseService';
import { superAdminService } from '../../../services/superAdminService';
import PurchaseHeadSelector from '../../../components/PurchaseHeadSelector';
import { downloadTablePdf, pdfMoney } from '../../super-admin/utils/tablePdf';
import { rateText } from '../../../utils/gst';
import CaReportPanel from './CaReportPanel';
import { Card, Empty, Notice, Spinner, Stat, btnGhost, inputCls } from '../../employee/components/ui';

const inr = (v) =>
  new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 2 }).format(Number(v) || 0);

/** A product line that opens to show every purchase behind it: date, who bought it (admin or seller), supplier, bill no. */
function ProductRow({ pr }) {
  const [open, setOpen] = useState(false);
  const entries = pr.entries || [];
  const admins = entries.filter((e) => e.by === 'admin').length;
  const sellers = entries.filter((e) => e.by === 'seller').length;
  return (
    <>
      <tr className="hover:bg-slate-50/70 cursor-pointer" onClick={() => setOpen((v) => !v)}>
        <td className="px-3 py-2 font-semibold text-slate-800">
          <span className="inline-flex items-center gap-1.5">
            {open ? <ChevronDown size={13} className="text-slate-500 shrink-0" /> : <ChevronRight size={13} className="text-slate-400 shrink-0" />}
            <Package size={12} className="text-slate-400 shrink-0" />
            {pr.productName}
          </span>
        </td>
        <td className="px-3 py-2 text-slate-500">{pr.sku || '—'}</td>
        <td className="px-3 py-2 font-mono text-slate-500">{pr.hsnCode || '—'}</td>
        <td className="px-3 py-2">
          <span className="inline-flex flex-wrap gap-1">
            {admins > 0 && <span className="rounded-full bg-indigo-50 px-2 py-0.5 text-[11px] font-semibold text-indigo-700">Admin × {admins}</span>}
            {sellers > 0 && <span className="rounded-full bg-orange-50 px-2 py-0.5 text-[11px] font-semibold text-orange-700">Seller × {sellers}</span>}
          </span>
        </td>
        <td className="px-3 py-2 text-right font-mono">{pr.purchaseCount}</td>
        <td className="px-3 py-2 text-right font-mono font-semibold">
          {pr.totalQuantity.toLocaleString('en-IN')}{pr.unit ? <span className="ml-1 text-[11px] font-normal text-slate-400">({pr.unit})</span> : null}
        </td>
        <td className="px-3 py-2 text-right font-mono">{pr.gstRate || '—'}</td>
        {[pr.cgst, pr.sgst, pr.igst].map((v, n) => <td key={n} className="px-3 py-2 text-right font-mono">{inr(v)}</td>)}
        <td className="px-3 py-2 text-right font-mono">{pr.gstRate ? inr(pr.gstAmount) : '—'}</td>
        <td className="px-3 py-2 text-right font-mono font-bold text-emerald-700">{inr(pr.totalAmount)}</td>
      </tr>
      {open && (
        <tr className="bg-slate-50/60">
          <td colSpan={12} className="px-3 pb-3 pt-1">
            <div className="overflow-x-auto rounded-lg border border-slate-200 bg-white">
              <table className="w-full text-[11.5px]">
                <thead><tr className="bg-slate-50 text-left text-slate-500"><th className="px-2.5 py-1.5 font-semibold">Date</th><th className="px-2.5 py-1.5 font-semibold">Bought by</th><th className="px-2.5 py-1.5 font-semibold">Supplier</th><th className="px-2.5 py-1.5 font-semibold">Bill no.</th><th className="px-2.5 py-1.5 font-semibold">Voucher</th><th className="px-2.5 py-1.5 font-semibold">HSN</th><th className="px-2.5 py-1.5 text-right font-semibold">Qty</th><th className="px-2.5 py-1.5 text-right font-semibold">GST rate</th><th className="px-2.5 py-1.5 text-right font-semibold">CGST</th><th className="px-2.5 py-1.5 text-right font-semibold">SGST</th><th className="px-2.5 py-1.5 text-right font-semibold">IGST</th><th className="px-2.5 py-1.5 text-right font-semibold">GST amt</th><th className="px-2.5 py-1.5 text-right font-semibold">Amount</th></tr></thead>
                <tbody className="divide-y divide-slate-100">
                  {entries.map((e) => (
                    <tr key={`${e.id}`}>
                      <td className="px-2.5 py-1.5 whitespace-nowrap">{e.date ? e.date.split('-').reverse().join('-') : '—'}</td>
                      <td className="px-2.5 py-1.5"><span className={`mr-1.5 rounded-full px-1.5 py-0.5 text-[10.5px] font-bold ${e.by === 'admin' ? 'bg-indigo-50 text-indigo-700' : 'bg-orange-50 text-orange-700'}`}>{e.by === 'admin' ? 'Admin' : 'Seller'}</span>{e.buyer}</td>
                      <td className="px-2.5 py-1.5">{e.supplier || '—'}</td>
                      <td className="px-2.5 py-1.5">{e.invoiceNo || '—'}</td>
                      <td className="px-2.5 py-1.5 font-mono text-slate-500">{e.purchaseId}</td>
                      <td className="px-2.5 py-1.5 font-mono">{e.hsnCode || '—'}</td>
                      <td className="px-2.5 py-1.5 text-right font-mono">{e.quantity.toLocaleString('en-IN')}</td>
                      <td className="px-2.5 py-1.5 text-right font-mono">{rateText(e.gstPercent)}</td>
                      {[e.cgst, e.sgst, e.igst].map((v, n) => <td key={n} className="px-2.5 py-1.5 text-right font-mono">{v == null ? '—' : inr(v)}</td>)}
                      <td className="px-2.5 py-1.5 text-right font-mono">{e.gstPercent == null ? '—' : inr(e.gst)}</td>
                      <td className="px-2.5 py-1.5 text-right font-mono font-semibold text-emerald-700">{inr(e.amount)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </td>
        </tr>
      )}
    </>
  );
}

export default function CategorizedPurchaseReport({ mode = 'admin', brandId = '' }) {
  const isSuper = mode === 'super_admin';
  const [source, setSource] = useState(isSuper ? 'all' : 'admin');
  const [filters, setFilters] = useState({
    from: '',
    to: '',
    purchaseHeadId: '',
    purchaseSubHeadId: '',
    search: '',
  });
  const [view, setView] = useState('hierarchy'); // 'hierarchy' | 'categories' | 'products'
  const [expandedHeads, setExpandedHeads] = useState({});
  const [expandedSubs, setExpandedSubs] = useState({});
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [exporting, setExporting] = useState(false);

  const params = useMemo(() => {
    const p = { source };
    if (isSuper && brandId) p.brandId = brandId;
    Object.entries(filters).forEach(([k, v]) => {
      if (v) p[k] = typeof v === 'string' ? v.trim() : v;
    });
    return p;
  }, [source, isSuper, brandId, filters]);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = isSuper
        ? await superAdminService.getCategorizedPurchaseReport(params)
        : await adminPurchaseService.categorizedReport(params);
      setData(res);
      if (res?.heads?.length) {
        setExpandedHeads((prev) => {
          const next = { ...prev };
          res.heads.slice(0, 5).forEach((h) => {
            if (next[h.headId] === undefined) next[h.headId] = true;
          });
          return next;
        });
      }
    } catch (e) {
      setError(e.message || 'Could not load purchase report.');
    } finally {
      setLoading(false);
    }
  }, [isSuper, params]);

  useEffect(() => {
    const t = setTimeout(load, filters.search ? 300 : 0);
    return () => clearTimeout(t);
  }, [load, filters.search]);

  const exportCsv = async () => {
    setExporting(true);
    setError('');
    try {
      const blob = isSuper
        ? await superAdminService.exportCategorizedPurchaseReport(params)
        : await adminPurchaseService.exportCategorizedReport(params);
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `purchase-category-report-${new Date().toISOString().slice(0, 10)}.csv`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (e) {
      setError(e.message || 'Could not export CSV.');
    } finally {
      setExporting(false);
    }
  };

  const exportPdf = () => {
    if (!data) return;
    const periodNote = [filters.from && `From ${filters.from}`, filters.to && `To ${filters.to}`].filter(Boolean).join(' ') || 'All dates';
    if (view === 'categories') {
      downloadTablePdf({
        title: 'Purchase Report — Category & Subcategory Summary',
        subtitle: `Source: ${source.toUpperCase()} | ${periodNote}. Recorded purchases only.`,
        columns: ['Purchase Head', 'Purchase Sub-Head', 'Purchases', 'Products', 'Total Quantity', 'Total Amount'],
        rows: (data.subHeads || []).map((s) => [
          s.headName,
          s.subHeadName,
          String(s.purchaseCount),
          String(s.productCount),
          String(s.totalQuantity),
          pdfMoney(s.totalAmount),
        ]),
        totals: [
          'Total',
          '',
          String(data.summary.purchaseCount),
          String(data.summary.productCount),
          String(data.summary.totalQuantity),
          pdfMoney(data.summary.totalAmount),
        ],
        numericColumns: [2, 3, 4, 5],
        filename: `purchase-heads-report-${new Date().toISOString().slice(0, 10)}.pdf`,
      });
      return;
    }

    downloadTablePdf({
      title: 'Purchase Report — Product-wise by Category',
      subtitle: `Source: ${source.toUpperCase()} | ${periodNote}. Recorded purchases only.`,
      columns: ['Purchase Head', 'Purchase Sub-Head', 'Product', 'SKU', 'HSN', 'Purchases', 'Qty Purchased', 'GST Rate', 'CGST', 'SGST', 'IGST', 'GST Amt', 'Total Amount'],
      rows: (data.products || []).map((p) => [
        p.headName,
        p.subHeadName,
        p.productName,
        p.sku || '-',
        p.hsnCode || '—',
        String(p.purchaseCount),
        `${p.totalQuantity}${p.unit ? ` ${p.unit}` : ''}`,
        p.gstRate || '—',
        pdfMoney(p.cgst),
        pdfMoney(p.sgst),
        pdfMoney(p.igst),
        p.gstRate ? pdfMoney(p.gstAmount) : '—',
        pdfMoney(p.totalAmount),
      ]),
      totals: [
        'Total',
        '',
        '',
        '',
        '',
        String(data.summary.purchaseCount),
        String(data.summary.totalQuantity),
        '',
        ...['cgst', 'sgst', 'igst', 'gstAmount'].map((k) => pdfMoney((data.products || []).reduce((t, p) => t + (p[k] || 0), 0))),
        pdfMoney(data.summary.totalAmount),
      ],
      numericColumns: [5, 6, 7, 8, 9, 10, 11, 12],
      filename: `purchase-products-report-${new Date().toISOString().slice(0, 10)}.pdf`,
    });
  };

  const s = data?.summary;
  const heads = data?.heads || [];
  const subHeads = data?.subHeads || [];
  const products = data?.products || [];

  const sourceOptions = isSuper
    ? [
        ['all', 'All Purchases (Admin + Seller)'],
        ['admin', 'Admin Store Purchases'],
        ['seller', 'Seller Purchases'],
      ]
    : [
        ['admin', 'My Store Purchases'],
        ['seller', 'Associated Seller Purchases'],
        ['all', 'Combined (My Store + Sellers)'],
      ];

  return (
    <div className="space-y-4" data-testid="categorized-purchase-report">
      <CaReportPanel brandId={isSuper ? brandId : ''} />
      <Card>
        <div className="space-y-3">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-6">
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-600">Purchase Source</label>
              <select
                data-testid="cpr-source"
                className={inputCls}
                value={source}
                onChange={(e) => setSource(e.target.value)}
              >
                {sourceOptions.map(([val, lbl]) => (
                  <option key={val} value={val}>
                    {lbl}
                  </option>
                ))}
              </select>
            </div>

            <PurchaseHeadSelector
              mode="filter"
              includeInactive
              includeUncategorized
              headId={filters.purchaseHeadId}
              subHeadId={filters.purchaseSubHeadId}
              selectClassName={inputCls}
              labelClassName="mb-1 block text-xs font-semibold text-slate-600"
              headTestId="cpr-head"
              subHeadTestId="cpr-subhead"
              onChange={({ purchaseHeadId, purchaseSubHeadId }) =>
                setFilters((f) => ({ ...f, purchaseHeadId, purchaseSubHeadId }))
              }
            />

            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-600">From</label>
              <input
                data-testid="cpr-from"
                type="date"
                className={inputCls}
                value={filters.from}
                onChange={(e) => setFilters((f) => ({ ...f, from: e.target.value }))}
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-600">To</label>
              <input
                data-testid="cpr-to"
                type="date"
                className={inputCls}
                value={filters.to}
                onChange={(e) => setFilters((f) => ({ ...f, to: e.target.value }))}
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-600">Search</label>
              <div className="relative">
                <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                <input
                  data-testid="cpr-search"
                  type="search"
                  placeholder="Product, SKU, head…"
                  className={`${inputCls} !pl-8`}
                  value={filters.search}
                  onChange={(e) => setFilters((f) => ({ ...f, search: e.target.value }))}
                />
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-slate-100">
            <div className="inline-flex rounded-xl border border-slate-200 bg-slate-50 p-1" role="tablist">
              {[
                ['hierarchy', 'Category → Product Drill-down'],
                ['categories', 'Head & Sub-Head Summary'],
                ['products', 'Product-wise Summary'],
              ].map(([k, l]) => (
                <button
                  key={k}
                  type="button"
                  role="tab"
                  aria-selected={view === k}
                  data-testid={`cpr-view-${k}`}
                  onClick={() => setView(k)}
                  className={`cursor-pointer rounded-lg border-0 px-3 py-1.5 text-xs font-bold transition ${
                    view === k ? 'bg-emerald-600 text-white shadow-xs' : 'bg-transparent text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {l}
                </button>
              ))}
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                data-testid="cpr-export-csv"
                disabled={exporting || loading || !products.length}
                onClick={exportCsv}
                className={`${btnGhost} !py-1.5 !px-3 !text-xs disabled:opacity-40`}
              >
                <Download size={13} className="inline mr-1" /> {exporting ? 'Exporting…' : 'Export CSV'}
              </button>
              <button
                type="button"
                data-testid="cpr-export-pdf"
                disabled={loading || !products.length}
                onClick={exportPdf}
                className={`${btnGhost} !py-1.5 !px-3 !text-xs disabled:opacity-40`}
              >
                <Download size={13} className="inline mr-1" /> Export PDF
              </button>
            </div>
          </div>
        </div>
      </Card>

      {error && <Notice type="error">{error}</Notice>}

      {loading ? (
        <Spinner />
      ) : (
        s && (
          <>
            <div className="grid grid-cols-2 gap-3 lg:grid-cols-5" data-testid="cpr-kpis">
              <Stat label="Total Purchase Amount" value={inr(s.totalAmount)} tone="green" />
              <Stat label="Total Qty Purchased" value={s.totalQuantity.toLocaleString('en-IN')} tone="blue" />
              <Stat label="Purchases Count" value={s.purchaseCount} />
              <Stat label="Purchase Heads / Subs" value={`${s.headCount} / ${s.subHeadCount}`} tone="violet" />
              <Stat label="Products Purchased" value={s.productCount} tone="amber" />
            </div>

            {view === 'hierarchy' && (
              <div className="space-y-3" data-testid="cpr-hierarchy">
                {heads.length === 0 ? (
                  <Card>
                    <Empty>No recorded purchases match the selected filters.</Empty>
                  </Card>
                ) : (
                  heads.map((h) => {
                    const hOpen = Boolean(expandedHeads[h.headId]);
                    return (
                      <div key={h.headId} className="rounded-2xl border border-slate-200 bg-white shadow-xs overflow-hidden">
                        <button
                          type="button"
                          onClick={() => setExpandedHeads((p) => ({ ...p, [h.headId]: !hOpen }))}
                          className="w-full flex flex-wrap items-center justify-between gap-3 px-4 py-3.5 bg-slate-50/80 border-0 border-b border-slate-100 cursor-pointer text-left"
                        >
                          <div className="flex items-center gap-2.5">
                            {hOpen ? <ChevronDown size={16} className="text-slate-500" /> : <ChevronRight size={16} className="text-slate-500" />}
                            <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-emerald-100 text-emerald-700">
                              <Layers size={14} />
                            </span>
                            <div>
                              <span className="text-sm font-extrabold text-slate-900">{h.headName}</span>
                              <div className="text-xs text-slate-500">
                                {h.subHeadCount} sub-head{h.subHeadCount === 1 ? '' : 's'} · {h.productCount} product{h.productCount === 1 ? '' : 's'} · {h.purchaseCount} purchase{h.purchaseCount === 1 ? '' : 's'}
                              </div>
                            </div>
                          </div>
                          <div className="flex items-center gap-5 text-right">
                            <div>
                              <div className="text-[11px] uppercase text-slate-400 font-semibold">Qty</div>
                              <div className="font-mono text-sm font-bold text-slate-800">{h.totalQuantity.toLocaleString('en-IN')}</div>
                            </div>
                            <div>
                              <div className="text-[11px] uppercase text-slate-400 font-semibold">Total Amount</div>
                              <div className="font-mono text-sm font-extrabold text-emerald-700">{inr(h.totalAmount)}</div>
                            </div>
                          </div>
                        </button>

                        {hOpen && (
                          <div className="p-3 sm:p-4 space-y-3">
                            {h.subHeads.map((sub) => {
                              const subKey = `${h.headId}::${sub.subHeadId}`;
                              const sOpen = expandedSubs[subKey] !== false;
                              return (
                                <div key={subKey} className="rounded-xl border border-slate-200/80 overflow-hidden">
                                  <button
                                    type="button"
                                    onClick={() => setExpandedSubs((p) => ({ ...p, [subKey]: !sOpen }))}
                                    className="w-full flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 bg-white hover:bg-slate-50 border-0 border-b border-slate-100 cursor-pointer text-left"
                                  >
                                    <div className="flex items-center gap-2">
                                      {sOpen ? <ChevronDown size={14} className="text-slate-400" /> : <ChevronRight size={14} className="text-slate-400" />}
                                      <Tag size={13} className="text-amber-600" />
                                      <span className="text-sm font-bold text-slate-800">{sub.subHeadName}</span>
                                      <span className="text-xs text-slate-400">
                                        ({sub.productCount} product{sub.productCount === 1 ? '' : 's'} · {sub.purchaseCount} purchase{sub.purchaseCount === 1 ? '' : 's'})
                                      </span>
                                    </div>
                                    <div className="flex items-center gap-4 text-xs font-mono">
                                      <span className="text-slate-600">Qty: <b>{sub.totalQuantity.toLocaleString('en-IN')}</b></span>
                                      <span className="font-bold text-slate-900">{inr(sub.totalAmount)}</span>
                                    </div>
                                  </button>

                                  {sOpen && (
                                    <div className="overflow-x-auto">
                                      <table className="w-full text-xs">
                                        <thead>
                                          <tr className="bg-slate-50 text-left uppercase tracking-wide text-slate-500">
                                            <th className="px-3 py-2 font-semibold">Product</th>
                                            <th className="px-3 py-2 font-semibold">SKU</th>
                                            <th className="px-3 py-2 font-semibold">HSN</th>
                                            <th className="px-3 py-2 font-semibold">Bought by</th>
                                            <th className="px-3 py-2 font-semibold text-right">Purchases</th>
                                            <th className="px-3 py-2 font-semibold text-right">Qty Purchased</th>
                                            <th className="px-3 py-2 font-semibold text-right">GST rate</th>
                                            <th className="px-3 py-2 font-semibold text-right">CGST</th>
                                            <th className="px-3 py-2 font-semibold text-right">SGST</th>
                                            <th className="px-3 py-2 font-semibold text-right">IGST</th>
                                            <th className="px-3 py-2 font-semibold text-right">GST amt</th>
                                            <th className="px-3 py-2 font-semibold text-right">Total Purchase Amount</th>
                                          </tr>
                                        </thead>
                                        <tbody className="divide-y divide-slate-100">
                                          {sub.products.map((pr) => (
                                            <ProductRow key={`${subKey}::${pr.productId || pr.productName}`} pr={pr} />
                                          ))}
                                        </tbody>
                                      </table>
                                    </div>
                                  )}
                                </div>
                              );
                            })}
                          </div>
                        )}
                      </div>
                    );
                  })
                )}
              </div>
            )}

            {view === 'categories' && (
              <div className="grid gap-4 lg:grid-cols-2" data-testid="cpr-categories">
                <Card title="Category-wise (Purchase Head) Totals">
                  {heads.length === 0 ? (
                    <Empty>No data in this range.</Empty>
                  ) : (
                    <div className="overflow-x-auto -mx-5 -my-5">
                      <table className="w-full text-sm">
                        <thead>
                          <tr className="bg-slate-50 text-left text-xs uppercase tracking-wide text-slate-500">
                            <th className="px-3 py-2.5 font-semibold">Purchase Head</th>
                            <th className="px-3 py-2.5 font-semibold text-right">Purchases</th>
                            <th className="px-3 py-2.5 font-semibold text-right">Products</th>
                            <th className="px-3 py-2.5 font-semibold text-right">Qty</th>
                            <th className="px-3 py-2.5 font-semibold text-right">Amount</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {heads.map((h) => (
                            <tr key={h.headId}>
                              <td className="px-3 py-2.5 font-bold text-slate-900">{h.headName}</td>
                              <td className="px-3 py-2.5 text-right font-mono">{h.purchaseCount}</td>
                              <td className="px-3 py-2.5 text-right font-mono">{h.productCount}</td>
                              <td className="px-3 py-2.5 text-right font-mono">{h.totalQuantity.toLocaleString('en-IN')}</td>
                              <td className="px-3 py-2.5 text-right font-mono font-bold text-emerald-700">{inr(h.totalAmount)}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </Card>

                <Card title="Subcategory-wise (Purchase Sub-Head) Totals">
                  {subHeads.length === 0 ? (
                    <Empty>No data in this range.</Empty>
                  ) : (
                    <div className="overflow-x-auto -mx-5 -my-5">
                      <table className="w-full text-sm">
                        <thead>
                          <tr className="bg-slate-50 text-left text-xs uppercase tracking-wide text-slate-500">
                            <th className="px-3 py-2.5 font-semibold">Sub-Head</th>
                            <th className="px-3 py-2.5 font-semibold">Head</th>
                            <th className="px-3 py-2.5 font-semibold text-right">Purchases</th>
                            <th className="px-3 py-2.5 font-semibold text-right">Qty</th>
                            <th className="px-3 py-2.5 font-semibold text-right">Amount</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {subHeads.map((sh) => (
                            <tr key={sh.key}>
                              <td className="px-3 py-2.5 font-bold text-slate-900">{sh.subHeadName}</td>
                              <td className="px-3 py-2.5 text-xs text-slate-500">{sh.headName}</td>
                              <td className="px-3 py-2.5 text-right font-mono">{sh.purchaseCount}</td>
                              <td className="px-3 py-2.5 text-right font-mono">{sh.totalQuantity.toLocaleString('en-IN')}</td>
                              <td className="px-3 py-2.5 text-right font-mono font-bold text-emerald-700">{inr(sh.totalAmount)}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </Card>
              </div>
            )}

            {view === 'products' && (
              <Card title="Product-wise Purchase Report" data-testid="cpr-products">
                {products.length === 0 ? (
                  <Empty>No products purchased in this range.</Empty>
                ) : (
                  <div className="overflow-x-auto -mx-5 -my-5">
                    <table className="w-full text-sm">
                      <thead>
                        <tr className="bg-slate-50 text-left text-xs uppercase tracking-wide text-slate-500">
                          <th className="px-3 py-2.5 font-semibold">Product</th>
                          <th className="px-3 py-2.5 font-semibold">SKU</th>
                          <th className="px-3 py-2.5 font-semibold">HSN</th>
                          <th className="px-3 py-2.5 font-semibold">Purchase Head</th>
                          <th className="px-3 py-2.5 font-semibold">Sub-Head</th>
                          <th className="px-3 py-2.5 font-semibold text-right">Purchases</th>
                          <th className="px-3 py-2.5 font-semibold text-right">Qty Purchased</th>
                          {source === 'all' && <th className="px-3 py-2.5 font-semibold text-right">Admin / Seller</th>}
                          <th className="px-3 py-2.5 font-semibold text-right">GST rate</th>
                          <th className="px-3 py-2.5 font-semibold text-right">CGST</th>
                          <th className="px-3 py-2.5 font-semibold text-right">SGST</th>
                          <th className="px-3 py-2.5 font-semibold text-right">IGST</th>
                          <th className="px-3 py-2.5 font-semibold text-right">GST amt</th>
                          <th className="px-3 py-2.5 font-semibold text-right">Total Amount</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {products.map((p) => (
                          <tr key={`${p.headId}::${p.subHeadId}::${p.productId || p.productName}`}>
                            <td className="px-3 py-2.5 font-semibold text-slate-900">{p.productName}</td>
                            <td className="px-3 py-2.5 text-xs text-slate-500">{p.sku || '—'}</td>
                            <td className="px-3 py-2.5 text-xs font-mono">{p.hsnCode || '—'}</td>
                            <td className="px-3 py-2.5 text-xs font-medium text-slate-700">{p.headName}</td>
                            <td className="px-3 py-2.5 text-xs text-slate-500">{p.subHeadName}</td>
                            <td className="px-3 py-2.5 text-right font-mono">{p.purchaseCount}</td>
                            <td className="px-3 py-2.5 text-right font-mono font-semibold">
                              {p.totalQuantity.toLocaleString('en-IN')}{p.unit ? ` ${p.unit}` : ''}
                            </td>
                            {source === 'all' && (
                              <td className="px-3 py-2.5 text-right text-xs text-slate-500 font-mono">
                                {p.adminQuantity} / {p.sellerQuantity}
                              </td>
                            )}
                            <td className="px-3 py-2.5 text-right font-mono">{p.gstRate || '—'}</td>
                            {[p.cgst, p.sgst, p.igst].map((v, n) => <td key={n} className="px-3 py-2.5 text-right font-mono">{inr(v)}</td>)}
                            <td className="px-3 py-2.5 text-right font-mono">{p.gstRate ? inr(p.gstAmount) : '—'}</td>
                            <td className="px-3 py-2.5 text-right font-mono font-bold text-emerald-700">{inr(p.totalAmount)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </Card>
            )}
          </>
        )
      )}
    </div>
  );
}
