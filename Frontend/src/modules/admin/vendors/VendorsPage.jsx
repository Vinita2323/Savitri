import React, { useCallback, useEffect, useState } from 'react';
import { Building2, FileText, Mail, MapPin, Pencil, Phone, Plus, Search, Star, Trash2, User } from 'lucide-react';
import vendorService from '../../../services/vendorService';
import { Notice, Spinner, btnDanger, btnGhost, btnPrimary, inputCls } from '../../employee/components/ui';
import { Drawer, Labeled, Modal, fmtDate, fmtMoney, PayChip } from '../purchases/purchaseUi';
import { STATE_CODES, stateOfGstin } from '../../../utils/gst';

const EMPTY = {
  name: '', vendorType: 'Supplier', category: '', isImportant: false, status: 'ACTIVE', contactPerson: '', phone: '', altPhone: '', email: '', website: '',
  address: '', city: '', state: '', pincode: '', gstin: '', pan: '', bank: { accountName: '', accountNumber: '', ifsc: '', bankName: '', branch: '', upi: '' },
  paymentTerms: '', creditDays: '', creditLimit: '', rating: 0, notes: '',
};

const Stars = ({ value = 0, onChange }) => (
  <span className="inline-flex gap-0.5" aria-label={`${value} of 5`}>
    {[1, 2, 3, 4, 5].map((n) => (
      <button key={n} type="button" disabled={!onChange} onClick={() => onChange?.(value === n ? 0 : n)} className={`p-0 border-0 bg-transparent ${onChange ? 'cursor-pointer' : 'cursor-default'}`}>
        <Star className={`w-4 h-4 ${n <= value ? 'fill-amber-400 text-amber-400' : 'text-slate-300'}`} />
      </button>
    ))}
  </span>
);

const Tile = ({ label, value, tone = 'text-slate-900' }) => (
  <div className="bg-white border border-slate-200 rounded-2xl p-4">
    <p className="m-0 text-xs font-semibold text-slate-500">{label}</p>
    <p className={`m-0 mt-1 text-2xl font-extrabold ${tone}`}>{value}</p>
  </div>
);

const Section = ({ title, children }) => (
  <div>
    <p className="m-0 mb-3 text-[12px] font-extrabold uppercase tracking-wide text-slate-400 border-b border-slate-100 pb-2">{title}</p>
    <div className="grid sm:grid-cols-2 gap-3">{children}</div>
  </div>
);

const DOC_TYPES = ['GST certificate', 'PAN card', 'Cancelled cheque', 'FSSAI licence', 'Udyam (MSME) certificate', 'Agreement', 'Other'];

/** Choose what the document is, then the file. */
function DocPicker({ onPick, onError, disabled }) {
  const [type, setType] = useState(DOC_TYPES[0]);
  const pick = (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (file.size > 5 * 1024 * 1024) { onError('The file is larger than 5 MB.'); return; }
    onError('');
    onPick(type, file);
  };
  return (
    <>
      <Labeled label="Document"><select data-testid="doc-type" className={inputCls} value={type} onChange={(e) => setType(e.target.value)}>{DOC_TYPES.map((t) => <option key={t}>{t}</option>)}</select></Labeled>
      <Labeled label="Upload file" hint="PDF, JPG, PNG, WEBP, DOC or DOCX, up to 5 MB"><input type="file" data-testid="doc-file" className={inputCls} disabled={disabled} accept=".pdf,.jpg,.jpeg,.png,.webp,.doc,.docx" onChange={pick} /></Labeled>
    </>
  );
}

const DocRow = ({ type, name, children }) => (
  <li className="flex flex-wrap items-center justify-between gap-2 px-3 py-2.5">
    <span className="min-w-0 flex items-center gap-2"><FileText className="w-4 h-4 text-slate-400 shrink-0" /><span className="min-w-0"><span className="block text-sm font-bold text-slate-800">{type}</span><span className="block text-xs text-slate-500 truncate">{name}</span></span></span>
    <span className="flex items-center gap-3">{children}</span>
  </li>
);

