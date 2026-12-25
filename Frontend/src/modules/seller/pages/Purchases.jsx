import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { AlertCircle, Boxes, Camera, CheckCircle2, ChevronLeft, ChevronRight, FileText, IndianRupee, Loader2, Paperclip, Plus, Search, ShoppingBag, Truck, X } from 'lucide-react';
import { productService, authService } from '../../../services/authService';
import { sellerPurchaseService } from '../../../services/sellerPurchaseService';
import SupplierNameInput from '../../../components/SupplierNameInput';
import { GST_RATES, gstRupees, rateDigits, rateText, validHsn, validRate, splitPreview, stateOfGstin } from '../../../utils/gst';
import { SupplierStateFields, SplitLines } from '../../../components/GstSplitFields';
import PurchaseHeadSelector from '../../../components/PurchaseHeadSelector';
import ProofPhotoThumbs from '../../../components/ProofPhotoThumbs';
import BillLinks from '../../../components/BillLinks';
import { subscribeRealtime } from '../../../services/financeSocket';
import { getEffectiveStock } from '../../../utils/productStock';
import { INVOICE_ACCEPT, INVOICE_MAX_BYTES, INVOICE_MAX_FILES, billsOf, checkInvoiceFile, formatFileSize } from '../../../utils/fileUrl';

