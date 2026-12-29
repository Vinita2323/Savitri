import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  Building2,
  Calendar,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Clock3,
  CreditCard,
  Download,
  Eye,
  FileSpreadsheet,
  FileText,
  IndianRupee,
  KeyRound,
  Loader2,
  MapPin,
  Package,
  Phone,
  Printer,
  RefreshCw,
  RotateCcw,
  Search,
  ShoppingBag,
  Store,
  Truck,
  User,
  X,
  XCircle,
} from 'lucide-react';
import { adminService } from '../services/authService';
import { getImageUrl, handleImageError } from '../utils/imageUtils';
import { selectedVariantRows, variantSummary } from '../utils/variantLabel';

const formatINR = (val) =>
  new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(Number(val) || 0);

const formatWhen = (iso) => {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
};

const dayKey = (date) => {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
};

const csvCell = (value) => `"${String(value ?? '').replace(/"/g, '""')}"`;

const statusBadgeCls = (status) => {
  const s = String(status || '').toLowerCase();
  if (s === 'delivered' || s === 'settled' || s === 'refund completed') {
    return 'bg-emerald-50 text-emerald-700 border-emerald-200';
  }
  if (s.includes('cancel') || s.includes('reject') || s === 'failed') {
    return 'bg-rose-50 text-rose-700 border-rose-200';
  }
  if (s.includes('return') || s.includes('refund')) {
    return 'bg-purple-50 text-purple-700 border-purple-200';
  }
  if (s.includes('out for delivery') || s.includes('pickup') || s.includes('packed') || s.includes('processing')) {
    return 'bg-sky-50 text-sky-700 border-sky-200';
  }
  if (s.includes('accept')) {
    return 'bg-teal-50 text-teal-700 border-teal-200';
  }
  return 'bg-amber-50 text-amber-800 border-amber-200';
};

const paymentLabel = (order) => {
  const method = String(order?.paymentMethod || 'COD').toUpperCase();
  const status = String(order?.paymentStatus || 'Pending');
  const delivered = String(order?.orderStatus || '') === 'Delivered';
  const isCod = method === 'COD' || method.includes('CASH');
  if (isCod) {
    if (delivered || status === 'Paid') return { method, text: 'Paid', cls: 'text-emerald-700' };
    return { method, text: 'Collect on delivery', cls: 'text-amber-700' };
  }
  if (status === 'Paid') return { method, text: 'Paid', cls: 'text-emerald-700' };
  if (status === 'Failed') return { method, text: 'Failed', cls: 'text-rose-700' };
  return { method, text: status || 'Pending', cls: 'text-amber-700' };
};

const EMPTY_FILTERS = {
  search: '',
  filterBrandId: 'ALL',
  sellerId: 'ALL',
  status: 'ALL',
  paymentMethod: 'ALL',
  paymentStatus: 'ALL',
  preset: 'ALL',
  startDate: '',
  endDate: '',
};

const inputCls =
  'w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-800 outline-none focus:border-[#ff7526] focus:bg-white transition-colors';

const escapeHtml = (s) =>
  String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

/** Opens a clean printable order summary window (works as Print / Save as PDF). */
const printOrderSummary = (order) => {
  const win = window.open('', '_blank', 'width=860,height=720');
  if (!win) return;
  const addr = order.shippingAddress || {};
  const addressStr = [addr.addressLine1, addr.addressLine2, addr.landmark, addr.city, addr.state, addr.pincode]
    .filter(Boolean)
    .join(', ');
  const itemRows = (order.items || [])
    .map((it) => {
      const variant = variantSummary(it);
      return `<tr>
        <td>${escapeHtml(it.name)}${it.sku ? `<div style="color:#64748b;font-size:11px">SKU: ${escapeHtml(it.sku)}</div>` : ''}${variant ? `<div style="color:#64748b;font-size:11px">${escapeHtml(variant)}</div>` : ''}</td>
        <td>${escapeHtml(it.sellerStoreName)}<div style="color:#64748b;font-size:11px">${escapeHtml(it.brandName)}</div></td>
        <td style="text-align:right">${it.quantity}</td>
        <td style="text-align:right">${escapeHtml(formatINR(it.price))}</td>
        <td style="text-align:right;font-weight:600">${escapeHtml(formatINR(it.lineTotal))}</td>
      </tr>`;
    })
    .join('');

  win.document.write(`<!doctype html><html><head><title>Order ${escapeHtml(order.orderId)}</title>
    <style>
      body{font-family:system-ui,-apple-system,Segoe UI,Roboto,sans-serif;color:#0f172a;padding:28px;margin:0}
      h1{font-size:20px;margin:0 0 4px}
      .muted{color:#64748b;font-size:12px}
      .grid{display:grid;grid-template-columns:1fr 1fr;gap:16px;margin:18px 0}
      .card{border:1px solid #e2e8f0;border-radius:10px;padding:12px}
      table{width:100%;border-collapse:collapse;margin-top:12px;font-size:13px}
      th,td{border-bottom:1px solid #e2e8f0;padding:8px;text-align:left;vertical-align:top}
      th{background:#f8fafc;font-size:11px;text-transform:uppercase;color:#475569}
      .totals{max-width:300px;margin:16px 0 0 auto;font-size:13px}
      .totals div{display:flex;justify-content:space-between;padding:4px 0}
      .grand{border-top:2px solid #0f172a;margin-top:6px;padding-top:6px;font-weight:700;font-size:15px}
      @media print{button{display:none}}
    </style></head><body>
    <div style="display:flex;justify-content:space-between;align-items:flex-start;border-bottom:2px solid #0f172a;padding-bottom:12px">
      <div>
        <h1>Order Summary — ${escapeHtml(order.orderId)}</h1>
        <div class="muted">Placed on ${escapeHtml(formatWhen(order.createdAt))} · Source: ${escapeHtml(order.orderSource)}</div>
      </div>
      <div style="text-align:right">
        <div style="font-weight:700">${escapeHtml(order.orderStatus)}</div>
        <div class="muted">${escapeHtml(order.paymentMethod)} · ${escapeHtml(order.paymentStatus)}</div>
      </div>
    </div>
    <div class="grid">
      <div class="card">
        <div class="muted" style="font-weight:700;text-transform:uppercase;margin-bottom:6px">Customer</div>
        <div style="font-weight:600">${escapeHtml(order.customer?.name)}</div>
        <div class="muted">${escapeHtml(order.customer?.phone)} ${order.customer?.email ? `· ${escapeHtml(order.customer.email)}` : ''}</div>
        <div style="font-size:12px;margin-top:6px">${escapeHtml(addressStr || '—')}</div>
      </div>
      <div class="card">
        <div class="muted" style="font-weight:700;text-transform:uppercase;margin-bottom:6px">Brand &amp; Seller(s)</div>
        <div><strong>Brand:</strong> ${escapeHtml((order.brands || []).map((b) => b.name).join(', ') || order.primaryBrandName)}</div>
        <div style="margin-top:4px"><strong>Seller Store:</strong> ${escapeHtml((order.sellers || []).map((s) => s.storeName).join(', ') || order.primarySellerName)}</div>
        ${order.captain?.name ? `<div style="margin-top:4px"><strong>Captain:</strong> ${escapeHtml(order.captain.name)} (${escapeHtml(order.captain.phone || '—')})</div>` : ''}
      </div>
    </div>
    <table><thead><tr><th>Product</th><th>Seller / Brand</th><th style="text-align:right">Qty</th><th style="text-align:right">Price</th><th style="text-align:right">Total</th></tr></thead><tbody>${itemRows}</tbody></table>
    <div class="totals">
      <div><span>Items Total</span><span>${escapeHtml(formatINR(order.pricing?.itemsTotal))}</span></div>
      <div><span>Shipping</span><span>${escapeHtml(formatINR(order.pricing?.shippingFee))}</span></div>
      ${order.pricing?.codCharge > 0 ? `<div><span>COD Charge</span><span>${escapeHtml(formatINR(order.pricing.codCharge))}</span></div>` : ''}
      ${order.pricing?.gst > 0 ? `<div><span>GST</span><span>${escapeHtml(formatINR(order.pricing.gst))}</span></div>` : ''}
      ${order.pricing?.discount > 0 ? `<div><span>Discount</span><span>−${escapeHtml(formatINR(order.pricing.discount))}</span></div>` : ''}
      <div class="grand"><span>Grand Total</span><span>${escapeHtml(formatINR(order.pricing?.grandTotal))}</span></div>
    </div>
    <div style="margin-top:20px;text-align:center"><button onclick="window.print()" style="padding:8px 20px;background:#1A2E0A;color:#fff;border:none;border-radius:8px;cursor:pointer">Print / Save PDF</button></div>
  </body></html>`);
  win.document.close();
};