const Row = ({ label, value }) => (value ? (
  <div className="min-w-0"><p className="m-0 text-[11px] font-semibold uppercase tracking-wide text-slate-400">{label}</p><p className="m-0 mt-0.5 text-sm font-semibold text-slate-800 break-words">{value}</p></div>
) : null);

function VendorForm({ initial, types, onSave, onClose }) {
  const [f, setF] = useState(() => ({ ...EMPTY, ...initial, bank: { ...EMPTY.bank, ...(initial?.bank || {}) }, creditLimit: initial?.creditLimitPaise ? String(initial.creditLimitPaise / 100) : '', creditDays: initial?.creditDays ? String(initial.creditDays) : '' }));
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const [files, setFiles] = useState([]); // chosen documents, uploaded after the vendor is saved
  const set = (k) => (e) => setF((x) => ({ ...x, [k]: e.target.value }));
  const setBank = (k) => (e) => setF((x) => ({ ...x, bank: { ...x.bank, [k]: e.target.value } }));
  const submit = async () => {
    if (!f.name.trim()) { setErr('Enter the vendor name.'); return; }
    setBusy(true); setErr('');
    try { await onSave(f, files); } catch (e) { setErr(e.message); setBusy(false); }
  };
  return (
    <Modal wide title={initial?.id ? 'Edit vendor' : 'Add vendor'} onClose={onClose} testId="vendor-form"
      footer={<><button type="button" className={btnGhost} onClick={onClose}>Cancel</button><button type="button" data-testid="vendor-save" className={btnPrimary} disabled={busy} onClick={submit}>{busy ? 'Saving…' : 'Save vendor'}</button></>}>
      <div className="space-y-6">
        {err && <Notice type="error">{err}</Notice>}
        <Section title="Basic details">
          <Labeled label="Vendor / business name *" className="sm:col-span-2"><input data-testid="vendor-name" className={inputCls} value={f.name} onChange={set('name')} maxLength={120} /></Labeled>
          <Labeled label="Type"><select className={inputCls} value={f.vendorType} onChange={set('vendorType')}>{types.map((t) => <option key={t}>{t}</option>)}</select></Labeled>
          <Labeled label="What they supply" hint="e.g. Packaging, Cattle feed, Bottles"><input className={inputCls} value={f.category} onChange={set('category')} maxLength={80} /></Labeled>
          <Labeled label="Status"><select className={inputCls} value={f.status} onChange={set('status')}><option value="ACTIVE">Active</option><option value="INACTIVE">Inactive</option></select></Labeled>
          <Labeled label="Rating"><div className="pt-2"><Stars value={f.rating} onChange={(n) => setF((x) => ({ ...x, rating: n }))} /></div></Labeled>
          <label className="sm:col-span-2 flex items-center gap-2 text-sm font-semibold text-slate-700 cursor-pointer"><input type="checkbox" checked={f.isImportant} onChange={(e) => setF((x) => ({ ...x, isImportant: e.target.checked }))} /> Mark as an important vendor</label>
        </Section>
        <Section title="Contact">
          <Labeled label="Contact person"><input className={inputCls} value={f.contactPerson} onChange={set('contactPerson')} /></Labeled>
          <Labeled label="Phone"><input data-testid="vendor-phone" className={inputCls} value={f.phone} onChange={set('phone')} inputMode="tel" /></Labeled>
          <Labeled label="Alternate phone"><input className={inputCls} value={f.altPhone} onChange={set('altPhone')} inputMode="tel" /></Labeled>
          <Labeled label="Email"><input className={inputCls} value={f.email} onChange={set('email')} type="email" /></Labeled>
          <Labeled label="Website" className="sm:col-span-2"><input className={inputCls} value={f.website} onChange={set('website')} /></Labeled>
        </Section>
        <Section title="Address">
          <Labeled label="Street address" className="sm:col-span-2"><input className={inputCls} value={f.address} onChange={set('address')} /></Labeled>
          <Labeled label="City"><input className={inputCls} value={f.city} onChange={set('city')} /></Labeled>
          <Labeled label="State"><input className={inputCls} value={f.state} onChange={set('state')} /></Labeled>
          <Labeled label="Pincode"><input className={inputCls} value={f.pincode} onChange={set('pincode')} inputMode="numeric" /></Labeled>
        </Section>
        <Section title="Tax">
          <Labeled label="GSTIN" hint={stateOfGstin(f.gstin) ? `State: ${STATE_CODES[stateOfGstin(f.gstin)]} (${stateOfGstin(f.gstin)})` : 'The first 2 digits give the state'}><input className={inputCls} value={f.gstin} onChange={set('gstin')} maxLength={15} placeholder="07ABCDE1234F1Z5" /></Labeled>
          <Labeled label="PAN"><input className={inputCls} value={f.pan} onChange={set('pan')} maxLength={10} placeholder="ABCDE1234F" /></Labeled>
        </Section>
        <Section title="Documents">
          <DocPicker onError={setErr} disabled={(initial?.documents?.length || 0) + files.length >= 10} onPick={(type, file) => setFiles((x) => [...x, { type, file }])} />
          {(initial?.documents?.length > 0 || files.length > 0) && (
            <ul className="sm:col-span-2 list-none m-0 p-0 divide-y divide-slate-100 border border-slate-200 rounded-xl" data-testid="doc-list">
              {(initial?.documents || []).map((d) => <DocRow key={d.id} type={d.type} name={d.name}><span className="text-xs font-semibold text-emerald-700">Uploaded</span></DocRow>)}
              {files.map((d, i) => (
                <DocRow key={`${d.file.name}-${i}`} type={d.type} name={d.file.name}>
                  <span className="text-xs font-semibold text-amber-700">Uploads when you save</span>
                  <button type="button" className="text-xs font-bold text-rose-600 bg-transparent border-0 cursor-pointer p-0" onClick={() => setFiles((x) => x.filter((_, j) => j !== i))}>Remove</button>
                </DocRow>
              ))}
            </ul>
          )}
        </Section>
        <Section title="Bank & payment">
          <Labeled label="Account holder"><input className={inputCls} value={f.bank.accountName} onChange={setBank('accountName')} /></Labeled>
          <Labeled label="Account number"><input className={inputCls} value={f.bank.accountNumber} onChange={setBank('accountNumber')} inputMode="numeric" /></Labeled>
          <Labeled label="IFSC"><input className={inputCls} value={f.bank.ifsc} onChange={setBank('ifsc')} maxLength={11} /></Labeled>
          <Labeled label="Bank name"><input className={inputCls} value={f.bank.bankName} onChange={setBank('bankName')} /></Labeled>
          <Labeled label="Branch"><input className={inputCls} value={f.bank.branch} onChange={setBank('branch')} /></Labeled>
          <Labeled label="UPI ID"><input className={inputCls} value={f.bank.upi} onChange={setBank('upi')} /></Labeled>
          <Labeled label="Payment terms" hint="e.g. 30 days credit"><input className={inputCls} value={f.paymentTerms} onChange={set('paymentTerms')} /></Labeled>
          <Labeled label="Credit days"><input className={inputCls} value={f.creditDays} onChange={set('creditDays')} inputMode="numeric" /></Labeled>
          <Labeled label="Credit limit (₹)"><input className={inputCls} value={f.creditLimit} onChange={set('creditLimit')} inputMode="decimal" /></Labeled>
        </Section>
        <Labeled label="Notes"><textarea className={inputCls} rows={3} value={f.notes} onChange={set('notes')} maxLength={1000} /></Labeled>
      </div>
    </Modal>
  );
}

