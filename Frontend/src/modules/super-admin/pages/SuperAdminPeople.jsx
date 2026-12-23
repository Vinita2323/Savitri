import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Bike, MapPin, Phone, Search, Store, Mail, RefreshCw } from 'lucide-react';
import API from '../../../services/api';
import { SuperAdminHeader } from '../components/SuperAdminHeader';
import { useSuperAdmin } from '../context/SuperAdminContext';
import { Notice, Spinner, btnGhost, inputCls } from '../../employee/components/ui';
import { Drawer } from '../../admin/purchases/purchaseUi';

const mask = (v) => { const s = String(v || '').replace(/\s/g, ''); return s.length > 4 ? `${'•'.repeat(Math.min(8, s.length - 4))}${s.slice(-4)}` : s; };
const rupees = (n) => `₹${Number(n || 0).toLocaleString('en-IN', { maximumFractionDigits: 2 })}`;
const date = (d) => (d ? new Date(d).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' }) : '');
const STATUS = {
  approved: ['Approved', 'bg-emerald-50 text-emerald-700 border-emerald-200'], active: ['Approved', 'bg-emerald-50 text-emerald-700 border-emerald-200'],
  pending: ['Pending', 'bg-amber-50 text-amber-800 border-amber-200'], under_review: ['Under review', 'bg-sky-50 text-sky-700 border-sky-200'], pending_otp: ['Not verified', 'bg-slate-100 text-slate-600 border-slate-200'],
  rejected: ['Rejected', 'bg-rose-50 text-rose-700 border-rose-200'], suspended: ['Suspended', 'bg-rose-50 text-rose-700 border-rose-200'],
};
const norm = (s) => String(s || '').toLowerCase().replace(/\s+/g, '_');
const Chip = ({ status }) => { const [l, c] = STATUS[norm(status)] || [status || 'Unknown', 'bg-slate-100 text-slate-600 border-slate-200']; return <span className={`inline-flex px-2.5 py-1 rounded-full text-xs font-bold border whitespace-nowrap ${c}`}>{l}</span>; };
const Dot = ({ on }) => <span className={`inline-flex items-center gap-1.5 text-xs font-semibold ${on ? 'text-emerald-700' : 'text-slate-400'}`}><span className={`w-2 h-2 rounded-full ${on ? 'bg-emerald-500' : 'bg-slate-300'}`} />{on ? 'Online' : 'Offline'}</span>;

const Row = ({ label, value }) => (value || value === 0 ? (
  <div className="min-w-0"><p className="m-0 text-[11px] font-semibold uppercase tracking-wide text-slate-400">{label}</p><p className="m-0 mt-0.5 text-sm font-semibold text-slate-800 break-words">{value}</p></div>
) : null);
const Block = ({ title, children }) => (
  <div><p className="m-0 mb-3 text-[12px] font-extrabold uppercase tracking-wide text-slate-400 border-b border-slate-100 pb-2">{title}</p><div className="grid sm:grid-cols-2 gap-3">{children}</div></div>
);
const Tile = ({ label, value, tone = 'text-slate-900' }) => (
  <div className="bg-white border border-slate-200 rounded-2xl p-4"><p className="m-0 text-xs font-semibold text-slate-500">{label}</p><p className={`m-0 mt-1 text-2xl font-extrabold ${tone}`}>{value}</p></div>
);

const sellerAddress = (s) => { const w = s.warehouseLocation || {}; return [w.storeAddress, w.area, w.city, w.district, w.state, w.pincode].filter(Boolean).join(', '); };

function SellerDetail({ s, onClose }) {
  return (
    <Drawer title={s.businessName || 'Seller'} subtitle={`${s.ownerName || ''}${s.phone ? ` · ${s.phone}` : ''}`} onClose={onClose} testId="seller-detail">
      <div className="space-y-6">
        <div className="flex flex-wrap gap-2 items-center"><Chip status={s.accountStatus} /><Dot on={s.isOnline} />{s.registrationFeeStatus && <span className="text-xs font-semibold text-slate-500">Registration fee: {String(s.registrationFeeStatus).replace(/_/g, ' ')}</span>}</div>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          <Tile label="Wallet" value={rupees(s.walletBalance)} /><Tile label="Pending" value={rupees(s.pendingBalance)} tone="text-amber-600" />
          <Tile label="Total earned" value={rupees(s.totalEarnings)} tone="text-emerald-700" /><Tile label="Commission" value={`${s.commissionPercentage ?? 10}%`} />
        </div>
        <Block title="Owner & store">
          <Row label="Business name" value={s.businessName} /><Row label="Owner" value={s.ownerName} /><Row label="Phone" value={s.phone} /><Row label="Email" value={s.email} />
          <Row label="Business type" value={s.businessType} /><Row label="Tagline" value={s.tagline} /><Row label="Categories" value={(s.categories || []).join(', ')} /><Row label="Delivery radius" value={s.serviceRadius ? `${s.serviceRadius} km` : ''} />
          <Row label="Brand" value={s.brandId} /><Row label="Joined" value={date(s.createdAt)} /><Row label="Membership" value={s.membershipStatus} />
        </Block>
        <Block title="Store address"><div className="sm:col-span-2"><Row label="Address" value={sellerAddress(s)} /></div></Block>
        <Block title="Licences & tax"><Row label="GSTIN" value={s.gstNumber} /><Row label="PAN" value={s.panNumber} /><Row label="FSSAI licence" value={s.fssaiLicense} /></Block>
        <Block title="Bank"><Row label="Bank" value={s.bankName} /><Row label="Account number" value={mask(s.accountNumber)} /><Row label="IFSC" value={s.ifscCode} /></Block>
        {s.referredBy && <Block title="Referred by"><Row label="Name" value={s.referredBy.businessName || s.referredBy.ownerName} /><Row label="Phone" value={s.referredBy.phone} /></Block>}
      </div>
    </Drawer>
  );
}

function CaptainDetail({ c, onClose }) {
  const b = c.bankDetails || {}; const w = c.workingArea || {};
  return (
    <Drawer title={c.name || 'Captain'} subtitle={`${c.phone || ''}${c.vehicleType ? ` · ${c.vehicleType}` : ''}`} onClose={onClose} testId="captain-detail">
      <div className="space-y-6">
        <div className="flex flex-wrap gap-2 items-center"><Chip status={c.accountStatus || c.status} /><Dot on={c.isOnline} />{c.isVerified && <span className="text-xs font-bold text-emerald-700">Verified</span>}</div>
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-3"><Tile label="Wallet" value={rupees(c.walletBalance)} /><Tile label="Cash with captain" value={rupees(c.cashCollected)} tone={c.cashCollected ? 'text-rose-700' : 'text-slate-900'} /><Tile label="Membership" value={c.membershipStatus || '–'} /></div>
        <Block title="Personal"><Row label="Name" value={c.name} /><Row label="Father's name" value={c.fatherName} /><Row label="Phone" value={c.phone} /><Row label="Alternate phone" value={c.alternateMobile} /><Row label="Email" value={c.email} />
          <Row label="Date of birth" value={date(c.dob)} /><Row label="Age" value={c.age} /><Row label="Emergency contact" value={c.emergencyContact} /><Row label="Joined" value={date(c.createdAt)} /></Block>
        <Block title="Address"><Row label="Current address" value={c.currentAddress} /><Row label="Permanent address" value={c.permanentAddress} /><Row label="City / State" value={[c.city, c.state, c.pinCode].filter(Boolean).join(', ')} />
          <Row label="Working area" value={[w.area, w.city, w.district, w.state].filter(Boolean).join(', ')} /></Block>
        <Block title="Vehicle & documents"><Row label="Vehicle" value={c.vehicleType} /><Row label="Driving licence" value={c.drivingLicenseNumber} /><Row label="RC number" value={c.rcNumber} /><Row label="Insurance" value={c.vehicleInsuranceNumber} />
          <Row label="Insurance valid till" value={date(c.insuranceValidTill)} /><Row label="Aadhaar" value={mask(c.aadhaarNumber)} /><Row label="PAN" value={c.panCardNumber} /></Block>
        <Block title="Bank"><Row label="Account holder" value={b.accountHolderName} /><Row label="Bank" value={b.bankName} /><Row label="Account number" value={mask(b.accountNumber)} /><Row label="IFSC" value={b.ifscCode} /><Row label="Branch" value={b.branchName} /></Block>
      </div>
    </Drawer>
  );
}

const FILTERS = [['', 'All'], ['approved', 'Approved'], ['pending', 'Pending'], ['under_review', 'Under review'], ['suspended', 'Suspended'], ['rejected', 'Rejected']];

/** Super Admin: one place to see every seller and every captain (delivery partner) with their details. Read only. */
export const SuperAdminPeople = () => {
  const { selectedBrandId } = useSuperAdmin();
  const [tab, setTab] = useState('sellers');
  const [sellers, setSellers] = useState(null);
  const [captains, setCaptains] = useState(null);
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('');
  const [open, setOpen] = useState(null);

  const load = useCallback(() => {
    setError(''); setSellers(null); setCaptains(null);
    const params = { brandId: selectedBrandId, fresh: 'true' };
    API.get('/admin/sellers', { params }).then((r) => setSellers(r.data.sellers || [])).catch((e) => { setSellers([]); setError(e.response?.data?.message || 'Could not load sellers.'); });
    API.get('/admin/captains', { params }).then((r) => setCaptains(r.data.captains || [])).catch((e) => { setCaptains([]); setError(e.response?.data?.message || 'Could not load captains.'); });
  }, [selectedBrandId]);
  useEffect(() => { load(); }, [load]);

  const rows = useMemo(() => {
    const list = (tab === 'sellers' ? sellers : captains) || [];
    const q = search.trim().toLowerCase();
    return list.filter((x) => (!status || norm(x.accountStatus || x.status) === status)
      && (!q || [x.businessName, x.ownerName, x.name, x.phone, x.email, x.city, x.warehouseLocation?.city, x.vehicleType].some((v) => String(v || '').toLowerCase().includes(q))));
  }, [tab, sellers, captains, search, status]);

  const count = (list, st) => (list || []).filter((x) => norm(x.accountStatus || x.status) === st).length;
  const loading = (tab === 'sellers' ? sellers : captains) === null;

  return (
    <div className="flex min-h-screen flex-col bg-[#f8fafc] font-sans text-slate-800">
      <SuperAdminHeader title="Sellers & Captains" subtitle="Every seller and delivery captain, with their contact, store, document and bank details."
        titleClassName="m-0 text-xl font-semibold tracking-tight text-[#1A2E0A] sm:text-2xl" subtitleClassName="m-0 mt-0.5 text-sm font-normal text-slate-500" />
      <div className="w-full flex-1 p-4 sm:p-6 space-y-5" data-testid="sa-people">
        {error && <Notice type="error">{error}</Notice>}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <Tile label="Sellers" value={sellers ? sellers.length : '–'} /><Tile label="Sellers approved" value={sellers ? count(sellers, 'approved') : '–'} tone="text-emerald-700" />
          <Tile label="Captains" value={captains ? captains.length : '–'} /><Tile label="Captains online" value={captains ? captains.filter((c) => c.isOnline).length : '–'} tone="text-emerald-700" />
        </div>

        <div className="flex flex-wrap items-center gap-2.5 bg-white border border-slate-200 rounded-2xl p-3">
          <div className="flex gap-1.5 p-1 bg-slate-100 rounded-xl">
            {[['sellers', 'Sellers', Store], ['captains', 'Captains', Bike]].map(([k, l, Icon]) => (
              <button key={k} type="button" data-testid={`people-tab-${k}`} onClick={() => { setTab(k); setStatus(''); }} className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-sm font-bold border-0 cursor-pointer ${tab === k ? 'bg-white text-emerald-700 shadow-sm' : 'bg-transparent text-slate-600'}`}><Icon className="w-4 h-4" />{l}</button>
            ))}
          </div>
          <div className="relative flex-1 min-w-52"><Search className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" /><input className={`${inputCls} pl-10`} placeholder={tab === 'sellers' ? 'Search store, owner, phone, city' : 'Search name, phone, city, vehicle'} value={search} onChange={(e) => setSearch(e.target.value)} /></div>
          <select className={`${inputCls} !w-auto`} value={status} onChange={(e) => setStatus(e.target.value)}>{FILTERS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>
          <button type="button" className={btnGhost} onClick={load}><RefreshCw className="w-4 h-4" /> Refresh</button>
        </div>

        {loading && <Spinner />}
        {!loading && rows.length === 0 && <div className="bg-white border border-slate-200 rounded-2xl py-14 text-center text-sm text-slate-500">No {tab} found{search || status ? ' for this search' : ''}.</div>}
        {!loading && rows.length > 0 && (
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {rows.map((x) => {
              const seller = tab === 'sellers';
              const name = seller ? x.businessName : x.name;
              const city = seller ? x.warehouseLocation?.city : x.city;
              return (
                <button key={x._id} type="button" data-testid="people-card" onClick={() => setOpen({ kind: tab, row: x })} className="text-left bg-white border border-slate-200 hover:border-emerald-300 hover:shadow-md transition rounded-2xl p-4 cursor-pointer">
                  <div className="flex items-start gap-3">
                    <span className="w-11 h-11 shrink-0 rounded-xl bg-emerald-100 text-emerald-700 flex items-center justify-center text-lg font-extrabold">{String(name || '?').charAt(0).toUpperCase()}</span>
                    <div className="min-w-0 flex-1"><p className="m-0 text-[15px] font-extrabold text-slate-900 truncate">{name || 'Unnamed'}</p><p className="m-0 text-xs text-slate-500 truncate">{seller ? x.ownerName : x.vehicleType}</p></div>
                    <Chip status={x.accountStatus || x.status} />
                  </div>
                  <div className="mt-3 space-y-1.5 text-[13px] text-slate-600">
                    {x.phone && <p className="m-0 flex items-center gap-2"><Phone className="w-3.5 h-3.5 text-slate-400" />{x.phone}</p>}
                    {x.email && <p className="m-0 flex items-center gap-2 truncate"><Mail className="w-3.5 h-3.5 text-slate-400" />{x.email}</p>}
                    {city && <p className="m-0 flex items-center gap-2"><MapPin className="w-3.5 h-3.5 text-slate-400" />{city}</p>}
                  </div>
                  <div className="mt-3 pt-3 border-t border-slate-100 flex items-center justify-between"><Dot on={x.isOnline} /><span className="text-xs font-bold text-slate-600">Wallet {rupees(x.walletBalance)}</span></div>
                </button>
              );
            })}
          </div>
        )}
      </div>
      {open?.kind === 'sellers' && <SellerDetail s={open.row} onClose={() => setOpen(null)} />}
      {open?.kind === 'captains' && <CaptainDetail c={open.row} onClose={() => setOpen(null)} />}
    </div>
  );
};

export default SuperAdminPeople;