const PAGE_SIZE = 10;
const MAX_PHOTOS = 5;
const PHOTO_ACCEPT = 'image/jpeg,image/png,image/webp';
const todayStr = () => new Date().toISOString().slice(0, 10);
const inr = (v) => new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 2 }).format(Number(v) || 0);
const day = (iso) => { const d = new Date(iso); return Number.isNaN(d.getTime()) ? '—' : d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' }); };
const input = 'w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-800 outline-none focus:border-[#F7941D]';
const label = 'mb-1 block text-xs font-semibold text-slate-600';
const EMPTY = { productId: '', variantSku: '', hsnCode: '', gstPercent: '', supplierGstin: '', supplierStateCode: '', purchaseHeadId: '', purchaseSubHeadId: '', quantity: '', unitPrice: '', supplierName: '', supplierPhone: '', invoiceNumber: '', purchaseDate: todayStr(), notes: '', addToStock: true, updateCostPrice: true };

const Purchases = () => {
  // products for the picker
  const [products, setProducts] = useState([]);
  const [productsLoading, setProductsLoading] = useState(true);
  const [productsError, setProductsError] = useState(false);
  const [pickerText, setPickerText] = useState('');
  const [pickerOpen, setPickerOpen] = useState(false);
  const [form, setForm] = useState(EMPTY);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');
  const [notice, setNotice] = useState('');
  // bills chosen for the purchase being recorded: [{ id, file, ref }]; `ref` is set once the file is uploaded
  const [bills, setBills] = useState([]);
  const [attachingId, setAttachingId] = useState('');
  const [rowMsg, setRowMsg] = useState('');
  const fileInput = useRef(null);
  // photos of the goods as proof: [{ id, file, preview, ref }]; `ref` is set once the photo is uploaded
  const [photos, setPhotos] = useState([]);
  const photoInput = useRef(null);
  const photosRef = useRef(photos);
  photosRef.current = photos;
  useEffect(() => () => photosRef.current.forEach((p) => URL.revokeObjectURL(p.preview)), []);

  // history
  const [list, setList] = useState({ purchases: [], total: 0, pages: 1, summary: null, suppliers: [] });
  const [listLoading, setListLoading] = useState(true);
  const [listError, setListError] = useState('');
  const [page, setPage] = useState(1);
  const [filters, setFilters] = useState({ search: '', status: 'RECORDED', purchaseHeadId: '', purchaseSubHeadId: '', from: '', to: '' });
  const [reload, setReload] = useState(0);
  const [cancelTarget, setCancelTarget] = useState(null);
  // paying the supplier for a purchase
  const [payTarget, setPayTarget] = useState(null);
  const [payForm, setPayForm] = useState({ amount: '', method: 'CASH', reference: '', paidOn: '', note: '' });
  const [payError, setPayError] = useState('');
  const [paying, setPaying] = useState(false);
  const dueOf = (p) => Math.max(0, Math.round((Number(p.totalAmount) || 0) * 100) - (p.paidPaise || 0));
  const openPay = (p) => { setPayError(''); setPayForm({ amount: (dueOf(p) / 100).toFixed(2), method: 'CASH', reference: '', paidOn: todayStr(), note: '' }); setPayTarget(p); };
  const doPay = async (e) => {
    e.preventDefault();
    setPaying(true); setPayError('');
    try {
      await sellerPurchaseService.pay(payTarget._id, payForm);
      setPayTarget(null); setNotice('Payment recorded.'); setReload((n) => n + 1);
    } catch (err) { setPayError(err.response?.data?.message || err.message || 'Could not record the payment.'); } finally { setPaying(false); }
  };
  const [cancelReason, setCancelReason] = useState('');
  const [cancelling, setCancelling] = useState(false);
  const [cancelError, setCancelError] = useState('');
  const silent = useRef(false);

  const loadProducts = useCallback(async () => {
    setProductsLoading(true);
    setProductsError(false);
    try {
      let sellerData = null;
      try { const c = localStorage.getItem('savitri_seller_data'); if (c) sellerData = JSON.parse(c); } catch { /* ignore */ }
      if (!sellerData?._id) {
        const prof = await authService.getSellerProfile().catch(() => null);
        if (prof?.seller) sellerData = prof.seller;
      }
      const params = {};
      if (sellerData?._id || sellerData?.id) params.sellerId = sellerData._id || sellerData.id;
      if (sellerData?.businessName || sellerData?.ownerName) params.seller = sellerData.businessName || sellerData.ownerName;
      let all = []; let pageNo = 1; let total = null;
      for (;;) {
        const res = await productService.getProducts({ ...params, page: pageNo, limit: 100 });
        const batch = Array.isArray(res?.products) ? res.products : [];
        if (total === null && typeof res?.total === 'number') total = res.total;
        all = all.concat(batch);
        if (batch.length < 100 || (total !== null && all.length >= total) || pageNo >= 200) break;
        pageNo += 1;
      }
      setProducts(all);
    } catch {
      setProductsError(true); // a list loaded earlier stays usable
    } finally {
      setProductsLoading(false);
    }
  }, []);
  useEffect(() => { loadProducts(); }, [loadProducts]);

  const params = useMemo(() => {
    const p = {};
    Object.entries(filters).forEach(([k, v]) => { if (v && !(k === 'status' && v === 'ALL')) p[k] = String(v).trim(); });
    return p;
  }, [filters]);

  useEffect(() => {
    let cancelled = false;
    const isSilent = silent.current; silent.current = false;
    const t = setTimeout(async () => {
      if (!isSilent) setListLoading(true);
      setListError('');
      try {
        const res = await sellerPurchaseService.list({ ...params, page, limit: PAGE_SIZE });
        if (!cancelled) setList({ purchases: res.purchases || [], total: res.total || 0, pages: res.pages || 1, summary: res.summary || null, suppliers: res.suppliers || [] });
      } catch (err) {
        if (!cancelled) setListError(err?.response?.data?.message || 'Could not load your purchases.');
      } finally {
        if (!cancelled) setListLoading(false);
      }
    }, filters.search && !isSilent ? 350 : 0);
    return () => { cancelled = true; clearTimeout(t); };
  }, [params, page, reload]); // eslint-disable-line react-hooks/exhaustive-deps

  // Live: refresh when this seller's purchases change (e.g. from another device)
  useEffect(() => {
    let t = null;
    const off = subscribeRealtime('seller', ['purchase:changed'], () => {
      clearTimeout(t);
      t = setTimeout(() => { silent.current = true; setReload((n) => n + 1); }, 300);
    });
    return () => { clearTimeout(t); off(); };
  }, []);

  const product = useMemo(() => products.find((p) => String(p._id || p.id) === form.productId) || null, [products, form.productId]);
  const activeVariants = useMemo(() => (product?.hasVariants ? (product.variants || []).filter((v) => v && v.active !== false) : []), [product]);
  const variant = activeVariants.find((v) => v.sku === form.variantSku) || null;
  const currentStock = variant ? Number(variant.stock || 0) : product ? Number(getEffectiveStock(product) || 0) : 0;
  const qty = Number(form.quantity);
  const price = Number(form.unitPrice);
  const total = Number.isFinite(qty) && Number.isFinite(price) && qty > 0 && price >= 0 ? qty * price : 0;

  const matches = useMemo(() => {
    const q = pickerText.trim().toLowerCase();
    const src = q ? products.filter((p) => `${p.name} ${p.sku || ''}`.toLowerCase().includes(q)) : products;
    return src.slice(0, 30);
  }, [products, pickerText]);

  const choose = (p) => {
    setFormError('');
    setForm((f) => ({ ...f, productId: String(p._id || p.id), variantSku: '', hsnCode: p.hsnCode || '', gstPercent: rateDigits(p.taxRate), unitPrice: f.unitPrice || (Number(p.purchasePrice) > 0 ? String(p.purchasePrice) : '') }));
    setPickerText(p.name);
    setPickerOpen(false);
  };

  // a product that is not in the catalogue yet
  const [quick, setQuick] = useState(null); // { name, sku, unit } while the dialog is open
  const [quickErr, setQuickErr] = useState('');
  const [quickBusy, setQuickBusy] = useState(false);
  const openQuick = () => { setQuickErr(''); setPickerOpen(false); setQuick({ name: pickerText.trim(), sku: '', unit: '', hsnCode: '', gstRate: '' }); };
  const saveQuick = async (e) => {
    e.preventDefault();
    if (!validHsn(quick.hsnCode)) return setQuickErr('Enter the HSN code (4 to 8 digits).');
    if (quick.gstRate === '') return setQuickErr('Select the GST rate.');
    setQuickBusy(true); setQuickErr('');
    try {
      const r = await sellerPurchaseService.quickAddProduct(quick);
      setProducts((ps) => [r.product, ...ps]);
      choose(r.product);
      setQuick(null);
      setNotice(r.message || 'Product added.');
    } catch (err) { setQuickErr(err.response?.data?.message || err.message || 'Could not add the product.'); } finally { setQuickBusy(false); }
  };

  // "Add stock" on another page opens this one with the product already selected
  const [query, setQuery] = useSearchParams();
  useEffect(() => {
    const wanted = query.get('product');
    if (!wanted) return;
    const found = products.find((p) => String(p._id || p.id) === wanted);
    if (!found) return;
    choose(found);
    setQuery({}, { replace: true });
  }, [products, query]); // eslint-disable-line react-hooks/exhaustive-deps

  // suppliers bought from before: choosing one fills in the saved phone number
  const [suppliers, setSuppliers] = useState([]);
  const [buyerState, setBuyerState] = useState('');
  const loadSuppliers = useCallback(() => sellerPurchaseService.suppliers().then((r) => { setSuppliers(r.suppliers || []); setBuyerState(r.buyerStateCode || ''); }).catch(() => {}), []);
  useEffect(() => { loadSuppliers(); }, [loadSuppliers]);
  const pickSupplier = (s, { typed } = {}) => setForm((x) => ({ ...x, supplierName: s.name, supplierGstin: typed && x.supplierGstin ? x.supplierGstin : s.gstin || '', supplierStateCode: typed && x.supplierStateCode ? x.supplierStateCode : stateOfGstin(s.gstin) || s.stateCode || '', supplierPhone: typed && x.supplierPhone ? x.supplierPhone : s.phone || (typed ? x.supplierPhone : '') }));

  const addPhotos = (e) => {
    const files = [...(e.target.files || [])];
    e.target.value = '';
    if (!files.length) return;
    const problems = [];
    const good = files.filter((f) => {
      if (!PHOTO_ACCEPT.split(',').includes(f.type)) { problems.push(`"${f.name}" is not a JPG, PNG or WEBP photo.`); return false; }
      if (f.size > INVOICE_MAX_BYTES || f.size === 0) { problems.push(`"${f.name}" must be a photo of up to 5 MB.`); return false; }
      return true;
    });
    const room = MAX_PHOTOS - photos.length;
    if (good.length > room) problems.push(`Only ${room} more photo(s) can be added (at most ${MAX_PHOTOS}).`);
    const added = good.slice(0, room).map((file) => ({ id: `${Date.now()}-${Math.random()}`, file, preview: URL.createObjectURL(file), ref: null }));
    setPhotos((all) => [...all, ...added]);
    setFormError(problems.join(' '));
  };
  const removePhoto = (id) => {
    const gone = photos.find((p) => p.id === id);
    if (gone) URL.revokeObjectURL(gone.preview);
    setPhotos((all) => all.filter((p) => p.id !== id));
  };

  const addBills = (e) => {
    const files = [...(e.target.files || [])];
    e.target.value = '';
    if (!files.length) return;
    const problems = [];
    const good = files.filter((f) => { const p = checkInvoiceFile(f); if (p) problems.push(`"${f.name}": ${p}`); return !p; });
    const room = INVOICE_MAX_FILES - bills.length;
    if (good.length > room) problems.push(`Only ${room} more file(s) can be added (at most ${INVOICE_MAX_FILES}).`);
    setBills((all) => [...all, ...good.slice(0, room).map((file) => ({ id: `${Date.now()}-${Math.random()}`, file, ref: null }))]);
    setFormError(problems.join(' '));
  };

  // Uploads the chosen files one by one. A file that is already uploaded is not sent again on a retry.
  const uploadAll = async (items, setItems) => {
    const refs = [];
    for (const item of items) {
      let ref = item.ref;
      if (!ref) {
        try {
          ref = (await sellerPurchaseService.uploadInvoice(item.file)).invoiceFile;
        } catch (err) {
          throw new Error(`"${item.file.name}": ${err?.response?.data?.message || 'the file could not be uploaded.'} The purchase was not recorded.`);
        }
        setItems((all) => all.map((x) => (x.id === item.id ? { ...x, ref } : x)));
      }
      refs.push(ref);
    }
    return refs;
  };

  const gstBase = Number.isFinite(qty * price) ? Math.round(qty * price * 100) / 100 : 0;

  const submit = async (e) => {
    e.preventDefault();
    setFormError(''); setNotice('');
    if (!form.productId) return setFormError('Select the product you purchased.');
    if (activeVariants.length && form.addToStock && !form.variantSku) return setFormError('Choose which variant you purchased so its stock can be updated.');
    if (!form.purchaseHeadId) return setFormError('Select a Purchase Head (category).');
    if (!form.purchaseSubHeadId) return setFormError('Select a Purchase Sub-Head (subcategory).');
    if (!Number.isInteger(qty) || qty < 1) return setFormError('Quantity must be a whole number of at least 1.');
    if (!Number.isFinite(price) || price < 0) return setFormError('Enter the purchase price per unit.');
    if (!validHsn(form.hsnCode)) return setFormError('Enter the HSN code (4 to 8 digits).');
    if (!validRate(form.gstPercent)) return setFormError('Enter the GST rate (0 if there is no GST).');
    if (!form.supplierName.trim()) return setFormError('Supplier name is required.');
    if (form.supplierGstin && !stateOfGstin(form.supplierGstin)) return setFormError('The supplier GSTIN is not valid (15 characters, starting with the state code).');
    if (buyerState && gstRupees(gstBase, form.gstPercent) > 0 && !form.supplierStateCode) return setFormError('Enter the supplier GSTIN or choose the supplier state.');
    setSaving(true);
    try {
      let invoiceFiles;
      let proofPhotos;
      try {
        invoiceFiles = await uploadAll(bills, setBills);
        proofPhotos = await uploadAll(photos, setPhotos);
      } catch (err) {
        setFormError(err.message);
        return;
      }
      const res = await sellerPurchaseService.create({ ...form, quantity: qty, unitPrice: price, invoiceFiles, ...(invoiceFiles[0] ? { invoiceFile: invoiceFiles[0] } : {}), proofPhotos });
      setNotice(`Purchase ${res.purchase.purchaseId} recorded${res.purchase.stockUpdated ? ` — stock is now ${res.purchase.newStock}` : ''}.`);
      setForm({ ...EMPTY, purchaseDate: form.purchaseDate, supplierName: form.supplierName, addToStock: form.addToStock, updateCostPrice: form.updateCostPrice });
      setPickerText('');
      setBills([]);
      photos.forEach((p) => URL.revokeObjectURL(p.preview));
      setPhotos([]);
      setPage(1);
      setReload((n) => n + 1);
      loadProducts();
      loadSuppliers();
      setTimeout(() => setNotice(''), 6000);
    } catch (err) {
      setFormError(err?.response?.data?.message || 'Could not record this purchase.');
    } finally {
      setSaving(false);
    }
  };

  // adds files to a purchase that is already recorded
  const attachLater = async (purchase, files) => {
    if (!files.length) return;
    setRowMsg('');
    const current = billsOf(purchase);
    if (current.length + files.length > INVOICE_MAX_FILES) return setRowMsg(`A purchase can have at most ${INVOICE_MAX_FILES} bill files.`);
    const problem = files.map((f) => { const p = checkInvoiceFile(f); return p && `"${f.name}": ${p}`; }).find(Boolean);
    if (problem) return setRowMsg(problem);
    setAttachingId(purchase._id);
    try {
      const added = [];
      for (const file of files) added.push((await sellerPurchaseService.uploadInvoice(file)).invoiceFile);
      await sellerPurchaseService.setInvoices(purchase._id, [...current, ...added]);
      setReload((n) => n + 1);
    } catch (err) {
      setRowMsg(err?.response?.data?.message || 'Could not attach the files.');
    } finally {
      setAttachingId('');
    }
  };

  const removeBill = async (purchase, bill) => {
    if (!window.confirm(`Remove "${bill.name}" from purchase ${purchase.purchaseId}?`)) return;
    setRowMsg('');
    setAttachingId(purchase._id);
    try {
      await sellerPurchaseService.setInvoices(purchase._id, billsOf(purchase).filter((x) => x.url !== bill.url));
      setReload((n) => n + 1);
    } catch (err) {
      setRowMsg(err?.response?.data?.message || 'Could not remove the file.');
    } finally {
      setAttachingId('');
    }
  };

  const doCancel = async () => {
    if (!cancelTarget) return;
    setCancelling(true); setCancelError('');
    try {
      await sellerPurchaseService.cancel(cancelTarget._id, cancelReason);
      setCancelTarget(null); setCancelReason('');
      setReload((n) => n + 1);
      loadProducts();
    } catch (err) {
      setCancelError(err?.response?.data?.message || 'Could not cancel this purchase.');
    } finally {
      setCancelling(false);
    }
  };

  const s = list.summary;
  const cards = [
    { l: 'Total Purchased', v: s ? inr(s.totalSpend) : '—', i: IndianRupee },
    { l: 'Purchases', v: s ? String(s.purchases) : '—', i: ShoppingBag },
    { l: 'Units Bought', v: s ? s.units.toLocaleString('en-IN') : '—', i: Boxes },
    { l: 'Suppliers', v: s ? String(s.suppliers) : '—', i: Truck },
  ];
  const setF = (patch) => { setFilters((f) => ({ ...f, ...patch })); setPage(1); };

  return (
    <div className="w-full space-y-5">
      <div>
        <h1 className="m-0 text-2xl font-bold text-slate-900">Stock Purchases</h1>
        <p className="m-0 mt-1 text-sm text-slate-500">Record what you buy from suppliers. Each purchase can add the quantity to your stock and is visible to the platform admins.</p>
      </div>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {cards.map((c) => (
          <div key={c.l} className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
            <div className="flex items-start justify-between"><p className="m-0 text-xs font-semibold uppercase tracking-wide text-slate-400">{c.l}</p><span className="flex h-8 w-8 items-center justify-center rounded-lg bg-orange-50 text-[#F7941D]"><c.i size={15} /></span></div>
            <p className="m-0 mt-2 font-mono text-xl font-semibold text-[#1A2E0A]" data-testid="pur-card">{c.v}</p>
          </div>
        ))}
      </div>

      {quick && (
        <div className="fixed inset-0 z-[70] flex items-center justify-center bg-slate-900/50 p-4" role="dialog" aria-label="Add a new product" data-testid="pur-quick">
          <form onSubmit={saveQuick} className="w-full max-w-md space-y-3 rounded-2xl bg-white p-5 shadow-2xl">
            <div className="flex items-center justify-between"><p className="m-0 text-base font-extrabold text-slate-900">Add a new product</p><button type="button" onClick={() => setQuick(null)} aria-label="Close" className="cursor-pointer border-0 bg-transparent text-slate-400"><X size={18} /></button></div>
            <div><label className={label}>Product name *</label><input data-testid="pur-quick-name" autoFocus className={input} value={quick.name} onChange={(e) => setQuick({ ...quick, name: e.target.value })} maxLength={150} /></div>
            <div className="grid grid-cols-2 gap-3">
              <div><label className={label}>SKU / code</label><input className={input} value={quick.sku} onChange={(e) => setQuick({ ...quick, sku: e.target.value })} placeholder="Optional" /></div>
              <div><label className={label}>Unit</label><input className={input} value={quick.unit} onChange={(e) => setQuick({ ...quick, unit: e.target.value })} placeholder="kg, pcs, litre" /></div>
              <div className="col-span-2"><label className={label}>HSN code *</label><input data-testid="pur-quick-hsn" inputMode="numeric" className={input} value={quick.hsnCode} onChange={(e) => setQuick({ ...quick, hsnCode: e.target.value.replace(/\D/g, '').slice(0, 8) })} placeholder="4 to 8 digits" /></div>
              <div className="col-span-2"><label className={label}>GST rate *</label><select data-testid="pur-quick-gst" className={input} value={quick.gstRate} onChange={(e) => setQuick({ ...quick, gstRate: e.target.value })}><option value="">Select…</option>{GST_RATES.map((r) => <option key={r} value={r}>{r}%</option>)}</select></div>
            </div>
            <p className="m-0 text-xs text-slate-500">It is saved as a draft with stock 0 and is not shown to customers. After this purchase adds stock, set its price and photos on the Products page to start selling it.</p>
            {quickErr && <div className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-sm font-medium text-rose-700">{quickErr}</div>}
            <div className="flex justify-end gap-2"><button type="button" onClick={() => setQuick(null)} className="cursor-pointer rounded-xl border border-slate-200 bg-white px-4 py-2 text-sm font-bold text-slate-600">Cancel</button><button type="submit" data-testid="pur-quick-save" disabled={quickBusy || !quick.name.trim()} className="cursor-pointer rounded-xl border-0 bg-[#689A2B] px-4 py-2 text-sm font-bold text-white disabled:opacity-60">{quickBusy ? 'Saving…' : 'Add product'}</button></div>
          </form>
        </div>
      )}

      {/* Record a purchase */}
      <form onSubmit={submit} noValidate data-testid="pur-form" className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
        <h2 className="m-0 flex items-center gap-2 text-base font-bold text-slate-900"><Plus size={16} className="text-[#689A2B]" /> Record a purchase</h2>
        {notice && <div data-testid="pur-notice" className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm font-medium text-emerald-800"><CheckCircle2 size={15} />{notice}</div>}
        {formError && <div data-testid="pur-error" className="flex items-center gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-sm font-medium text-rose-700"><AlertCircle size={15} />{formError}</div>}

        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-4">
          <div className="relative md:col-span-2">
            <label className={label}>Product *</label>
            <input
              data-testid="pur-product"
              value={pickerText}
              onChange={(e) => { setPickerText(e.target.value); setPickerOpen(true); setForm((f) => ({ ...f, productId: '', variantSku: '', hsnCode: '', gstPercent: '' })); }}
              onFocus={() => setPickerOpen(true)}
              onBlur={() => setTimeout(() => setPickerOpen(false), 150)}
              placeholder={productsLoading ? 'Loading your products…' : 'Search your products by name or SKU'}
              className={input}
              autoComplete="off"
            />
            {pickerOpen && !(productsError && products.length === 0) && (
              <div className="absolute z-20 mt-1 max-h-60 w-full overflow-y-auto rounded-xl border border-slate-200 bg-white shadow-lg">
                {matches.length === 0 ? <div className="px-3 py-3 text-sm text-slate-500">{productsLoading ? 'Loading…' : 'No matching product in your catalogue.'}</div> : matches.map((p) => (
                  <button type="button" key={p._id || p.id} data-testid="pur-option" onMouseDown={(e) => e.preventDefault()} onClick={() => choose(p)} className="flex w-full cursor-pointer items-center justify-between gap-3 border-none bg-white px-3 py-2 text-left text-sm hover:bg-orange-50">
                    <span className="min-w-0 truncate font-medium text-slate-800">{p.name}</span>
                    <span className="shrink-0 text-xs text-slate-400">{p.sku || ''} · stock {getEffectiveStock(p)}</span>
                  </button>
                ))}
                <button type="button" data-testid="pur-add-new-inline" onMouseDown={(e) => e.preventDefault()} onClick={() => openQuick()} className="flex w-full cursor-pointer items-center gap-2 border-0 border-t border-slate-100 bg-emerald-50 px-3 py-2.5 text-left text-sm font-bold text-emerald-700 hover:bg-emerald-100"><Plus size={14} /> {pickerText.trim() ? `Add “${pickerText.trim()}” as a new product` : 'Add a new product'}</button>
              </div>
            )}
            {!form.productId && <button type="button" data-testid="pur-add-new" onClick={() => openQuick()} className="mt-1.5 cursor-pointer border-0 bg-transparent p-0 text-xs font-bold text-emerald-700 hover:underline">Product not in the list? Add a new product</button>}
            {productsError && (
              <div role="alert" data-testid="pur-products-error" className="mt-1.5 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs font-medium text-amber-800">
                <span>{products.length ? 'Could not refresh your products, so stock numbers may be out of date.' : 'Could not load your products. What you have filled in is kept.'}</span>
                <button type="button" data-testid="pur-products-retry" onClick={loadProducts} className="cursor-pointer rounded-lg border border-amber-300 bg-white px-3 py-1 font-bold text-amber-800">Retry</button>
              </div>
            )}
          </div>
          {activeVariants.length > 0 && (
            <div>
              <label className={label}>Variant *</label>
              <select data-testid="pur-variant" className={input} value={form.variantSku} onChange={(e) => setForm({ ...form, variantSku: e.target.value })}>
                <option value="">Select variant</option>
                {activeVariants.map((v) => <option key={v.sku} value={v.sku}>{v.title || v.sku} (stock {Number(v.stock || 0)})</option>)}
              </select>
            </div>
          )}
          <PurchaseHeadSelector
            mode="form"
            headId={form.purchaseHeadId}
            subHeadId={form.purchaseSubHeadId}
            selectClassName={input}
            labelClassName={label}
            headTestId="pur-head"
            subHeadTestId="pur-subhead"
            onChange={({ purchaseHeadId, purchaseSubHeadId }) => setForm((f) => ({ ...f, purchaseHeadId, purchaseSubHeadId }))}
          />
          <div>
            <label className={label}>Quantity bought *</label>
            <input data-testid="pur-qty" type="number" min="1" step="1" inputMode="numeric" className={input} value={form.quantity} onChange={(e) => setForm({ ...form, quantity: e.target.value })} placeholder="e.g. 50" />
          </div>
          <div>
            <label className={label}>Price per unit before GST (₹) *</label>
            <input data-testid="pur-price" type="number" min="0" step="0.01" inputMode="decimal" className={input} value={form.unitPrice} onChange={(e) => setForm({ ...form, unitPrice: e.target.value })} placeholder="What you paid" />
          </div>
          <div>
            <label className={label}>HSN code *</label>
            <input data-testid="pur-hsn" inputMode="numeric" maxLength={8} className={input} value={form.hsnCode} onChange={(e) => setForm({ ...form, hsnCode: e.target.value.replace(/\D/g, '').slice(0, 8) })} placeholder="4 to 8 digits" />
          </div>
          <div>
            <label className={label}>GST rate % *</label>
            <input data-testid="pur-gst" inputMode="decimal" className={input} value={form.gstPercent} onChange={(e) => setForm({ ...form, gstPercent: e.target.value.replace(/[^\d.]/g, '').slice(0, 5) })} placeholder="0 if no GST" />
          </div>
          <div>
            <label className={label}>GST amount (₹)</label>
            <input data-testid="pur-gstamt" readOnly tabIndex={-1} className={`${input} !bg-slate-50`} value={inr(gstRupees(gstBase, validRate(form.gstPercent) ? form.gstPercent : 0))} />
            <p className="m-0 mt-1 text-xs text-slate-500">Total with GST: <b data-testid="pur-gst-total">{inr(gstBase + gstRupees(gstBase, validRate(form.gstPercent) ? form.gstPercent : 0))}</b></p>
            <SplitLines split={splitPreview(Math.round(gstRupees(gstBase, validRate(form.gstPercent) ? form.gstPercent : 0) * 100), form.supplierStateCode, buyerState)} format={(p) => inr(p / 100)} />
          </div>
          <div>
            <label className={label}>Supplier *</label>
            <SupplierNameInput testId="pur-supplier" className={input} value={form.supplierName} onChange={(v) => setForm((x) => ({ ...x, supplierName: v }))} onPick={pickSupplier} suppliers={suppliers} />
          </div>
          <SupplierStateFields gstin={form.supplierGstin} stateCode={form.supplierStateCode} buyerState={buyerState} inputClass={input} labelClass={label} warning="Your GSTIN is missing or not valid in your profile, so CGST / SGST / IGST will not be worked out." onChange={(patch) => setForm((x) => ({ ...x, ...patch }))} />
          <div>
            <label className={label}>Supplier phone</label>
            <input data-testid="pur-supplier-phone" className={input} value={form.supplierPhone} onChange={(e) => setForm({ ...form, supplierPhone: e.target.value })} maxLength={20} placeholder="Optional" />
          </div>
          <div>
            <label className={label}>Invoice / bill no.</label>
            <input data-testid="pur-invoice" className={input} value={form.invoiceNumber} onChange={(e) => setForm({ ...form, invoiceNumber: e.target.value })} maxLength={60} placeholder="Optional" />
          </div>
          <div>
            <label className={label}>Purchase date *</label>
            <input data-testid="pur-date" type="date" max={todayStr()} className={input} value={form.purchaseDate} onChange={(e) => setForm({ ...form, purchaseDate: e.target.value })} />
          </div>
          <div className="md:col-span-2 xl:col-span-2">
            <label className={label}>Notes</label>
            <input className={input} value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} maxLength={500} placeholder="Optional" />
          </div>
          <div className="md:col-span-2">
            <label className={label}>Attach invoices / bills</label>
            <input ref={fileInput} data-testid="pur-invoice-file" type="file" accept={INVOICE_ACCEPT} multiple className="hidden" onChange={addBills} />
            <div className="space-y-2">
              {bills.map((b) => (
                <div key={b.id} data-testid="pur-invoice-chip" className="flex items-center justify-between gap-3 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2">
                  <span className="flex min-w-0 items-center gap-2 text-sm font-medium text-emerald-800"><FileText size={16} className="shrink-0" /><span className="truncate">{b.file.name}</span><span className="shrink-0 text-xs font-normal text-emerald-700">{formatFileSize(b.file.size)}</span></span>
                  <button type="button" data-testid="pur-invoice-remove" aria-label={`Remove ${b.file.name}`} disabled={saving} onClick={() => setBills((all) => all.filter((x) => x.id !== b.id))} className="cursor-pointer rounded-full border-none bg-white p-1 text-slate-500 hover:text-rose-600 disabled:opacity-40"><X size={14} /></button>
                </div>
              ))}
              {bills.length < INVOICE_MAX_FILES && (
                <button type="button" data-testid="pur-invoice-pick" disabled={saving} onClick={() => fileInput.current?.click()} className="flex w-full cursor-pointer items-center justify-center gap-2 rounded-xl border border-dashed border-slate-300 bg-slate-50 px-3 py-2.5 text-sm font-medium text-slate-600 hover:border-[#689A2B] hover:bg-emerald-50/40 disabled:opacity-40">
                  <Paperclip size={15} /> {bills.length ? 'Add more files' : 'Choose PDF, photo or Word files'} <span className="text-xs font-normal text-slate-400">(up to {INVOICE_MAX_FILES}, 5 MB each)</span>
                </button>
              )}
            </div>
          </div>
          <div className="md:col-span-2 xl:col-span-4" data-testid="pur-proof">
            <span className={label}>Purchase proof photos (optional)</span>
            <p className="m-0 mb-2 text-xs text-slate-400">Photos of the stock you received, as proof of the purchase. Up to {MAX_PHOTOS} photos (JPG, PNG or WEBP, 5 MB each).</p>
            <div className="flex flex-wrap items-center gap-3">
              {photos.map((ph) => (
                <div key={ph.id} data-testid="pur-proof-photo" className="relative h-20 w-20 overflow-hidden rounded-xl border border-slate-200 bg-slate-50">
                  <img src={ph.preview} alt={ph.file.name} title={ph.file.name} className="h-full w-full object-cover" />
                  <button type="button" data-testid="pur-proof-remove" aria-label={`Remove ${ph.file.name}`} disabled={saving} onClick={() => removePhoto(ph.id)} className="absolute right-1 top-1 flex h-6 w-6 cursor-pointer items-center justify-center rounded-full border-none bg-white/90 p-0 text-rose-600 shadow disabled:opacity-40"><X size={14} /></button>
                </div>
              ))}
              {photos.length < MAX_PHOTOS && (
                <button type="button" data-testid="pur-proof-add" disabled={saving} onClick={() => photoInput.current?.click()} className="flex h-20 w-20 cursor-pointer flex-col items-center justify-center gap-1 rounded-xl border border-dashed border-[#689A2B] bg-emerald-50/40 text-xs font-semibold text-[#557f22] disabled:opacity-40">
                  <Camera size={18} /> Add photo
                </button>
              )}
              {photos.length > 0 && <span className="text-xs text-slate-500">{photos.length} of {MAX_PHOTOS} added</span>}
              <input ref={photoInput} data-testid="pur-proof-file" type="file" accept={PHOTO_ACCEPT} multiple onChange={addPhotos} className="hidden" />
            </div>
          </div>
        </div>

        <div className="flex flex-col gap-3 rounded-xl border border-slate-100 bg-slate-50 p-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="space-y-1.5 text-sm">
            <label className="flex cursor-pointer items-center gap-2 font-medium text-slate-700"><input data-testid="pur-addstock" type="checkbox" checked={form.addToStock} onChange={(e) => setForm({ ...form, addToStock: e.target.checked })} /> Add this quantity to my stock</label>
            <label className="flex cursor-pointer items-center gap-2 font-medium text-slate-700"><input type="checkbox" checked={form.updateCostPrice} onChange={(e) => setForm({ ...form, updateCostPrice: e.target.checked })} /> Save this price as the product's cost price</label>
          </div>
          <div className="text-right text-sm">
            <div className="text-slate-500">Total <span data-testid="pur-total" className="ml-1 font-mono text-lg font-semibold text-[#1A2E0A]">{inr(total)}</span></div>
            {product && form.addToStock && <div data-testid="pur-preview" className="text-xs text-slate-500">Stock: {currentStock} → <strong className="text-emerald-700">{currentStock + (qty > 0 ? qty : 0)}</strong></div>}
          </div>
        </div>

        <div className="flex justify-end">
          <button data-testid="pur-submit" type="submit" disabled={saving} className="inline-flex cursor-pointer items-center gap-2 rounded-xl border-none bg-[#689A2B] px-5 py-2.5 text-sm font-bold text-white hover:bg-[#557f22] disabled:cursor-not-allowed disabled:opacity-50">
            {saving ? <Loader2 size={15} className="animate-spin" /> : <Plus size={15} />} Record purchase
          </button>
        </div>
      </form>

      {/* History */}
      <div className="rounded-2xl border border-slate-200 bg-white shadow-xs">
        <div className="flex flex-col gap-3 border-b border-slate-100 p-4 lg:flex-row lg:items-center lg:justify-between">
          <div><h2 className="m-0 text-base font-bold text-slate-900">My purchases</h2>{rowMsg && <p data-testid="pur-row-msg" className="m-0 mt-1 text-xs font-medium text-rose-600">{rowMsg}</p>}</div>
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative"><Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" /><input data-testid="pur-search" type="search" value={filters.search} onChange={(e) => setF({ search: e.target.value })} placeholder="Search…" className="rounded-xl border border-slate-200 bg-slate-50 py-2 pl-8 pr-3 text-sm outline-none focus:border-[#F7941D]" /></div>
            <PurchaseHeadSelector
              mode="filter"
              includeInactive
              headId={filters.purchaseHeadId}
              subHeadId={filters.purchaseSubHeadId}
              selectClassName="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm"
              labelClassName="sr-only"
              headTestId="pur-filter-head"
              subHeadTestId="pur-filter-subhead"
              onChange={({ purchaseHeadId, purchaseSubHeadId }) => setF({ purchaseHeadId, purchaseSubHeadId })}
            />
            <select className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm" value={filters.status} onChange={(e) => setF({ status: e.target.value })}><option value="RECORDED">Recorded</option><option value="CANCELLED">Cancelled</option><option value="ALL">All</option></select>
            <input type="date" className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm" value={filters.from} onChange={(e) => setF({ from: e.target.value })} aria-label="From date" />
            <input type="date" className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm" value={filters.to} onChange={(e) => setF({ to: e.target.value })} aria-label="To date" />
          </div>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[1600px] border-collapse text-left text-sm">
            <thead><tr className="bg-slate-50 text-xs uppercase tracking-wider text-slate-500">{['Purchase', 'Date', 'Head / Sub-Head', 'Product', 'HSN', 'Qty', 'Unit price', 'GST rate', 'CGST', 'SGST', 'IGST', 'GST amt', 'Total', 'Supplier', 'Invoice', 'Proof', 'Status', ''].map((h) => <th key={h} className="border-b border-slate-100 px-3 py-3 font-medium">{h}</th>)}</tr></thead>
            <tbody className="divide-y divide-slate-100" data-testid="pur-rows">
              {listLoading ? <tr><td colSpan={18} className="px-4 py-12 text-center text-slate-500"><span className="inline-flex items-center gap-2"><Loader2 size={15} className="animate-spin" /> Loading…</span></td></tr>
                : listError ? <tr><td colSpan={18} className="px-4 py-12 text-center text-rose-700">{listError}</td></tr>
                : list.purchases.length === 0 ? <tr><td colSpan={18} className="px-4 py-12 text-center text-slate-500">No purchases yet. Record your first restock above.</td></tr>
                : list.purchases.map((p) => (
                  <tr key={p._id} data-testid="pur-row" className="hover:bg-slate-50/70">
                    <td className="px-3 py-3 font-mono text-xs text-slate-600">{p.purchaseId}{p.invoiceNumber ? <div className="text-slate-400">{p.invoiceNumber}</div> : null}</td>
                    <td className="whitespace-nowrap px-3 py-3 text-xs">{day(p.purchaseDate)}</td>
                    <td className="px-3 py-3 text-xs">{p.purchaseHeadName ? <><div className="font-semibold text-slate-800">{p.purchaseHeadName}</div><div className="text-slate-400">{p.purchaseSubHeadName}</div></> : <span className="text-slate-400">Uncategorized</span>}</td>
                    <td className="px-3 py-3"><div className="font-medium text-slate-900">{p.productName}</div><div className="text-xs text-slate-400">{[p.variantTitle, p.sku].filter(Boolean).join(' · ')}{p.stockUpdated ? ` · stock ${p.previousStock}→${p.newStock}` : ' · record only'}</div></td>
                    <td className="px-3 py-3 font-mono text-xs">{p.hsnCode || '—'}</td>
                    <td className="px-3 py-3 font-mono">{p.quantity}</td>
                    <td className="px-3 py-3 font-mono">{inr(p.unitPrice)}</td>
                    <td className="px-3 py-3 font-mono">{rateText(p.gstPercent)}</td>
                    {[p.cgstPaise, p.sgstPaise, p.igstPaise].map((v, n) => <td key={n} className="px-3 py-3 font-mono">{v == null ? '—' : inr(v / 100)}</td>)}
                    <td className="px-3 py-3 font-mono">{p.gstPercent == null ? '—' : inr(p.gstAmount)}</td>
                    <td className="px-3 py-3 font-mono font-semibold">{inr(p.totalAmount)}</td>
                    <td className="px-3 py-3">{p.supplierName}</td>
                    <td className="px-3 py-3">
                      <div className="flex flex-col items-start gap-1">
                        {(billsOf(p).length > 0 || p.status !== 'RECORDED') && <BillLinks files={billsOf(p)} linkTestId="pur-invoice-link" disabled={attachingId === p._id} onRemove={p.status === 'RECORDED' ? (bill) => removeBill(p, bill) : undefined} />}
                        {p.status === 'RECORDED' && billsOf(p).length < INVOICE_MAX_FILES && (
                          <label className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-slate-200 bg-white px-2 py-1 text-xs font-semibold text-slate-600 hover:border-[#689A2B]">{attachingId === p._id ? <Loader2 size={12} className="animate-spin" /> : <Paperclip size={12} />} {attachingId === p._id ? 'Uploading…' : billsOf(p).length ? 'Add more' : 'Attach'}<input type="file" data-testid="pur-attach-input" accept={INVOICE_ACCEPT} multiple className="hidden" disabled={attachingId === p._id} onChange={(e) => { const files = [...e.target.files]; e.target.value = ''; attachLater(p, files); }} /></label>
                        )}
                      </div>
                    </td>
                    <td className="px-3 py-3"><ProofPhotoThumbs photos={p.proofPhotos} size="h-9 w-9" className="w-[130px]" /></td>
                    <td className="px-3 py-3"><span className={`rounded-full border px-2.5 py-0.5 text-xs ${p.status === 'CANCELLED' ? 'border-rose-200 bg-rose-50 text-rose-700' : 'border-emerald-200 bg-emerald-50 text-emerald-800'}`}>{p.status === 'CANCELLED' ? 'Cancelled' : 'Recorded'}</span>{p.status !== 'CANCELLED' && (() => { const st = p.paymentStatus || 'UNPAID'; const tone = st === 'PAID' ? 'text-emerald-700' : st === 'PARTIAL' ? 'text-amber-700' : 'text-rose-600'; const due = Math.max(0, Math.round((Number(p.totalAmount) || 0) * 100) - (p.paidPaise || 0)); return <div className={`mt-1 text-xs font-semibold ${tone}`} data-testid="pur-pay-status">{st === 'PAID' ? 'Paid' : st === 'PARTIAL' ? `Part paid · due ₹${(due / 100).toFixed(2)}` : 'Payment pending'}</div>; })()}</td>
                    <td className="px-3 py-3 text-right">{p.fromAdminId && <span className="text-xs font-semibold text-slate-500">From admin</span>}{p.status === 'RECORDED' && !p.fromAdminId && (p.paymentStatus || 'UNPAID') !== 'PAID' && <button type="button" data-testid="pur-pay" onClick={() => openPay(p)} className="mr-1.5 cursor-pointer rounded-lg border-none bg-[#689A2B] px-2.5 py-1 text-xs font-bold text-white hover:bg-[#5a8624]">Pay</button>}{p.status === 'RECORDED' && !p.fromAdminId && !(p.paidPaise > 0) && <button type="button" data-testid="pur-cancel" onClick={() => { setCancelTarget(p); setCancelReason(''); setCancelError(''); }} className="cursor-pointer rounded-lg border border-rose-200 bg-white px-2.5 py-1 text-xs font-semibold text-rose-600 hover:bg-rose-50">Cancel</button>}</td>
                  </tr>
                ))}
            </tbody>
          </table>
        </div>
        <div className="flex items-center justify-between border-t border-slate-100 bg-slate-50/60 p-4 text-sm">
          <span className="text-slate-500">Page {Math.min(page, list.pages)} of {list.pages} · <span data-testid="pur-total-count">{list.total}</span> records</span>
          <div className="flex gap-2">
            <button type="button" disabled={page <= 1 || listLoading} onClick={() => setPage((n) => Math.max(1, n - 1))} className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-slate-200 bg-white px-3 py-1.5 disabled:cursor-not-allowed disabled:opacity-40"><ChevronLeft size={14} /> Previous</button>
            <button type="button" disabled={page >= list.pages || listLoading} onClick={() => setPage((n) => n + 1)} className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-slate-200 bg-white px-3 py-1.5 disabled:cursor-not-allowed disabled:opacity-40">Next <ChevronRight size={14} /></button>
          </div>
        </div>
      </div>

      {payTarget && (
        <div data-testid="pur-pay-modal" className="fixed inset-0 z-[200] flex items-center justify-center bg-slate-900/50 p-4" onClick={() => !paying && setPayTarget(null)}>
          <form onSubmit={doPay} className="w-full max-w-md space-y-3 rounded-2xl bg-white p-5 shadow-2xl" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-start justify-between"><h3 className="m-0 text-base font-bold text-slate-900">Record payment</h3><button type="button" onClick={() => setPayTarget(null)} className="cursor-pointer rounded-full border-none bg-slate-100 p-1.5 text-slate-500"><X size={14} /></button></div>
            <p className="m-0 text-sm text-slate-600"><strong>{payTarget.productName}</strong> from {payTarget.supplierName}. Total ₹{Number(payTarget.totalAmount || 0).toFixed(2)}, still to pay <strong>₹{(dueOf(payTarget) / 100).toFixed(2)}</strong>.</p>
            <div className="grid grid-cols-2 gap-3">
              <div><label className={label}>Amount paid (₹) *</label><input data-testid="pur-pay-amount" inputMode="decimal" className={input} value={payForm.amount} onChange={(e) => setPayForm({ ...payForm, amount: e.target.value })} /></div>
              <div><label className={label}>Paid on</label><input type="date" className={input} max={todayStr()} value={payForm.paidOn} onChange={(e) => setPayForm({ ...payForm, paidOn: e.target.value })} /></div>
              <div><label className={label}>Paid by</label><select className={input} value={payForm.method} onChange={(e) => setPayForm({ ...payForm, method: e.target.value })}>{[['CASH', 'Cash'], ['UPI', 'UPI'], ['BANK_TRANSFER', 'Bank transfer'], ['CARD', 'Card'], ['CHEQUE', 'Cheque'], ['OTHER', 'Other']].map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></div>
              <div><label className={label}>{['UPI', 'BANK_TRANSFER', 'CHEQUE'].includes(payForm.method) ? 'Reference *' : 'Reference'}</label><input data-testid="pur-pay-ref" className={input} value={payForm.reference} onChange={(e) => setPayForm({ ...payForm, reference: e.target.value })} placeholder="UTR / cheque no." maxLength={80} /></div>
              <div className="col-span-2"><label className={label}>Note</label><input className={input} value={payForm.note} onChange={(e) => setPayForm({ ...payForm, note: e.target.value })} maxLength={200} /></div>
            </div>
            <p className="m-0 text-xs text-slate-500">You can pay in parts. This only records the payment you made to your supplier; the admin can see it.</p>
            {payError && <div data-testid="pur-pay-error" className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700">{payError}</div>}
            <div className="flex justify-end gap-2"><button type="button" onClick={() => setPayTarget(null)} disabled={paying} className="cursor-pointer rounded-xl border border-slate-200 bg-white px-4 py-2 text-sm font-semibold text-slate-700">Close</button><button type="submit" data-testid="pur-pay-save" disabled={paying} className="cursor-pointer rounded-xl border-none bg-[#689A2B] px-4 py-2 text-sm font-bold text-white disabled:opacity-60">{paying ? 'Saving…' : 'Save payment'}</button></div>
          </form>
        </div>
      )}
      {cancelTarget && (
        <div data-testid="pur-cancel-modal" className="fixed inset-0 z-[200] flex items-center justify-center bg-slate-900/50 p-4" onClick={() => !cancelling && setCancelTarget(null)}>
          <div className="w-full max-w-md rounded-2xl bg-white p-5 shadow-2xl" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-start justify-between"><h3 className="m-0 text-base font-bold text-slate-900">Cancel this purchase?</h3><button type="button" onClick={() => setCancelTarget(null)} className="cursor-pointer rounded-full border-none bg-slate-100 p-1.5 text-slate-500"><X size={14} /></button></div>
            <p className="mt-3 text-sm text-slate-600"><strong>{cancelTarget.productName}</strong> · {cancelTarget.quantity} units from {cancelTarget.supplierName}.{cancelTarget.stockUpdated ? ` The ${cancelTarget.quantity} units will be taken off your stock again.` : ''}</p>
            <input className={`${input} mt-3`} placeholder="Reason (optional)" value={cancelReason} onChange={(e) => setCancelReason(e.target.value)} maxLength={300} />
            {cancelError && <div data-testid="pur-cancel-error" className="mt-3 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700">{cancelError}</div>}
            <div className="mt-4 flex justify-end gap-2">
              <button type="button" onClick={() => setCancelTarget(null)} disabled={cancelling} className="cursor-pointer rounded-xl border border-slate-200 bg-white px-4 py-2 text-sm font-semibold text-slate-700">Keep it</button>
              <button type="button" data-testid="pur-cancel-confirm" onClick={doCancel} disabled={cancelling} className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border-none bg-rose-600 px-4 py-2 text-sm font-bold text-white disabled:opacity-50">{cancelling && <Loader2 size={13} className="animate-spin" />} Cancel purchase</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default Purchases;