function VendorDetail({ id, onClose, onEdit, onChanged }) {
  const [d, setD] = useState(null);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const load = useCallback(() => vendorService.get(id).then(setD).catch((e) => setErr(e.message)), [id]);
  useEffect(() => { load(); }, [load]);
  const v = d?.vendor;
  const act = async (fn) => { setBusy(true); setErr(''); try { await fn(); await load(); onChanged(); } catch (e) { setErr(e.message); } finally { setBusy(false); } };
  return (
    <Drawer title={v?.name || 'Vendor'} subtitle={v ? `${v.vendorCode} · ${v.vendorType}${v.category ? ` · ${v.category}` : ''}` : ''} onClose={onClose} testId="vendor-detail">
      {!d && !err && <Spinner />}
      {err && <Notice type="error">{err}</Notice>}
      {v && (
        <div className="space-y-6">
          <div className="flex flex-wrap items-center gap-2">
            <span className={`px-2.5 py-1 rounded-full text-xs font-bold border ${v.status === 'ACTIVE' ? 'bg-emerald-50 text-emerald-700 border-emerald-200' : 'bg-slate-100 text-slate-600 border-slate-300'}`}>{v.status === 'ACTIVE' ? 'Active' : 'Inactive'}</span>
            {v.isImportant && <span className="px-2.5 py-1 rounded-full text-xs font-bold border bg-amber-50 text-amber-800 border-amber-200">Important vendor</span>}
            <Stars value={v.rating} />
            <div className="ml-auto flex flex-wrap gap-2">
              <button type="button" data-perm="purchases.edit" className={btnGhost} disabled={busy} onClick={() => act(() => vendorService.update(v.id, { isImportant: !v.isImportant }))}><Star className="w-4 h-4" /> {v.isImportant ? 'Remove star' : 'Mark important'}</button>
              <button type="button" data-perm="purchases.edit" className={btnGhost} disabled={busy} onClick={() => act(() => vendorService.update(v.id, { status: v.status === 'ACTIVE' ? 'INACTIVE' : 'ACTIVE' }))}>{v.status === 'ACTIVE' ? 'Make inactive' : 'Make active'}</button>
              <button type="button" data-perm="purchases.edit" className={btnPrimary} onClick={() => onEdit(v)}><Pencil className="w-4 h-4" /> Edit</button>
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <Tile label="Purchases" value={v.stats.purchases} />
            <Tile label="Total bought" value={fmtMoney(v.stats.totalPaise)} />
            <Tile label="Paid" value={fmtMoney(v.stats.paidPaise)} tone="text-emerald-700" />
            <Tile label="Still to pay" value={fmtMoney(v.stats.duePaise)} tone={v.stats.duePaise ? 'text-rose-700' : 'text-slate-900'} />
          </div>

          <div className="grid sm:grid-cols-2 gap-6">
            <div className="space-y-3"><p className="m-0 text-[12px] font-extrabold uppercase tracking-wide text-slate-400">Contact</p>
              <Row label="Contact person" value={v.contactPerson} /><Row label="Phone" value={v.phone} /><Row label="Alternate phone" value={v.altPhone} /><Row label="Email" value={v.email} /><Row label="Website" value={v.website} />
              <Row label="Address" value={[v.address, v.city, v.state, v.pincode].filter(Boolean).join(', ')} />
            </div>
            <div className="space-y-3"><p className="m-0 text-[12px] font-extrabold uppercase tracking-wide text-slate-400">Tax & bank</p>
              <Row label="GSTIN" value={v.gstin} /><Row label="GST state" value={STATE_CODES[stateOfGstin(v.gstin)]} /><Row label="PAN" value={v.pan} />
              <Row label="Account holder" value={v.bank.accountName} /><Row label="Account number" value={v.bank.accountNumber} /><Row label="IFSC" value={v.bank.ifsc} />
              <Row label="Bank" value={[v.bank.bankName, v.bank.branch].filter(Boolean).join(' · ')} /><Row label="UPI" value={v.bank.upi} />
              <Row label="Payment terms" value={[v.paymentTerms, v.creditDays ? `${v.creditDays} days credit` : ''].filter(Boolean).join(' · ')} />
              <Row label="Credit limit" value={v.creditLimitPaise ? fmtMoney(v.creditLimitPaise) : ''} />
            </div>
          </div>
          <div data-testid="vendor-documents">
            <p className="m-0 mb-2 text-[12px] font-extrabold uppercase tracking-wide text-slate-400">Documents</p>
            {(v.documents || []).length === 0 ? <p className="m-0 mb-3 text-sm text-slate-500">No documents uploaded yet.</p> : (
              <ul className="list-none m-0 mb-3 p-0 divide-y divide-slate-100 border border-slate-200 rounded-xl">
                {v.documents.map((doc) => (
                  <DocRow key={doc.id} type={doc.type} name={doc.name}>
                    <button type="button" className="text-xs font-bold text-emerald-700 bg-transparent border-0 cursor-pointer p-0" onClick={() => vendorService.openDocument(v.id, doc).catch((e) => setErr(e.message))}>View</button>
                    <button type="button" data-perm="purchases.edit" className="text-xs font-bold text-rose-600 bg-transparent border-0 cursor-pointer p-0" disabled={busy} onClick={() => { if (window.confirm(`Remove ${doc.type}: ${doc.name}?`)) act(() => vendorService.removeDocument(v.id, doc.id)); }}>Remove</button>
                  </DocRow>
                ))}
              </ul>
            )}
            {(v.documents || []).length < 10 && <div className="grid sm:grid-cols-2 gap-3" data-perm="purchases.edit"><DocPicker onError={setErr} disabled={busy} onPick={(type, file) => act(() => vendorService.addDocument(v.id, type, file))} /></div>}
          </div>

          {v.notes && <div><p className="m-0 mb-1 text-[12px] font-extrabold uppercase tracking-wide text-slate-400">Notes</p><p className="m-0 text-sm text-slate-700 whitespace-pre-wrap break-words">{v.notes}</p></div>}

          <div>
            <p className="m-0 mb-2 text-[12px] font-extrabold uppercase tracking-wide text-slate-400">Recent purchases</p>
            {d.purchases.length === 0 ? <p className="m-0 text-sm text-slate-500">No purchases from this vendor yet. Pick “{v.name}” as the supplier when adding a purchase and it will show up here.</p> : (
              <ul className="list-none m-0 p-0 divide-y divide-slate-100 border border-slate-200 rounded-xl">
                {d.purchases.map((p) => (
                  <li key={p.id} className="px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-sm">
                    <div><p className="m-0 font-bold text-slate-800">{p.purchaseId}{p.invoiceNumber ? ` · Bill ${p.invoiceNumber}` : ''}</p><p className="m-0 text-xs text-slate-500">{fmtDate(p.date)}{p.head ? ` · ${p.head}` : ''}</p></div>
                    <div className="flex items-center gap-3"><span className="font-bold text-slate-900">{fmtMoney(p.totalPaise)}</span><PayChip status={p.paymentStatus} /></div>
                  </li>
                ))}
              </ul>
            )}
          </div>

          <div className="pt-2 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2">
            <p className="m-0 text-xs text-slate-400">Added {fmtDate(v.createdAt)}{v.createdBy ? ` by ${v.createdBy}` : ''}</p>
            <button type="button" data-perm="purchases.delete" className={btnDanger} disabled={busy} onClick={() => { if (window.confirm(`Delete ${v.name}? This cannot be undone.`)) act(async () => { await vendorService.remove(v.id); onChanged(); onClose(); }); }}><Trash2 className="w-4 h-4" /> Delete vendor</button>
          </div>
        </div>
      )}
    </Drawer>
  );
}