const OrderDetailsModal = ({ order, onClose }) => {
  const [proofUrl, setProofUrl] = useState('');

  useEffect(() => {
    const onKey = (e) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const addr = order.shippingAddress || {};
  const pay = paymentLabel(order);
  const timelineSteps = [
    { label: 'Order Placed', at: order.timeline?.placedAt, done: Boolean(order.timeline?.placedAt) },
    { label: 'Seller Accepted', at: order.timeline?.acceptedAt, done: Boolean(order.timeline?.acceptedAt) },
    { label: 'Captain Assigned', at: order.timeline?.captainAssignedAt, done: Boolean(order.timeline?.captainAssignedAt) },
    { label: 'Picked Up', at: order.timeline?.captainPickedUpAt, done: Boolean(order.timeline?.captainPickedUpAt) },
    { label: 'Delivered', at: order.timeline?.captainDeliveredAt, done: order.orderStatus === 'Delivered' || Boolean(order.timeline?.captainDeliveredAt) },
  ];
  if (order.timeline?.rejectedAt) {
    timelineSteps.push({ label: 'Rejected', at: order.timeline.rejectedAt, done: true, warn: true });
  }
  if (order.orderStatus === 'Cancelled') {
    timelineSteps.push({ label: 'Cancelled', at: order.updatedAt, done: true, warn: true });
  }
  if (order.timeline?.returnedAt || order.returnStatus) {
    timelineSteps.push({ label: `Return (${order.returnStatus || 'Requested'})`, at: order.timeline?.returnedAt, done: true, warn: true });
  }
  if (order.timeline?.refundedAt || order.refundStatus) {
    timelineSteps.push({ label: `Refund (${order.refundStatus || 'Initiated'})`, at: order.timeline?.refundedAt, done: true });
  }

  return (
    <div
      className="fixed inset-0 z-[90] flex items-center justify-center bg-slate-900/55 p-3 backdrop-blur-[1px]"
      role="dialog"
      aria-label={`Order details for ${order.orderId}`}
      onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}
    >
      <div className="flex max-h-[92vh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl bg-white shadow-2xl">
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 bg-slate-50/80 px-5 py-4">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#ff7526]/10 text-[#ff7526]">
              <Package size={20} />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="m-0 font-mono text-lg font-bold text-slate-900">{order.orderId}</h2>
                <span className={`inline-block rounded-full border px-2.5 py-0.5 text-xs font-semibold ${statusBadgeCls(order.orderStatus)}`}>
                  {order.orderStatus}
                </span>
                <span className="rounded-md border border-slate-200 bg-white px-2 py-0.5 text-[11px] font-medium text-slate-600">
                  {order.orderSource}
                </span>
              </div>
              <p className="m-0 mt-0.5 flex items-center gap-1.5 text-xs text-slate-500">
                <Calendar size={12} /> {formatWhen(order.createdAt)}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => printOrderSummary(order)}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100"
            >
              <Printer size={14} /> Print / Download
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close"
              className="cursor-pointer rounded-xl border border-slate-200 bg-white p-2 text-slate-500 hover:bg-slate-100"
            >
              <X size={16} />
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 space-y-5 overflow-y-auto p-5 text-sm">
          {/* Customer + Brand/Seller Info */}
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <div className="space-y-2 rounded-xl border border-slate-200 bg-slate-50/50 p-4">
              <p className="m-0 flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-slate-500">
                <User size={13} /> Customer Information
              </p>
              <p className="m-0 text-sm font-bold text-slate-900">{order.customer?.name || 'Customer'}</p>
              <div className="space-y-1 text-xs text-slate-600">
                {order.customer?.phone && (
                  <p className="m-0 flex items-center gap-1.5"><Phone size={12} className="text-slate-400" /> {order.customer.phone}</p>
                )}
                {order.customer?.email && (
                  <p className="m-0 break-all text-slate-500">{order.customer.email}</p>
                )}
                <p className="m-0 flex items-start gap-1.5 pt-1">
                  <MapPin size={12} className="mt-0.5 shrink-0 text-slate-400" />
                  <span>
                    {[addr.addressLine1, addr.addressLine2, addr.landmark, addr.city, addr.state, addr.pincode]
                      .filter(Boolean)
                      .join(', ') || 'No address recorded'}
                    {addr.addressType ? ` (${addr.addressType})` : ''}
                  </span>
                </p>
                {(order.deliverySlot?.date || order.deliverySlot?.time) && (
                  <p className="m-0 pt-1 text-slate-500">
                    <strong>Delivery slot:</strong> {[order.deliverySlot.date, order.deliverySlot.time].filter(Boolean).join(' · ')}
                  </p>
                )}
                {order.deliveryInstructions && (
                  <p className="m-0 rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-1.5 text-amber-900">
                    <strong>Note:</strong> {order.deliveryInstructions}
                  </p>
                )}
              </div>
            </div>

            <div className="space-y-2.5 rounded-xl border border-slate-200 bg-slate-50/50 p-4">
              <p className="m-0 flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-slate-500">
                <Building2 size={13} /> Brand &amp; Payment Summary
              </p>
              <div className="space-y-1.5 text-xs">
                <div className="flex items-start justify-between gap-2">
                  <span className="text-slate-500">Owning Brand(s)</span>
                  <span className="text-right font-semibold text-[#1A2E0A]">
                    {(order.brands || []).length > 0
                      ? order.brands.map((b) => b.name).join(', ')
                      : order.primaryBrandName}
                  </span>
                </div>
                <div className="flex items-start justify-between gap-2">
                  <span className="text-slate-500">Seller Store(s)</span>
                  <span className="text-right font-semibold text-slate-900">
                    {(order.sellers || []).length > 0
                      ? order.sellers.map((s) => s.storeName).join(', ')
                      : order.primarySellerName}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-2 border-t border-slate-200/70 pt-1.5">
                  <span className="text-slate-500">Payment Method</span>
                  <span className="inline-flex items-center gap-1 font-semibold text-slate-800">
                    <CreditCard size={12} /> {pay.method}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-slate-500">Payment Status</span>
                  <span className={`font-semibold ${pay.cls}`}>{pay.text}</span>
                </div>
                {order.razorpay?.paymentId && (
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-slate-500">Gateway Ref</span>
                    <span className="font-mono text-[11px] text-slate-600">{order.razorpay.paymentId}</span>
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* Itemized Products */}
          <div className="space-y-2.5">
            <p className="m-0 flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-slate-500">
              <ShoppingBag size={13} /> Purchased Products ({order.items?.length || 0} items · {order.totalQuantity || 0} qty)
            </p>
            <div className="divide-y divide-slate-100 overflow-hidden rounded-xl border border-slate-200">
              {(order.items || []).map((item, idx) => {
                const variantRows = selectedVariantRows(item);
                return (
                  <div key={`${item.productId || item.name}-${idx}`} className="flex flex-wrap items-start gap-3 bg-white p-3.5 sm:flex-nowrap">
                    <img
                      src={getImageUrl(item.image)}
                      alt={item.name}
                      onError={handleImageError}
                      className="h-14 w-14 shrink-0 rounded-lg border border-slate-200 bg-slate-50 object-cover"
                    />
                    <div className="min-w-0 flex-1 space-y-0.5">
                      <p className="m-0 text-sm font-bold text-slate-900">{item.name}</p>
                      <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[11px] text-slate-500">
                        {item.sku && <span>SKU: <strong className="font-mono text-slate-700">{item.sku}</strong></span>}
                        <span className="inline-flex items-center gap-1">
                          <Store size={11} /> {item.sellerStoreName}
                        </span>
                        <span className="text-emerald-700">Brand: {item.brandName}</span>
                      </div>
                      {variantRows.length > 0 && (
                        <div className="flex flex-wrap gap-1.5 pt-1">
                          {variantRows.map((row) => (
                            <span
                              key={`${row.name}:${row.value}`}
                              className="rounded border border-orange-200 bg-orange-50 px-1.5 py-0.5 text-[11px] font-medium text-orange-800"
                            >
                              {row.name}: <strong>{row.value}</strong>
                            </span>
                          ))}
                        </div>
                      )}
                      {variantRows.length === 0 && item.variantTitle && (
                        <p className="m-0 text-[11px] font-medium text-orange-700">{item.variantTitle}</p>
                      )}
                    </div>
                    <div className="w-full shrink-0 text-right sm:w-auto">
                      <p className="m-0 font-mono text-sm font-bold text-slate-900">{formatINR(item.lineTotal)}</p>
                      <p className="m-0 text-xs text-slate-500">{formatINR(item.price)} × {item.quantity}</p>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Price Breakdown + Delivery / Captain */}
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <div className="rounded-xl border border-slate-200 bg-slate-50/50 p-4">
              <p className="m-0 mb-2.5 flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-slate-500">
                <IndianRupee size={13} /> Price Breakdown
              </p>
              <div className="space-y-1.5 text-xs">
                <div className="flex justify-between">
                  <span className="text-slate-600">Items Total</span>
                  <span className="font-mono text-slate-900">{formatINR(order.pricing?.itemsTotal)}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-600">Shipping Charges</span>
                  <span className="font-mono text-slate-900">{formatINR(order.pricing?.shippingFee)}</span>
                </div>
                {order.pricing?.codCharge > 0 && (
                  <div className="flex justify-between">
                    <span className="text-slate-600">COD Charges</span>
                    <span className="font-mono text-slate-900">{formatINR(order.pricing.codCharge)}</span>
                  </div>
                )}
                {order.pricing?.gst > 0 && (
                  <div className="flex justify-between">
                    <span className="text-slate-600">GST / Tax</span>
                    <span className="font-mono text-slate-900">{formatINR(order.pricing.gst)}</span>
                  </div>
                )}
                {order.pricing?.discount > 0 && (
                  <div className="flex justify-between text-emerald-700">
                    <span>Discount</span>
                    <span className="font-mono">−{formatINR(order.pricing.discount)}</span>
                  </div>
                )}
                <div className="flex justify-between border-t border-slate-200 pt-2 text-sm font-bold text-[#1A2E0A]">
                  <span>Grand Total</span>
                  <span className="font-mono">{formatINR(order.pricing?.grandTotal)}</span>
                </div>
              </div>
            </div>

            <div className="rounded-xl border border-slate-200 bg-slate-50/50 p-4">
              <p className="m-0 mb-2.5 flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-slate-500">
                <Truck size={13} /> Delivery &amp; Captain Details
              </p>
              {order.captain ? (
                <div className="space-y-1.5 text-xs">
                  <div className="flex justify-between"><span className="text-slate-500">Captain Name</span><span className="font-semibold text-slate-900">{order.captain.name || '—'}</span></div>
                  <div className="flex justify-between"><span className="text-slate-500">Phone</span><span className="font-mono text-slate-800">{order.captain.phone || '—'}</span></div>
                  <div className="flex justify-between"><span className="text-slate-500">Vehicle</span><span className="text-slate-800">{order.captain.vehicleType || '—'}</span></div>
                  <div className="flex justify-between"><span className="text-slate-500">Captain Status</span><span className="font-semibold text-slate-800">{order.captain.status || 'Assigned'}</span></div>
                </div>
              ) : (
                <p className="m-0 text-xs text-slate-500">No delivery captain assigned yet.</p>
              )}
              {order.proofOfDeliveryUrl && (
                <button
                  type="button"
                  onClick={() => setProofUrl(getImageUrl(order.proofOfDeliveryUrl))}
                  className="mt-3 inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-emerald-800 hover:bg-emerald-100"
                >
                  <Eye size={13} /> View delivery proof
                </button>
              )}
            </div>
          </div>

          {/* Seller Fulfillment & Settlement Breakdown */}
          {order.sellers?.length > 0 && (
            <div className="space-y-2.5">
              <p className="m-0 flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-slate-500">
                <Store size={13} /> Seller Fulfillment &amp; Settlement ({order.sellers.length})
              </p>
              <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                {order.sellers.map((s, idx) => (
                  <div key={`${s.sellerId || s.storeName}-${idx}`} className="space-y-2 rounded-xl border border-slate-200 bg-white p-4">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="m-0 truncate text-sm font-bold text-slate-900">{s.storeName}</p>
                        <p className="m-0 text-[11px] text-slate-500">
                          Brand: <strong className="text-[#1A2E0A]">{s.brandName}</strong>
                          {s.sellerId ? ` · ID: ${s.sellerId}` : ''}
                        </p>
                      </div>
                      <span className={`shrink-0 rounded-full border px-2 py-0.5 text-[11px] font-semibold ${statusBadgeCls(s.status)}`}>
                        {s.status}
                      </span>
                    </div>

                    <div className="grid grid-cols-2 gap-x-3 gap-y-1 border-t border-slate-100 pt-2 text-xs">
                      <span className="text-slate-500">Seller Order Value</span>
                      <span className="text-right font-mono text-slate-900">{formatINR(s.totalAmount)}</span>
                      <span className="text-slate-500">Commission ({s.commissionRate}%)</span>
                      <span className="text-right font-mono text-rose-700">−{formatINR(s.commissionAmount)}</span>
                      <span className="font-semibold text-slate-700">Net Seller Payable</span>
                      <span className="text-right font-mono font-bold text-emerald-700">{formatINR(s.netSellerAmount)}</span>
                      <span className="text-slate-500">Settlement Status</span>
                      <span className="text-right font-semibold text-slate-800">{s.settlementStatus}</span>
                    </div>

                    {s.pickupOtp && (
                      <div className="flex items-center justify-between rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-1.5 text-xs">
                        <span className="inline-flex items-center gap-1 font-medium text-amber-900">
                          <KeyRound size={12} /> Pickup OTP: <strong className="font-mono text-[#ff7526]">{s.pickupOtp}</strong>
                        </span>
                        <span className={`font-semibold ${s.pickupOtpVerified ? 'text-emerald-700' : 'text-amber-700'}`}>
                          {s.pickupOtpVerified ? 'Verified ✓' : 'Pending'}
                        </span>
                      </div>
                    )}

                    {s.rejectionReason && (
                      <p className="m-0 rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1.5 text-xs text-rose-700">
                        <strong>Rejection reason:</strong> {s.rejectionReason}
                      </p>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Timeline */}
          <div className="space-y-2">
            <p className="m-0 flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-slate-500">
              <Clock3 size={13} /> Order Timeline
            </p>
            <div className="flex flex-wrap gap-2">
              {timelineSteps.map((step, i) => (
                <div
                  key={`${step.label}-${i}`}
                  className={`rounded-xl border px-3 py-2 text-xs ${
                    step.warn
                      ? 'border-rose-200 bg-rose-50 text-rose-800'
                      : step.done
                        ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
                        : 'border-slate-200 bg-slate-50 text-slate-400'
                  }`}
                >
                  <p className="m-0 font-semibold">{step.label}</p>
                  <p className="m-0 mt-0.5 font-mono text-[11px] opacity-80">{step.at ? formatWhen(step.at) : 'Pending'}</p>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>

      {proofUrl && (
        <div
          className="fixed inset-0 z-[100] flex items-center justify-center bg-slate-900/75 p-4"
          onClick={() => setProofUrl('')}
        >
          <div className="relative max-h-[90vh] max-w-2xl rounded-2xl bg-white p-2 shadow-2xl" onClick={(e) => e.stopPropagation()}>
            <button
              type="button"
              onClick={() => setProofUrl('')}
              className="absolute -right-2 -top-2 cursor-pointer rounded-full border-none bg-slate-900 p-1.5 text-white"
            >
              <X size={14} />
            </button>
            <img src={proofUrl} alt="Delivery proof" className="max-h-[82vh] max-w-full rounded-xl object-contain" />
          </div>
        </div>
      )}
    </div>
  );
};

/**
 * Shared read-only "All Customer Orders" view for Admin and Super Admin.
 * - Super Admin passes `brandKey={selectedBrandId}` and `isAllBrands={selectedBrandId === 'ALL'}`
 * - Admin passes `brandKey={adminBrandKey}` (backend enforces authorized brand strictly)
 */
export default function AllOrdersView({
  brandKey = 'ALL',
  brandLabel = '',
  showBrandFilter = false,
  headerSlot = null,
}) {
  const [filters, setFilters] = useState(EMPTY_FILTERS);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(25);
  const [showExportMenu, setShowExportMenu] = useState(false);

  const [orders, setOrders] = useState([]);
  const [summary, setSummary] = useState(null);
  const [availableBrands, setAvailableBrands] = useState([]);
  const [availableSellers, setAvailableSellers] = useState([]);
  const [total, setTotal] = useState(0);
  const [pages, setPages] = useState(1);
  const [scopeInfo, setScopeInfo] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [reload, setReload] = useState(0);
  const [selectedOrder, setSelectedOrder] = useState(null);

  // Reset filters when global brand scope switches
  useEffect(() => {
    setFilters(EMPTY_FILTERS);
    setPage(1);
    setOrders([]);
    setSummary(null);
    setError('');
  }, [brandKey]);

  const setFilter = (key, value) => {
    setFilters((prev) => {
      const next = { ...prev, [key]: value };
      if (key === 'filterBrandId') next.sellerId = 'ALL';
      return next;
    });
    setPage(1);
  };

  const applyPreset = (preset) => {
    if (preset === 'ALL') {
      setFilters((prev) => ({ ...prev, preset: 'ALL', startDate: '', endDate: '' }));
      setPage(1);
      return;
    }
    const today = new Date();
    const start = new Date(today);
    if (preset === '7d') start.setDate(today.getDate() - 6);
    else if (preset === '30d') start.setDate(today.getDate() - 29);
    setFilters((prev) => ({ ...prev, preset, startDate: dayKey(start), endDate: dayKey(today) }));
    setPage(1);
  };

  const fetchOrders = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const params = {
        page,
        limit: pageSize,
        search: filters.search.trim() || undefined,
        filterBrandId: showBrandFilter && filters.filterBrandId !== 'ALL' ? filters.filterBrandId : undefined,
        sellerId: filters.sellerId !== 'ALL' ? filters.sellerId : undefined,
        status: filters.status !== 'ALL' ? filters.status : undefined,
        paymentMethod: filters.paymentMethod !== 'ALL' ? filters.paymentMethod : undefined,
        paymentStatus: filters.paymentStatus !== 'ALL' ? filters.paymentStatus : undefined,
        startDate: filters.startDate || undefined,
        endDate: filters.endDate || undefined,
      };
      const res = await adminService.getOrdersOverview(params);
      if (!res?.success) throw new Error(res?.message || 'Could not load orders.');
      setOrders(res.orders || []);
      setSummary(res.summary || null);
      setAvailableBrands(res.filters?.brands || []);
      setAvailableSellers(res.filters?.sellers || []);
      setTotal(res.total || 0);
      setPages(res.pages || 1);
      setScopeInfo(res.scope || null);
    } catch (err) {
      setOrders([]);
      setSummary(null);
      setError(err?.response?.data?.message || err?.message || 'Could not load orders.');
    } finally {
      setLoading(false);
    }
  }, [page, pageSize, filters, showBrandFilter, brandKey, reload]);

  useEffect(() => {
    const timer = setTimeout(fetchOrders, filters.search ? 300 : 0);
    return () => clearTimeout(timer);
  }, [fetchOrders, filters.search]);

  const filteredSellerOptions = useMemo(() => {
    if (!showBrandFilter || filters.filterBrandId === 'ALL') return availableSellers;
    return availableSellers.filter((s) => s.brandId === filters.filterBrandId);
  }, [availableSellers, filters.filterBrandId, showBrandFilter]);

  const exportCsv = () => {
    setShowExportMenu(false);
    if (!orders.length) return;
    const headers = [
      'Brand',
      'Order ID',
      'Customer Name',
      'Customer Phone',
      'Seller Store',
      'Products',
      'Location',
      'Date & Time',
      'Amount',
      'Payment Method',
      'Payment Status',
      'Order Status',
      'Seller Status',
      'Commission',
      'Net Seller Payable',
    ];
    const lines = orders.map((o) => {
      const productText = (o.items || [])
        .map((it) => {
          const v = variantSummary(it);
          return `${it.name}${it.sku ? ` [${it.sku}]` : ''}${v ? ` (${v})` : ''} x${it.quantity}`;
        })
        .join('; ');
      return [
        (o.brands || []).map((b) => b.name).join(' / ') || o.primaryBrandName,
        o.orderId,
        o.customer?.name || 'Customer',
        o.customer?.phone || '',
        (o.sellers || []).map((s) => s.storeName).join(' / ') || o.primarySellerName,
        productText,
        [o.shippingAddress?.city, o.shippingAddress?.state].filter(Boolean).join(', '),
        formatWhen(o.createdAt),
        Number(o.pricing?.grandTotal || 0).toFixed(2),
        o.paymentMethod,
        o.paymentStatus,
        o.orderStatus,
        o.sellerStatus,
        Number(o.commission?.amount || 0).toFixed(2),
        Number(o.commission?.sellerPayable || 0).toFixed(2),
      ].map(csvCell).join(',');
    });
    const csv = [headers.map(csvCell).join(','), ...lines].join('\n');
    const blob = new Blob([`\uFEFF${csv}`], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `all-customer-orders-${dayKey(new Date())}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const kpis = [
    { label: 'Total Orders', value: summary?.totalOrders ?? '—', icon: ShoppingBag, cls: 'bg-slate-100 text-slate-700' },
    { label: 'Pending / Active', value: summary?.pendingActiveOrders ?? '—', icon: Clock3, cls: 'bg-amber-50 text-amber-700' },
    { label: 'Delivered', value: summary?.deliveredOrders ?? '—', icon: CheckCircle2, cls: 'bg-emerald-50 text-emerald-700' },
    { label: 'Cancelled / Returned', value: summary?.cancelledReturnedOrders ?? '—', icon: XCircle, cls: 'bg-rose-50 text-rose-700' },
    { label: 'Total Order Value', value: summary ? formatINR(summary.totalOrderValue) : '—', icon: IndianRupee, cls: 'bg-orange-50 text-[#ff7526]', mono: true },
  ];

  const activeScopeName = brandLabel || scopeInfo?.brandName || (brandKey === 'ALL' ? 'All Brands' : brandKey);
  const safePage = Math.min(page, pages);

  return (
    <div className="space-y-4 font-sans text-slate-800">
      {headerSlot}

      {/* Top banner when no custom header slot is passed */}
      {!headerSlot && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white px-5 py-4 shadow-xs">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#ff7526]/10 text-[#ff7526]">
              <ShoppingBag size={20} />
            </div>
            <div>
              <h1 className="m-0 text-lg font-bold text-slate-900">All Customer Orders</h1>
              <p className="m-0 text-xs text-slate-500">
                Complete read-only view of customer purchases for <strong className="text-[#1A2E0A]">{activeScopeName}</strong>
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setReload((n) => n + 1)}
            disabled={loading}
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
          >
            <RefreshCw size={14} className={loading ? 'animate-spin' : ''} /> Refresh
          </button>
        </div>
      )}

      {/* KPI Cards */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
        {kpis.map((k) => {
          const Icon = k.icon;
          return (
            <div key={k.label} className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-xs">
              <div className="flex items-center justify-between gap-2">
                <p className="m-0 text-[11px] font-semibold uppercase tracking-wide text-slate-500">{k.label}</p>
                <span className={`flex h-8 w-8 items-center justify-center rounded-lg ${k.cls}`}>
                  <Icon size={15} />
                </span>
              </div>
              <p className={`m-0 mt-2 text-xl font-bold text-slate-900 ${k.mono ? 'font-mono' : ''}`}>{k.value}</p>
              <p className="m-0 mt-0.5 truncate text-[11px] text-slate-400">{activeScopeName}</p>
            </div>
          );
        })}
      </div>

      {/* Filters */}
      <div className="space-y-3 rounded-2xl border border-slate-200/80 bg-white p-4 shadow-xs">
        <div className={`grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-4 ${showBrandFilter ? 'xl:grid-cols-8' : 'xl:grid-cols-7'}`}>
          <div className="relative sm:col-span-2 lg:col-span-2">
            <Search size={14} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              type="search"
              value={filters.search}
              onChange={(e) => setFilter('search', e.target.value)}
              placeholder="Order ID, customer, phone, product, SKU, seller..."
              className={`${inputCls} pl-8`}
            />
          </div>

          {showBrandFilter && (
            <select
              value={filters.filterBrandId}
              onChange={(e) => setFilter('filterBrandId', e.target.value)}
              aria-label="Filter by brand"
              className={inputCls}
            >
              <option value="ALL">All Brands</option>
              {availableBrands.map((b) => (
                <option key={b.brandId} value={b.brandId}>{b.name}</option>
              ))}
            </select>
          )}

          <select
            value={filters.sellerId}
            onChange={(e) => setFilter('sellerId', e.target.value)}
            aria-label="Filter by seller store"
            className={inputCls}
          >
            <option value="ALL">All Seller Stores</option>
            {filteredSellerOptions.map((s) => (
              <option key={s._id} value={s._id}>{s.businessName}</option>
            ))}
          </select>

          <select
            value={filters.status}
            onChange={(e) => setFilter('status', e.target.value)}
            aria-label="Filter by order status"
            className={inputCls}
          >
            <option value="ALL">All Statuses</option>
            <option value="PENDING_ACTIVE">Pending / Active</option>
            <option value="Placed">Placed</option>
            <option value="Accepted">Accepted</option>
            <option value="Processing">Processing</option>
            <option value="Packed">Packed</option>
            <option value="Out for Delivery">Out for Delivery</option>
            <option value="Delivered">Delivered</option>
            <option value="CANCELLED_RETURNED">Cancelled / Returned</option>
            <option value="Cancelled">Cancelled</option>
            <option value="Returned">Returned</option>
          </select>

          <select
            value={filters.paymentMethod}
            onChange={(e) => setFilter('paymentMethod', e.target.value)}
            aria-label="Filter by payment method"
            className={inputCls}
          >
            <option value="ALL">All Methods</option>
            <option value="COD">COD</option>
            <option value="ONLINE">Online (All)</option>
            <option value="UPI">UPI</option>
            <option value="CARD">Card</option>
            <option value="WALLET">Wallet</option>
            <option value="NETBANKING">Netbanking</option>
          </select>

          <select
            value={filters.paymentStatus}
            onChange={(e) => setFilter('paymentStatus', e.target.value)}
            aria-label="Filter by payment status"
            className={inputCls}
          >
            <option value="ALL">All Payments</option>
            <option value="Paid">Paid</option>
            <option value="Pending">Pending</option>
            <option value="Failed">Failed</option>
          </select>

          <select
            value={filters.preset}
            onChange={(e) => applyPreset(e.target.value)}
            aria-label="Date preset"
            className={inputCls}
          >
            <option value="ALL">All Time</option>
            <option value="today">Today</option>
            <option value="7d">Last 7 Days</option>
            <option value="30d">Last 30 Days</option>
            {filters.preset === 'custom' && <option value="custom">Custom</option>}
          </select>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5 text-xs">
          <div className="flex flex-wrap items-center gap-2">
            <label className="inline-flex items-center gap-1.5 text-slate-500">
              From
              <input
                type="date"
                value={filters.startDate}
                onChange={(e) => { setFilters((p) => ({ ...p, startDate: e.target.value, preset: e.target.value || p.endDate ? 'custom' : 'ALL' })); setPage(1); }}
                className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs text-slate-700 outline-none focus:border-[#ff7526]"
              />
            </label>
            <label className="inline-flex items-center gap-1.5 text-slate-500">
              To
              <input
                type="date"
                value={filters.endDate}
                onChange={(e) => { setFilters((p) => ({ ...p, endDate: e.target.value, preset: p.startDate || e.target.value ? 'custom' : 'ALL' })); setPage(1); }}
                className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs text-slate-700 outline-none focus:border-[#ff7526]"
              />
            </label>
            <span className="ml-1 text-slate-500">
              Showing <strong className="text-slate-900">{orders.length}</strong> of <strong className="text-slate-900">{total}</strong> orders
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              value={pageSize}
              onChange={(e) => { setPageSize(Number(e.target.value)); setPage(1); }}
              className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs text-slate-700 outline-none"
              aria-label="Rows per page"
            >
              <option value={10}>10 / page</option>
              <option value={25}>25 / page</option>
              <option value={50}>50 / page</option>
              <option value={100}>100 / page</option>
            </select>
            <button
              type="button"
              onClick={() => { setFilters(EMPTY_FILTERS); setPage(1); }}
              className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100"
            >
              <RotateCcw size={13} /> Reset
            </button>
            <div className="relative">
              <button
                type="button"
                disabled={!orders.length}
                onClick={() => setShowExportMenu((v) => !v)}
                className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border-none bg-[#ff7526] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#e65507] disabled:cursor-not-allowed disabled:opacity-50"
              >
                <Download size={13} /> Export <ChevronDown size={13} />
              </button>
              {showExportMenu && (
                <div className="absolute right-0 z-30 mt-1.5 w-44 rounded-xl border border-slate-200 bg-white py-1 shadow-lg">
                  <button
                    type="button"
                    onClick={exportCsv}
                    className="flex w-full cursor-pointer items-center gap-2 border-none bg-transparent px-3.5 py-2 text-left text-xs text-slate-700 hover:bg-slate-50"
                  >
                    <FileText size={14} className="text-[#ff7526]" /> Export as CSV
                  </button>
                  <button
                    type="button"
                    onClick={exportCsv}
                    className="flex w-full cursor-pointer items-center gap-2 border-none bg-transparent px-3.5 py-2 text-left text-xs text-slate-700 hover:bg-slate-50"
                  >
                    <FileSpreadsheet size={14} className="text-emerald-600" /> Export Excel (.csv)
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Orders Table */}
      <div className="overflow-hidden rounded-2xl border border-slate-200/80 bg-white shadow-xs">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[1180px] border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-[11px] uppercase tracking-wider text-slate-500">
                <th className="whitespace-nowrap px-3.5 py-3 font-semibold">Brand</th>
                <th className="whitespace-nowrap px-3.5 py-3 font-semibold">Order ID</th>
                <th className="whitespace-nowrap px-3.5 py-3 font-semibold">Customer</th>
                <th className="whitespace-nowrap px-3.5 py-3 font-semibold">Seller Store</th>
                <th className="whitespace-nowrap px-3.5 py-3 font-semibold">Product</th>
                <th className="whitespace-nowrap px-3.5 py-3 font-semibold">Location</th>
                <th className="whitespace-nowrap px-3.5 py-3 font-semibold">Date</th>
                <th className="whitespace-nowrap px-3.5 py-3 font-semibold text-right">Amount</th>
                <th className="whitespace-nowrap px-3.5 py-3 font-semibold">Payment</th>
                <th className="whitespace-nowrap px-3.5 py-3 font-semibold">Order Status</th>
                <th className="whitespace-nowrap px-3.5 py-3 font-semibold text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <tr>
                  <td colSpan={11} className="px-4 py-14 text-center text-slate-500">
                    <span className="inline-flex items-center gap-2 text-sm font-medium">
                      <Loader2 size={16} className="animate-spin text-[#ff7526]" /> Loading orders...
                    </span>
                  </td>
                </tr>
              ) : error ? (
                <tr>
                  <td colSpan={11} className="px-4 py-14 text-center">
                    <p className="m-0 inline-flex items-center gap-2 text-sm font-medium text-rose-700">
                      <AlertCircle size={16} /> {error}
                    </p>
                    <div className="mt-3">
                      <button
                        type="button"
                        onClick={() => setReload((n) => n + 1)}
                        className="cursor-pointer rounded-lg border border-rose-200 bg-white px-3 py-1.5 text-xs font-semibold text-rose-700"
                      >
                        Retry
                      </button>
                    </div>
                  </td>
                </tr>
              ) : orders.length === 0 ? (
                <tr>
                  <td colSpan={11} className="px-4 py-14 text-center">
                    <ShoppingBag className="mx-auto mb-2 text-slate-300" size={28} />
                    <p className="m-0 text-sm font-semibold text-slate-700">No orders found</p>
                    <p className="m-0 mt-1 text-xs text-slate-400">
                      No customer orders match the selected brand and filters.
                    </p>
                  </td>
                </tr>
              ) : (
                orders.map((order, idx) => {
                  const firstItem = order.items?.[0];
                  const firstVariant = firstItem ? variantSummary(firstItem) : '';
                  const pay = paymentLabel(order);
                  const extraProducts = Math.max(0, (order.items?.length || 0) - 1);
                  const extraSellers = Math.max(0, (order.sellers?.length || 0) - 1);
                  const extraBrands = Math.max(0, (order.brands?.length || 0) - 1);

                  return (
                    <tr
                      key={order._id}
                      className={`transition-colors hover:bg-orange-50/40 ${idx % 2 === 1 ? 'bg-slate-50/45' : 'bg-white'}`}
                    >
                      {/* Brand */}
                      <td className="px-3.5 py-3 align-top">
                        <div className="flex flex-col gap-0.5 max-w-[140px]">
                          <span className="truncate text-xs font-semibold text-[#1A2E0A]" title={(order.brands || []).map((b) => b.name).join(', ')}>
                            {order.primaryBrandName}
                          </span>
                          {extraBrands > 0 && (
                            <span className="text-[10px] font-medium text-emerald-700">+{extraBrands} more brand{extraBrands > 1 ? 's' : ''}</span>
                          )}
                        </div>
                      </td>

                      {/* Order ID */}
                      <td className="whitespace-nowrap px-3.5 py-3 align-top">
                        <p className="m-0 font-mono text-xs font-bold text-slate-900">{order.orderId}</p>
                        <p className="m-0 mt-0.5 text-[10px] font-medium text-slate-400">{order.orderSource}</p>
                      </td>

                      {/* Customer */}
                      <td className="max-w-[160px] px-3.5 py-3 align-top">
                        <p className="m-0 truncate font-semibold text-slate-900" title={order.customer?.name}>{order.customer?.name || 'Customer'}</p>
                        <p className="m-0 mt-0.5 font-mono text-[11px] text-slate-500">{order.customer?.phone || '—'}</p>
                      </td>

                      {/* Seller Store */}
                      <td className="max-w-[165px] px-3.5 py-3 align-top">
                        <p className="m-0 truncate font-medium text-slate-800" title={(order.sellers || []).map((s) => s.storeName).join(', ')}>
                          {order.primarySellerName}
                        </p>
                        {extraSellers > 0 && (
                          <span className="mt-0.5 inline-block rounded border border-sky-200 bg-sky-50 px-1.5 py-0.5 text-[10px] font-medium text-sky-700">
                            +{extraSellers} more seller{extraSellers > 1 ? 's' : ''}
                          </span>
                        )}
                      </td>

                      {/* Product */}
                      <td className="max-w-[220px] px-3.5 py-3 align-top">
                        {firstItem ? (
                          <div>
                            <p className="m-0 truncate font-medium text-slate-900" title={firstItem.name}>
                              {firstItem.name}{firstItem.quantity > 1 ? ` × ${firstItem.quantity}` : ''}
                            </p>
                            {(firstVariant || firstItem.sku) && (
                              <p className="m-0 mt-0.5 truncate text-[10px] text-slate-500" title={[firstVariant, firstItem.sku ? `SKU: ${firstItem.sku}` : ''].filter(Boolean).join(' · ')}>
                                {firstVariant}{firstVariant && firstItem.sku ? ' · ' : ''}{firstItem.sku ? `SKU: ${firstItem.sku}` : ''}
                              </p>
                            )}
                            {extraProducts > 0 && (
                              <span className="mt-0.5 inline-block rounded border border-emerald-200 bg-emerald-50 px-1.5 py-0.5 text-[10px] font-medium text-emerald-700">
                                +{extraProducts} more product{extraProducts > 1 ? 's' : ''}
                              </span>
                            )}
                          </div>
                        ) : (
                          <span className="text-slate-400">—</span>
                        )}
                      </td>

                      {/* Location */}
                      <td className="whitespace-nowrap px-3.5 py-3 align-top text-slate-600">
                        {order.shippingAddress?.city || '—'}
                      </td>

                      {/* Date */}
                      <td className="whitespace-nowrap px-3.5 py-3 align-top font-mono text-[11px] text-slate-500">
                        {formatWhen(order.createdAt)}
                      </td>

                      {/* Amount */}
                      <td className="whitespace-nowrap px-3.5 py-3 text-right align-top font-mono text-sm font-bold text-[#ff7526]">
                        {formatINR(order.pricing?.grandTotal)}
                      </td>

                      {/* Payment */}
                      <td className="whitespace-nowrap px-3.5 py-3 align-top">
                        <p className="m-0 font-semibold text-slate-800">{pay.method}</p>
                        <p className={`m-0 mt-0.5 text-[11px] font-medium ${pay.cls}`}>{pay.text}</p>
                      </td>

                      {/* Status */}
                      <td className="whitespace-nowrap px-3.5 py-3 align-top">
                        <span className={`inline-block whitespace-nowrap rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${statusBadgeCls(order.orderStatus)}`}>
                          {order.orderStatus}
                        </span>
                        {order.pickupOtp && (
                          <p className="m-0 mt-1 text-[10px] font-semibold text-amber-800">
                            OTP: <span className="font-mono">{order.pickupOtp}</span>{order.pickupOtpVerified ? ' ✓' : ''}
                          </p>
                        )}
                      </td>

                      {/* Action */}
                      <td className="whitespace-nowrap px-3.5 py-3 text-right align-top">
                        <button
                          type="button"
                          onClick={() => setSelectedOrder(order)}
                          className="inline-flex cursor-pointer items-center gap-1 whitespace-nowrap rounded-lg border border-slate-200 bg-slate-100 px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-[#1A2E0A] hover:text-white transition-colors"
                        >
                          <Eye size={13} /> View Details
                        </button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {/* Pagination */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200/80 bg-slate-50/70 px-4 py-3 text-xs">
          <span className="text-slate-500">
            Page <strong className="text-slate-900">{safePage}</strong> of <strong className="text-slate-900">{pages}</strong>
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={safePage <= 1 || loading}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-slate-200 bg-white px-3 py-1.5 font-medium text-slate-700 disabled:cursor-not-allowed disabled:opacity-40"
            >
              <ChevronLeft size={14} /> Previous
            </button>
            <button
              type="button"
              disabled={safePage >= pages || loading}
              onClick={() => setPage((p) => p + 1)}
              className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-slate-200 bg-white px-3 py-1.5 font-medium text-slate-700 disabled:cursor-not-allowed disabled:opacity-40"
            >
              Next <ChevronRight size={14} />
            </button>
          </div>
        </div>
      </div>

      {selectedOrder && <OrderDetailsModal order={selectedOrder} onClose={() => setSelectedOrder(null)} />}
    </div>
  );
}
