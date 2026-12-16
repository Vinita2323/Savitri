import React, { useCallback, useEffect, useState } from 'react';
import adminPurchaseService from '../../../services/adminPurchaseService';
import { Card, Empty, Notice, Spinner, btnGhost, btnPrimary, inputCls } from '../../employee/components/ui';
import { Modal, fmtDate, useDebounced } from './purchaseUi';

const head = 'bg-slate-50 text-left text-xs uppercase tracking-wide text-slate-500';
const cell = 'px-3 py-2';
const inr = (v) => `₹${Number(v || 0).toLocaleString('en-IN')}`;
const STATUS = { PENDING: 'Waiting for seller', ACCEPTING: 'Waiting for seller', REJECTED: 'Rejected by seller', TAKING: 'Being taken back', TAKEN_BACK: 'Taken back' };
const newKey = () => `${Date.now()}-${Math.random().toString(36).slice(2)}`;

const GiveModal = ({ product, sellers, onClose, onDone }) => {
  const [f, setF] = useState({ sellerId: '', variantSku: '', quantity: '', unitPrice: product.purchasePrice ? String(product.purchasePrice) : '' });
  const [key] = useState(newKey); // a second click on the same form can not give the stock twice
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const variant = product.variants.find((v) => v.sku === f.variantSku);
  const available = product.variants.length ? variant?.stock || 0 : product.stock;
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });

  const submit = async (e) => {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      const res = await adminPurchaseService.transfer({ ...f, productId: product.id, idempotencyKey: key });
      onDone(res.message);
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  };

  return (
    <Modal title={`Give to seller: ${product.name}`} onClose={onClose} testId="give-modal">
      <form onSubmit={submit} className="space-y-3">
        {error && <Notice type="error">{error}</Notice>}
        <label className="block text-xs font-semibold text-slate-500">Seller
          <select required className={`${inputCls} mt-1`} value={f.sellerId} onChange={set('sellerId')}>
            <option value="">Choose a seller</option>
            {sellers.map((s) => <option key={s.id} value={s.id}>{s.storeName || s.name}</option>)}
          </select>
        </label>
        {product.variants.length > 0 && (
          <label className="block text-xs font-semibold text-slate-500">Variant
            <select required className={`${inputCls} mt-1`} value={f.variantSku} onChange={set('variantSku')}>
              <option value="">Choose a variant</option>
              {product.variants.map((v) => <option key={v.sku} value={v.sku}>{v.title || v.sku} ({v.stock} in stock)</option>)}
            </select>
          </label>
        )}
        <label className="block text-xs font-semibold text-slate-500">Quantity (you have {available})
          <input required type="number" min="1" max={available} className={`${inputCls} mt-1`} value={f.quantity} onChange={set('quantity')} />
        </label>
        <label className="block text-xs font-semibold text-slate-500">Price per unit for the seller (₹)
          <input required type="number" min="0" step="0.01" className={`${inputCls} mt-1`} value={f.unitPrice} onChange={set('unitPrice')} />
        </label>
        <div className="flex justify-end gap-2">
          <button type="button" className={btnGhost} onClick={onClose}>Cancel</button>
          <button type="submit" data-perm="purchases.create" className={btnPrimary} disabled={busy}>{busy ? 'Saving…' : 'Give stock'}</button>
        </div>
      </form>
    </Modal>
  );
};

/** The admin's own stock, with "Give to seller", and everything given to sellers so far. */
export default function MyStock() {
  const [search, setSearch] = useState('');
  const q = useDebounced(search);
  const [products, setProducts] = useState(null);
  const [transfers, setTransfers] = useState([]);
  const [sellers, setSellers] = useState([]);
  const [giving, setGiving] = useState(null);
  const [busyId, setBusyId] = useState('');
  const [msg, setMsg] = useState('');
  const [error, setError] = useState('');

  const load = useCallback(() => Promise.all([adminPurchaseService.products(q), adminPurchaseService.transfers()])
    .then(([p, t]) => { setProducts(p.products); setTransfers(t.transfers); })
    .catch((e) => setError(e.message)), [q]);
  useEffect(() => { load(); }, [load]);
  useEffect(() => { adminPurchaseService.sellers().then((r) => setSellers(r.sellers)).catch((e) => setError(e.message)); }, []);

  const takeBack = async (t) => {
    if (!window.confirm(`Take back ${t.quantity} unit(s) of "${t.productName}" from ${t.sellerName}?`)) return;
    setBusyId(t.id); setMsg(''); setError('');
    try { setMsg((await adminPurchaseService.takeBack(t.id)).message); await load(); } catch (e) { setError(e.message); } finally { setBusyId(''); }
  };

  return (
    <div className="space-y-5" data-testid="my-stock">
      {msg && <Notice type="success">{msg}</Notice>}
      {error && <Notice type="error">{error}</Notice>}
      <Card title="My stock">
        <input className={`${inputCls} mb-3`} placeholder="Search product name or SKU" value={search} onChange={(e) => setSearch(e.target.value)} />
        {!products ? <Spinner /> : products.length === 0 ? <Empty>No products yet. Record one in "Add New Purchase".</Empty> : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead><tr className={head}><th className={cell}>Product</th><th className={cell}>SKU</th><th className={`${cell} text-right`}>In stock</th><th className={cell} /></tr></thead>
              <tbody className="divide-y divide-slate-100">
                {products.map((p) => (
                  <tr key={p.id}>
                    <td className={`${cell} font-semibold`}>{p.name}{p.variants.length > 0 && <span className="block text-xs font-normal text-slate-500">{p.variants.map((v) => `${v.title || v.sku}: ${v.stock}`).join(', ')}</span>}</td>
                    <td className={cell}>{p.sku || '—'}</td>
                    <td className={`${cell} text-right font-bold`}>{p.stock} {p.unit}</td>
                    <td className={`${cell} text-right`}><button type="button" data-perm="purchases.create" className={btnGhost} disabled={p.stock <= 0} onClick={() => { setMsg(''); setError(''); setGiving(p); }}>Give to seller</button></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
      <Card title="Given to sellers">
        {transfers.length === 0 ? <Empty>Nothing given yet.</Empty> : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead><tr className={head}><th className={cell}>Date</th><th className={cell}>Seller</th><th className={cell}>Product</th><th className={`${cell} text-right`}>Qty</th><th className={`${cell} text-right`}>Amount</th><th className={cell}>Status</th><th className={cell} /></tr></thead>
              <tbody className="divide-y divide-slate-100">
                {transfers.map((t) => (
                  <tr key={t.id}>
                    <td className={cell}>{fmtDate(t.date)}</td>
                    <td className={cell}>{t.sellerName}</td>
                    <td className={cell}>{t.productName}{t.variantTitle ? ` (${t.variantTitle})` : ''}</td>
                    <td className={`${cell} text-right`}>{t.quantity}</td>
                    <td className={`${cell} text-right`}>{inr(t.amount)}</td>
                    <td className={cell}>{STATUS[t.status] || (t.published ? 'Accepted, published' : 'Accepted, not published')}{t.rejectReason && <span className="block text-xs text-slate-500">{t.rejectReason}</span>}</td>
                    <td className={`${cell} text-right`}>{(t.status === 'PENDING' || t.status === 'ACCEPTED') && <button type="button" data-perm="purchases.edit" className={btnGhost} disabled={busyId === t.id} onClick={() => takeBack(t)}>Take back</button>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
      {giving && <GiveModal product={giving} sellers={sellers} onClose={() => setGiving(null)} onDone={(m) => { setGiving(null); setMsg(m); load(); }} />}
    </div>
  );
}