export default function VendorsPage() {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [uploadError, setUploadError] = useState('');
  const [search, setSearch] = useState('');
  const [q, setQ] = useState('');
  const [status, setStatus] = useState('');
  const [type, setType] = useState('');
  const [important, setImportant] = useState(false);
  const [sort, setSort] = useState('');
  const [form, setForm] = useState(null); // {} new | vendor
  const [openId, setOpenId] = useState(null);

  useEffect(() => { const t = setTimeout(() => setQ(search.trim()), 250); return () => clearTimeout(t); }, [search]);
  const load = useCallback(() => vendorService.list({ search: q, status, type, important: important ? '1' : '', sort }).then((r) => { setData(r); setError(''); }).catch((e) => setError(e.message)), [q, status, type, important, sort]);
  useEffect(() => { load(); }, [load]);

  const save = async (f, files = []) => {
    const { documents, ...body } = f;
    const saved = f.id ? await vendorService.update(f.id, body) : await vendorService.create(body);
    // the vendor is saved from here on: a failed file is reported, never a reason to save the vendor again
    const id = saved.vendor.id;
    const failed = [];
    for (const d of files) {
      // eslint-disable-next-line no-await-in-loop
      try { await vendorService.addDocument(id, d.type, d.file); } catch (e) { failed.push(`${d.file.name}: ${e.message}`); }
    }
    setForm(null);
    setNotice(f.id ? 'Vendor saved.' : 'Vendor added. You can now pick it as the supplier when adding a purchase.');
    setTimeout(() => setNotice(''), 5000);
    setUploadError(failed.length ? `The vendor was saved, but these were not uploaded. Open the vendor to try again. ${failed.join('; ')}` : '');
    setOpenId(null); // an open drawer would still show the old details
    load();
  };

  const s = data?.summary;
  return (
    <div className="space-y-5 p-4 sm:p-6" data-testid="vendors-page">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="m-0 text-xl sm:text-2xl font-extrabold text-slate-900">Vendors</h1>
          <p className="m-0 mt-1 text-sm text-slate-500">Your list of suppliers. Save them here once and pick them when you add a purchase.</p>
        </div>
        <button type="button" data-perm="purchases.create" data-testid="vendor-add" className={btnPrimary} onClick={() => setForm({})}><Plus className="w-4 h-4" /> Add vendor</button>
      </div>

      {notice && <Notice type="success">{notice}</Notice>}
      {error && <Notice type="error">{error}</Notice>}
      {uploadError && <Notice type="error">{uploadError}</Notice>}

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <Tile label="All vendors" value={s?.total ?? '–'} />
        <Tile label="Active" value={s?.active ?? '–'} tone="text-emerald-700" />
        <Tile label="Important" value={s?.important ?? '–'} tone="text-amber-600" />
        <Tile label="Total still to pay" value={s ? fmtMoney(s.duePaise) : '–'} tone={s?.duePaise ? 'text-rose-700' : 'text-slate-900'} />
      </div>

      <div className="flex flex-wrap items-center gap-2.5 bg-white border border-slate-200 rounded-2xl p-3">
        <div className="relative flex-1 min-w-52">
          <Search className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
          <input data-testid="vendor-search" className={`${inputCls} pl-10`} placeholder="Search name, phone, city, GSTIN" value={search} onChange={(e) => setSearch(e.target.value)} />
        </div>
        <select className={`${inputCls} !w-auto`} value={type} onChange={(e) => setType(e.target.value)}><option value="">All types</option>{(data?.types || []).map((t) => <option key={t}>{t}</option>)}</select>
        <select className={`${inputCls} !w-auto`} value={status} onChange={(e) => setStatus(e.target.value)}><option value="">Any status</option><option value="ACTIVE">Active</option><option value="INACTIVE">Inactive</option></select>
        <select className={`${inputCls} !w-auto`} value={sort} onChange={(e) => setSort(e.target.value)}><option value="">Sort: A to Z</option><option value="spend">Most bought from</option><option value="due">Most to pay</option></select>
        <button type="button" onClick={() => setImportant((v) => !v)} className={`inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl text-sm font-bold border cursor-pointer ${important ? 'bg-amber-50 text-amber-800 border-amber-300' : 'bg-white text-slate-600 border-slate-200'}`}><Star className={`w-4 h-4 ${important ? 'fill-amber-400 text-amber-500' : ''}`} /> Important</button>
      </div>

      {!data && !error && <Spinner />}
      {data && data.vendors.length === 0 && (
        <div className="bg-white border border-slate-200 rounded-2xl py-16 text-center">
          <Building2 className="w-10 h-10 text-slate-300 mx-auto" />
          <p className="m-0 mt-3 text-base font-bold text-slate-700">{s.total === 0 ? 'No vendors yet' : 'No vendors match'}</p>
          <p className="m-0 mt-1 text-sm text-slate-500">{s.total === 0 ? 'Add the vendors you buy from. They will appear when you record a purchase.' : 'Try another search or filter.'}</p>
        </div>
      )}
      {data && data.vendors.length > 0 && (
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {data.vendors.map((v) => (
            <button key={v.id} type="button" data-testid="vendor-card" onClick={() => setOpenId(v.id)} className={`text-left bg-white border rounded-2xl p-4 cursor-pointer hover:shadow-md transition ${v.status === 'INACTIVE' ? 'border-slate-200 opacity-70' : 'border-slate-200 hover:border-emerald-300'}`}>
              <div className="flex items-start gap-3">
                <span className="w-11 h-11 shrink-0 rounded-xl bg-emerald-100 text-emerald-700 flex items-center justify-center text-lg font-extrabold">{v.name.charAt(0).toUpperCase()}</span>
                <div className="min-w-0 flex-1">
                  <p className="m-0 text-[15px] font-extrabold text-slate-900 truncate flex items-center gap-1.5">{v.name}{v.isImportant && <Star className="w-4 h-4 fill-amber-400 text-amber-400 shrink-0" />}</p>
                  <p className="m-0 text-xs text-slate-500 truncate">{v.vendorCode} · {v.vendorType}{v.category ? ` · ${v.category}` : ''}</p>
                </div>
                {v.status === 'INACTIVE' && <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-slate-100 text-slate-600">Inactive</span>}
              </div>
              <div className="mt-3 space-y-1.5 text-[13px] text-slate-600">
                {v.contactPerson && <p className="m-0 flex items-center gap-2"><User className="w-3.5 h-3.5 text-slate-400" />{v.contactPerson}</p>}
                {v.phone && <p className="m-0 flex items-center gap-2"><Phone className="w-3.5 h-3.5 text-slate-400" />{v.phone}</p>}
                {v.email && <p className="m-0 flex items-center gap-2 truncate"><Mail className="w-3.5 h-3.5 text-slate-400" />{v.email}</p>}
                {(v.city || v.state) && <p className="m-0 flex items-center gap-2"><MapPin className="w-3.5 h-3.5 text-slate-400" />{[v.city, v.state].filter(Boolean).join(', ')}</p>}
              </div>
              <div className="mt-3 pt-3 border-t border-slate-100 grid grid-cols-3 gap-2 text-center">
                <div><p className="m-0 text-[11px] text-slate-400 font-semibold">Purchases</p><p className="m-0 text-sm font-extrabold text-slate-800">{v.stats.purchases}</p></div>
                <div><p className="m-0 text-[11px] text-slate-400 font-semibold">Bought</p><p className="m-0 text-sm font-extrabold text-slate-800">{fmtMoney(v.stats.totalPaise)}</p></div>
                <div><p className="m-0 text-[11px] text-slate-400 font-semibold">To pay</p><p className={`m-0 text-sm font-extrabold ${v.stats.duePaise ? 'text-rose-600' : 'text-slate-800'}`}>{fmtMoney(v.stats.duePaise)}</p></div>
              </div>
            </button>
          ))}
        </div>
      )}

      {form && <VendorForm initial={form.id ? form : null} types={data?.types || ['Supplier']} onSave={(f, files) => save({ ...f, id: form.id }, files)} onClose={() => setForm(null)} />}
      {openId && <VendorDetail id={openId} onClose={() => setOpenId(null)} onEdit={(v) => setForm(v)} onChanged={load} />}
    </div>
  );
}
