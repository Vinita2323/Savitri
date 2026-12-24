import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  IndianRupee, ShoppingBag, Wallet, ShoppingCart, ChevronRight, ArrowUpRight, ArrowDownRight, ArrowDown, ArrowUp,
  Store, Bike, Users, Package, PackageX, PackageMinus, Hourglass, Landmark, CheckCircle2, UserCheck,
} from 'lucide-react';
import { C, inr, inrCompact, num, ChartCard, Legend, Empty, TrendChart, Donut, HBars, SplitBar, StackedColumns } from './DashCharts';

const sum = (o) => Object.values(o || {}).reduce((t, v) => t + (Number(v) || 0), 0);
const pretty = (k) => String(k || 'Unknown').replace(/[_-]+/g, ' ').replace(/([a-z])([A-Z])/g, '$1 $2').replace(/^\w/, (c) => c.toUpperCase());
const PALETTE = [C.blue, C.orange, C.aqua, C.yellow];
const monthLabel = (k) => new Date(`${k}-01T00:00:00`).toLocaleDateString('en-IN', { month: 'short' });
const pick = (obj, re) => Object.entries(obj || {}).filter(([k]) => re.test(k)).reduce((t, [, v]) => t + v, 0);
const toParts = (obj) => Object.entries(obj || {}).filter(([, v]) => v > 0).map(([k, v], i) => ({ label: pretty(k), value: v, color: PALETTE[i % PALETTE.length] }));

const DONE = ['Delivered', 'RefundCompleted', 'Refunded'];
const LOST = ['Cancelled', 'Rejected', 'Returned', 'ReturntoOrigin', 'ReturnedtoSeller', 'ReturnRequested', 'ReturnApproved', 'ReturnRejected'];

const pctChange = (now, before) => (before > 0 ? Math.round(((now - before) / before) * 100) : null);

const Card = ({ className = '', children }) => (
  <section className={`bg-white/90 border border-white rounded-2xl shadow-[0_2px_14px_rgba(30,64,120,0.07)] p-4 sm:p-5 min-w-0 ${className}`}>{children}</section>
);
const CardHead = ({ title, to, label = 'View all' }) => {
  const navigate = useNavigate();
  return (
    <div className="flex items-center justify-between mb-3">
      <h3 className="m-0 text-[15px] font-extrabold text-slate-900">{title}</h3>
      {to && <button type="button" onClick={() => navigate(to)} className="bg-transparent border-0 cursor-pointer text-[12.5px] font-bold text-blue-600 p-0">{label}</button>}
    </div>
  );
};

/** Pastel headline card with a trend pill, like the reference. `goodWhenUp=false` for costs. */
const Tile = ({ icon: Icon, label, value, change, changeLabel, goodWhenUp = true, bg, iconBg, onClick, note }) => {
  const up = change != null && change >= 0;
  const good = change == null ? true : up === goodWhenUp;
  return (
    <button type="button" onClick={onClick} disabled={!onClick} className={`text-left border border-white rounded-xl px-3 py-2.5 shadow-[0_2px_10px_rgba(30,64,120,0.07)] min-w-0 flex items-center gap-3 ${bg} ${onClick ? 'cursor-pointer hover:shadow-md' : 'cursor-default'} transition`}>
      <span className={`w-9 h-9 shrink-0 rounded-lg flex items-center justify-center ${iconBg}`}><Icon className="w-4.5 h-4.5" /></span>
      <span className="min-w-0 flex-1">
        <span className="block text-[12px] font-medium text-slate-600 truncate">{label}</span>
        <span className="flex items-baseline gap-2">
          <span className="text-[19px] leading-tight font-extrabold text-slate-900 truncate">{value}</span>
          {change != null && (
            <span className={`inline-flex items-center gap-0.5 text-[11px] font-bold px-1 py-px rounded ${good ? 'bg-emerald-100 text-emerald-700' : 'bg-rose-100 text-rose-700'}`}>
              {up ? <ArrowUp className="w-2.5 h-2.5" /> : <ArrowDown className="w-2.5 h-2.5" />}{Math.abs(change)}%
            </span>
          )}
        </span>
        <span className="block text-[11px] text-slate-500 truncate">{change != null ? changeLabel : note}</span>
      </span>
      {onClick && <ChevronRight className="w-4 h-4 text-slate-400 shrink-0" />}
    </button>
  );
};

const MiniStat = ({ icon: Icon, label, value, hint, tone, onClick }) => (
  <button type="button" onClick={onClick} disabled={!onClick} className={`text-left bg-white/90 border border-white rounded-2xl shadow-[0_2px_14px_rgba(30,64,120,0.07)] p-3.5 flex items-center gap-3 min-w-0 ${onClick ? 'cursor-pointer hover:shadow-md' : 'cursor-default'} transition`}>
    <span className={`w-10 h-10 shrink-0 rounded-xl flex items-center justify-center ${tone}`}><Icon className="w-5 h-5" /></span>
    <span className="min-w-0"><span className="block text-[12px] text-slate-500 truncate">{label}</span><span className="block text-[18px] font-extrabold text-slate-900 truncate">{value}</span>{hint && <span className="block text-[11.5px] text-slate-400 truncate">{hint}</span>}</span>
  </button>
);

const monthName = (k) => new Date(`${k}-01T00:00:00`).toLocaleDateString('en-IN', { month: 'long', year: 'numeric' });

/** Profit & loss for one of the last three months, with a month picker and a 3-month comparison. */
const tot0 = (a, k) => a.reduce((t, d) => t + d[k], 0);

const ProfitLoss = ({ byMonth }) => {
  const months = byMonth.slice(-3).map((m) => {
    const purchases = (m.admin + m.seller + m.dung) / 100;
    return { ...m, purchasesRs: purchases, profit: m.sales - m.refunds - purchases };
  });
  const [pick, setPick] = useState(months.length - 1);
  const m = months[pick] || months[months.length - 1];
  if (!m) return null;
  const isProfit = m.profit >= 0;
  const margin = m.sales > 0 ? Math.round((m.profit / m.sales) * 100) : null;
  const maxAbs = Math.max(...months.map((x) => Math.abs(x.profit)), 1);
  const label = (i) => (i === months.length - 1 ? 'This month' : i === months.length - 2 ? 'Last month' : '2 months ago');
  const rows = [
    { label: 'Sales (orders)', value: m.sales, color: C.aqua, sign: '+' },
    { label: 'Refunds', value: m.refunds, color: C.orange, sign: '−' },
    { label: 'Admin purchases', value: m.admin / 100, color: C.blue, sign: '−' },
    { label: 'Seller purchases', value: m.seller / 100, color: C.blue, sign: '−' },
    { label: 'Dung purchases', value: m.dung / 100, color: C.blue, sign: '−' },
  ];
  const maxRow = Math.max(...rows.map((r) => r.value), 1);
  return (
    <section className={`rounded-2xl border border-white shadow-[0_2px_14px_rgba(30,64,120,0.07)] p-4 sm:p-5 bg-gradient-to-br ${isProfit ? 'from-emerald-50 via-white to-teal-50' : 'from-rose-50 via-white to-orange-50'}`}>
      <div className="flex flex-wrap items-start justify-between gap-3 mb-4">
        <div>
          <h3 className="m-0 text-[15px] font-extrabold text-slate-900">Profit &amp; loss</h3>
          <p className="m-0 text-[12.5px] text-slate-500">Sales minus refunds minus stock purchases</p>
        </div>
        <select value={pick} onChange={(e) => setPick(Number(e.target.value))} className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-[13px] font-semibold text-slate-700 cursor-pointer">
          {months.map((x, i) => <option key={x.month} value={i}>{label(i)} · {monthName(x.month)}</option>)}
        </select>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <div className={`rounded-xl p-4 flex flex-col justify-center ${isProfit ? 'bg-emerald-100/70' : 'bg-rose-100/70'}`}>
          <span className={`inline-flex items-center gap-1 self-start text-[12px] font-bold px-2 py-0.5 rounded-full ${isProfit ? 'bg-emerald-200 text-emerald-800' : 'bg-rose-200 text-rose-800'}`}>
            {isProfit ? <ArrowUp className="w-3 h-3" /> : <ArrowDown className="w-3 h-3" />}{isProfit ? 'Profit' : 'Loss'}
          </span>
          <p className={`m-0 mt-2 text-[30px] leading-tight font-extrabold ${isProfit ? 'text-emerald-800' : 'text-rose-700'}`}>{inr(Math.abs(m.profit))}</p>
          <p className="m-0 text-[12.5px] text-slate-600">{monthName(m.month)}{margin != null ? ` · ${margin}% margin` : ''}</p>
        </div>

        <div className="bg-white/90 rounded-xl border border-slate-100 p-4">
          <p className="m-0 mb-2.5 text-[13px] font-extrabold text-slate-800">Where the money went</p>
          <ul className="m-0 p-0 list-none space-y-2.5">
            {rows.map((r) => (
              <li key={r.label}>
                <div className="flex items-baseline justify-between text-[13px] mb-1"><span className="text-slate-700">{r.label}</span><b className="text-slate-900">{r.sign} {inr(r.value)}</b></div>
                <div className="h-2 rounded-full bg-slate-100"><div className="h-2 rounded-full" style={{ width: `${Math.max(r.value ? 2 : 0, (r.value / maxRow) * 100)}%`, background: r.color }} /></div>
              </li>
            ))}
          </ul>
        </div>

        <div className="bg-white/90 rounded-xl border border-slate-100 p-4">
          <p className="m-0 mb-2.5 text-[13px] font-extrabold text-slate-800">Last 3 months</p>
          <ul className="m-0 p-0 list-none space-y-3">
            {months.map((x, i) => (
              <li key={x.month}>
                <button type="button" onClick={() => setPick(i)} className={`w-full text-left bg-transparent border-0 p-0 cursor-pointer ${i === pick ? '' : 'opacity-70 hover:opacity-100'}`}>
                  <div className="flex items-baseline justify-between text-[13px] mb-1"><span className="text-slate-700 font-semibold">{monthLabel(x.month)} {x.month.slice(2, 4)}</span><b className={x.profit >= 0 ? 'text-emerald-700' : 'text-rose-600'}>{x.profit >= 0 ? '+' : '−'} {inr(Math.abs(x.profit))}</b></div>
                  <div className="h-2 rounded-full bg-slate-100"><div className="h-2 rounded-full" style={{ width: `${Math.max(x.profit ? 3 : 0, (Math.abs(x.profit) / maxAbs) * 100)}%`, background: x.profit >= 0 ? C.aqua : C.orange }} /></div>
                </button>
              </li>
            ))}
          </ul>
          <p className="m-0 mt-3 text-[11.5px] text-slate-400">Green is profit, orange is loss. Tap a month to open it.</p>
        </div>
      </div>
    </section>
  );
};

const GroupedBars = ({ rows }) => {
  const [hover, setHover] = useState(null);
  const W = 420; const H = 210; const L = 44; const B = 24; const T = 8;
  const max = Math.max(...rows.flatMap((r) => [r.a, r.b]), 1);
  const p = 10 ** Math.floor(Math.log10(max)); const f = max / p; const top = (f <= 1 ? 1 : f <= 2 ? 2 : f <= 5 ? 5 : 10) * p;
  const y = (v) => T + (1 - v / top) * (H - T - B);
  const slot = (W - L - 6) / rows.length; const bw = Math.min(14, slot / 3);
  return (
    <div className="relative">
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full h-auto block" role="img" aria-label="Sales versus purchases by month" onMouseLeave={() => setHover(null)}>
        {[0, 0.25, 0.5, 0.75, 1].map((t) => <g key={t}><line x1={L} x2={W - 6} y1={y(t * top)} y2={y(t * top)} stroke={C.grid} /><text x={L - 6} y={y(t * top) + 4} textAnchor="end" fontSize="10.5" fill={C.muted}>{inrCompact(t * top)}</text></g>)}
        {rows.map((r, i) => {
          const cx = L + slot * i + slot / 2;
          return (
            <g key={r.label} onMouseEnter={() => setHover(i)}>
              <rect x={cx - slot / 2} y={T} width={slot} height={H - T - B} fill="transparent" />
              <rect x={cx - bw - 1} y={y(r.a)} width={bw} height={Math.max(0, H - B - y(r.a))} rx="4" fill={C.aqua} />
              <rect x={cx + 1} y={y(r.b)} width={bw} height={Math.max(0, H - B - y(r.b))} rx="4" fill={C.blue} />
              <text x={cx} y={H - 7} textAnchor="middle" fontSize="11" fill={C.muted}>{r.label}</text>
            </g>
          );
        })}
      </svg>
      {hover !== null && (
        <div className="absolute pointer-events-none top-1 left-12 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 shadow-md text-[12px]">
          <div className="font-semibold text-slate-500">{rows[hover].label}</div>
          <div className="flex items-center gap-1.5"><span className="w-2 h-2 rounded-sm" style={{ background: C.aqua }} />Sales <b>{inr(rows[hover].a)}</b></div>
          <div className="flex items-center gap-1.5"><span className="w-2 h-2 rounded-sm" style={{ background: C.blue }} />Purchases <b>{inr(rows[hover].b)}</b></div>
        </div>
      )}
    </div>
  );
};

const Goal = ({ label, icon: Icon, tone, bar, done, total, text }) => {
  const pct = total > 0 ? Math.min(100, Math.round((done / total) * 100)) : 0;
  return (
    <div className="flex items-center gap-3">
      <span className={`w-9 h-9 shrink-0 rounded-xl flex items-center justify-center ${tone}`}><Icon className="w-4.5 h-4.5" /></span>
      <div className="flex-1 min-w-0">
        <div className="flex items-baseline justify-between gap-2 text-[13px]"><b className="text-slate-900 truncate">{label}</b><span className="text-slate-400 text-[12px] shrink-0">{pct}%</span></div>
        <div className="text-[12px] text-slate-500 mb-1">{text}</div>
        <div className="h-1.5 rounded-full bg-slate-100"><div className="h-1.5 rounded-full" style={{ width: `${pct}%`, background: bar }} /></div>
      </div>
    </div>
  );
};

export const DashboardOverview = ({ overview, metrics = {}, ledger = [], brandName }) => {
  const navigate = useNavigate();
  const [metric, setMetric] = useState('revenue');
  const [range, setRange] = useState('30');
  const { sales, people, catalogue, purchases, team } = overview;

  const ALL = sales.series;
  const S = ALL.slice(-30);
  const thisMonthKey = ALL.length ? ALL[ALL.length - 1].date.slice(0, 7) : '';
  const lastMonthKey = (() => { const [y, mo] = thisMonthKey.split('-').map(Number); const d = new Date(y, mo - 2, 1); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`; })();
  const shown = range === 'this' ? ALL.filter((d) => d.date.startsWith(thisMonthKey)) : range === 'last' ? ALL.filter((d) => d.date.startsWith(lastMonthKey)) : ALL.slice(-Number(range));
  const rangeLabel = range === 'this' ? monthName(thisMonthKey) : range === 'last' ? monthName(lastMonthKey) : `last ${range} days`;
  const shownRev = tot0(shown, 'revenue'); const shownOrd = tot0(shown, 'orders');
  const half = Math.floor(S.length / 2);
  const [prev, cur] = [S.slice(0, half), S.slice(half)];
  const tot = (a, k) => a.reduce((t, d) => t + d[k], 0);
  const rev30 = tot(S, 'revenue'); const ord30 = tot(S, 'orders');
  const revChange = pctChange(tot(cur, 'revenue'), tot(prev, 'revenue'));
  const ordChange = pctChange(tot(cur, 'orders'), tot(prev, 'orders'));
  const [lastM, prevM] = [purchases.byMonth[purchases.byMonth.length - 1], purchases.byMonth[purchases.byMonth.length - 2]];
  const mSum = (m) => (m ? m.admin + m.seller + m.dung : 0);
  const buyChange = pctChange(mSum(lastM), mSum(prevM));
  const dueTotal = sum(purchases.duePaise);

  const st = sales.orderStatus || {};
  const done = DONE.reduce((t, k) => t + (st[k] || 0), 0);
  const lost = LOST.reduce((t, k) => t + (st[k] || 0), 0);
  const active = Math.max(0, sum(st) - done - lost);
  const statusParts = [
    { label: 'Completed', value: done, color: C.aqua },
    { label: 'In progress', value: active, color: C.blue },
    { label: 'Cancelled / returned', value: lost, color: C.orange },
  ];

  const pubs = catalogue.status || {};
  const published = pubs.Published || 0;
  const inStock = Math.max(0, published - catalogue.outOfStock - catalogue.lowStock);
  const stockParts = [
    { label: 'In stock', value: inStock, color: C.aqua },
    { label: 'Low stock', value: catalogue.lowStock, color: C.yellow },
    { label: 'Out of stock', value: catalogue.outOfStock, color: C.orange },
  ];
  const att = team.attendanceToday || {}; const tsk = team.tasks || {};
  const sellersTotal = sum(people.sellers.status); const captainsTotal = sum(people.captains.status);
  const taskDone = pick(tsk, /complete|done|approved/i);
  const present = pick(att, /present|late|half/i);
  const sellersPending = pick(people.sellers.status, /pending|review|new/i);
  const captainsPending = pick(people.captains.status, /pending|review|new/i);

  const attention = [
    { icon: Landmark, tone: 'bg-purple-100 text-purple-700', text: `${num(metrics.pendingSellerPayoutsCount || 0)} seller payout request(s)`, count: metrics.pendingSellerPayoutsCount || 0, to: '/super-admin/payouts/sellers' },
    { icon: Bike, tone: 'bg-teal-100 text-teal-700', text: `${num(metrics.pendingCaptainPayoutsCount || 0)} captain payout request(s)`, count: metrics.pendingCaptainPayoutsCount || 0, to: '/super-admin/payouts/captains' },
    { icon: UserCheck, tone: 'bg-sky-100 text-sky-700', text: `${num(sellersPending + captainsPending)} seller/captain account(s) awaiting approval`, count: sellersPending + captainsPending, to: '/super-admin/people' },
    { icon: Hourglass, tone: 'bg-amber-100 text-amber-700', text: `${inr(dueTotal / 100)} still owed on purchases`, count: dueTotal, to: '/super-admin/seller-purchases' },
    { icon: PackageX, tone: 'bg-rose-100 text-rose-700', text: `${num(catalogue.outOfStock)} published product(s) out of stock`, count: catalogue.outOfStock, to: '/super-admin/inventory' },
    { icon: PackageMinus, tone: 'bg-orange-100 text-orange-700', text: `${num(catalogue.lowStock)} product(s) running low`, count: catalogue.lowStock, to: '/super-admin/inventory' },
  ].filter((a) => a.count > 0);

  const trendTable = { head: ['Date', 'Orders', 'Revenue'], rows: shown.map((d) => [d.date, num(d.orders), inr(d.revenue)]) };

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-2.5">
        <Tile icon={IndianRupee} label="Revenue (30 days)" value={inrCompact(rev30)} change={revChange} changeLabel="vs previous 15 days" bg="bg-gradient-to-br from-sky-50 to-blue-100/70" iconBg="bg-blue-200/70 text-blue-700" onClick={() => navigate('/super-admin/payments')} />
        <Tile icon={ShoppingBag} label="Orders (30 days)" value={num(ord30)} change={ordChange} changeLabel="vs previous 15 days" bg="bg-gradient-to-br from-emerald-50 to-teal-100/70" iconBg="bg-emerald-200/70 text-emerald-700" onClick={() => navigate('/super-admin/payments')} />
        <Tile icon={ShoppingCart} label="Purchases this month" value={inrCompact(mSum(lastM) / 100)} change={buyChange} changeLabel="vs last month" goodWhenUp={false} bg="bg-gradient-to-br from-orange-50 to-amber-100/70" iconBg="bg-orange-200/70 text-orange-700" onClick={() => navigate('/super-admin/seller-purchases')} />
        <Tile icon={Wallet} label="Platform commission" value={inrCompact(metrics.totalPlatformCommission || 0)} note={`${inr(metrics.totalOutstandingLiabilities || 0)} held in wallets`} bg="bg-gradient-to-br from-rose-50 to-pink-100/70" iconBg="bg-rose-200/70 text-rose-700" onClick={() => navigate('/super-admin/transactions')} />
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-6 gap-3">
        <MiniStat icon={ShoppingBag} label="Orders today" value={num(sales.todayOrders)} hint={inr(sales.todayRevenue)} tone="bg-sky-100 text-sky-700" />
        <MiniStat icon={Store} label="Sellers online" value={`${num(people.sellers.online)} / ${num(sellersTotal)}`} tone="bg-orange-100 text-orange-700" onClick={() => navigate('/super-admin/people')} />
        <MiniStat icon={Bike} label="Captains online" value={`${num(people.captains.online)} / ${num(captainsTotal)}`} tone="bg-teal-100 text-teal-700" onClick={() => navigate('/super-admin/people')} />
        <MiniStat icon={Package} label="Total products" value={num(sum(pubs))} hint={`${num(published)} live · ${num(pubs.Draft || 0)} draft`} tone="bg-violet-100 text-violet-700" onClick={() => navigate('/super-admin/inventory')} />
        <MiniStat icon={Users} label="Customers" value={people.users.total == null ? '—' : num(people.users.total)} hint={people.users.total == null ? 'All Brands view' : `+${num(people.users.newThisWeek)} this week`} tone="bg-indigo-100 text-indigo-700" />
        <MiniStat icon={Users} label="Employees" value={num(team.employees)} hint={`${num(present)} in today`} tone="bg-pink-100 text-pink-700" onClick={() => navigate('/super-admin/employees/dashboard')} />
      </div>

      <ProfitLoss byMonth={purchases.byMonth} />

      <div className="grid grid-cols-1 xl:grid-cols-3 gap-4 items-start">
        <div className="xl:col-span-2 space-y-4 min-w-0">
        <Card>
          <div className="flex items-start justify-between gap-3 mb-3">
            <div className="min-w-0">
              <h3 className="m-0 text-[15px] font-extrabold text-slate-900">Sales overview</h3>
              <p className="m-0 mt-0.5 text-[12.5px] text-slate-500">{metric === 'revenue' ? `${inr(shownRev)} from ${num(shownOrd)} orders, ${rangeLabel}` : `${num(shownOrd)} orders worth ${inr(shownRev)}, ${rangeLabel}`}</p>
            </div>
            <div className="flex items-center gap-2 shrink-0"><select value={range} onChange={(e) => setRange(e.target.value)} className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-[12.5px] font-semibold text-slate-700 cursor-pointer"><option value="7">Last 7 days</option><option value="15">Last 15 days</option><option value="30">Last 30 days</option><option value="this">This month</option><option value="last">Last month</option><option value="90">Last 90 days</option></select><div className="inline-flex rounded-lg border border-slate-200 p-0.5 text-[12.5px] font-semibold bg-white">
              {[['revenue', 'Revenue'], ['orders', 'Orders']].map(([k, l]) => (
                <button key={k} type="button" onClick={() => setMetric(k)} className={`px-3 py-1 rounded-md border-0 cursor-pointer ${metric === k ? 'bg-blue-600 text-white' : 'bg-transparent text-slate-600'}`}>{l}</button>
              ))}
            </div></div>
          </div>
          <TrendChart points={shown} valueKey={metric} color={metric === 'revenue' ? C.blue : C.aqua} format={(v, axis) => (metric === 'revenue' ? (axis ? inrCompact(v) : inr(v)) : num(v))} />
          <details className="mt-3 text-[12.5px]"><summary className="cursor-pointer font-semibold text-slate-500 select-none">View as table</summary>
            <div className="mt-2 overflow-x-auto max-h-60"><table className="w-full text-left border-collapse"><thead><tr>{trendTable.head.map((h) => <th key={h} className="py-1.5 pr-3 font-semibold text-slate-500 border-b border-slate-200">{h}</th>)}</tr></thead><tbody>{trendTable.rows.map((r, i) => <tr key={i}>{r.map((c, j) => <td key={j} className="py-1.5 pr-3 border-b border-slate-100">{c}</td>)}</tr>)}</tbody></table></div>
          </details>
        </Card>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <Card>
          <CardHead title="Sales vs purchases" />
          <p className="m-0 -mt-2 mb-2 text-[12.5px] text-slate-500">Last 6 months</p>
          <div className="flex gap-4 mb-2 text-[12.5px] text-slate-700"><span className="flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-sm" style={{ background: C.aqua }} />Sales</span><span className="flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-sm" style={{ background: C.blue }} />Purchases</span></div>
          <GroupedBars rows={purchases.byMonth.map((r) => ({ label: monthLabel(r.month), a: r.sales, b: (r.admin + r.seller + r.dung) / 100 }))} />
        </Card>
        <Card>
          <CardHead title="Targets & progress" />
          <div className="space-y-4">
            <Goal label="Orders completed" icon={CheckCircle2} tone="bg-emerald-100 text-emerald-700" bar={C.aqua} done={done} total={sum(st)} text={`${num(done)} of ${num(sum(st))} orders`} />
            <Goal label="Sellers online" icon={Store} tone="bg-orange-100 text-orange-700" bar={C.orange} done={people.sellers.online} total={sellersTotal} text={`${num(people.sellers.online)} of ${num(sellersTotal)} sellers`} />
            <Goal label="Products in stock" icon={ShoppingBag} tone="bg-sky-100 text-sky-700" bar={C.blue} done={inStock} total={published} text={`${num(inStock)} of ${num(published)} published`} />
            <Goal label="Staff present today" icon={Users} tone="bg-pink-100 text-pink-700" bar={C.yellow} done={present} total={team.employees} text={`${num(present)} of ${num(team.employees)} employees`} />
            <Goal label="Tasks completed" icon={CheckCircle2} tone="bg-indigo-100 text-indigo-700" bar={C.blue} done={taskDone} total={sum(tsk)} text={`${num(taskDone)} of ${num(sum(tsk))} tasks`} />
          </div>
        </Card>
          </div>
        <Card className="overflow-hidden">
          <CardHead title="Recent transactions" to="/super-admin/transactions" />
          <div className="overflow-x-auto">
            <table className="w-full text-left text-[13px] border-collapse">
              <thead><tr className="text-slate-500 bg-slate-50/80">{['Date', 'Party', 'Category', 'Amount', 'Status'].map((h) => <th key={h} className="py-2 px-3 font-semibold first:rounded-l-lg last:rounded-r-lg">{h}</th>)}</tr></thead>
              <tbody>
                {ledger.length === 0 ? <tr><td colSpan={5} className="py-8 text-center text-slate-400">No ledger entries yet.</td></tr> : ledger.slice(0, 8).map((t) => {
                  const credit = t.type === 'CREDIT';
                  return (
                    <tr key={t._id} className="border-b border-slate-100 last:border-0">
                      <td className="py-2.5 px-3 text-slate-600 whitespace-nowrap">{new Date(t.createdAt).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })}</td>
                      <td className="py-2.5 px-3 font-semibold text-slate-800">{t.entityName || pretty(t.entityType)}</td>
                      <td className="py-2.5 px-3"><span className="px-2.5 py-0.5 rounded-full text-[11.5px] font-semibold bg-blue-50 text-blue-700">{pretty(t.category)}</span></td>
                      <td className={`py-2.5 px-3 font-bold whitespace-nowrap ${credit ? 'text-emerald-600' : 'text-rose-600'}`}>{credit ? '+' : '−'} {inr(t.amount)}</td>
                      <td className="py-2.5 px-3"><span className="px-2.5 py-0.5 rounded-full text-[11.5px] font-semibold bg-emerald-50 text-emerald-700">{pretty(t.status || 'Success')}</span></td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </Card>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <Card>
          <CardHead title="Top products" />
          {sales.topProducts.length ? <HBars rows={sales.topProducts.map((p) => ({ label: p.name, value: p.revenue }))} color={C.blue} format={inrCompact} /> : <Empty>No sales yet</Empty>}
        </Card>
        <Card>
          <CardHead title="How customers pay" />
          {sales.payment.length ? <HBars rows={sales.payment.map((p) => ({ label: pretty(p.method), value: p.amount }))} color={C.orange} format={inrCompact} /> : <Empty>No orders yet</Empty>}
        </Card>
          </div>
        </div>
        <div className="space-y-4 min-w-0">
        <Card>
          <CardHead title="Order breakdown" to="/super-admin/orders" />
          <p className="m-0 -mt-2 mb-3 text-[12.5px] text-slate-500">Orders placed in the last 30 days</p>
          {sum(st) ? <Donut parts={statusParts} center={num(sum(st))} sub="orders" /> : <Empty>No orders in the last 30 days</Empty>}
        </Card>
          <Card>
            <CardHead title="Recent activity" to="/super-admin/transactions" />
            {ledger.length === 0 ? <Empty>Nothing yet</Empty> : (
              <ul className="m-0 p-0 list-none space-y-3">
                {ledger.slice(0, 4).map((t) => {
                  const credit = t.type === 'CREDIT';
                  return (
                    <li key={t._id} className="flex items-center gap-3">
                      <span className={`w-9 h-9 shrink-0 rounded-xl flex items-center justify-center ${credit ? 'bg-emerald-100 text-emerald-700' : 'bg-rose-100 text-rose-700'}`}>{credit ? <ArrowUpRight className="w-4.5 h-4.5" /> : <ArrowDownRight className="w-4.5 h-4.5" />}</span>
                      <div className="min-w-0 flex-1"><p className="m-0 text-[13px] font-bold text-slate-900 truncate">{pretty(t.category)}</p><p className="m-0 text-[11.5px] text-slate-400 truncate">{t.entityName || pretty(t.entityType)}</p></div>
                      <b className={`text-[13px] shrink-0 ${credit ? 'text-emerald-600' : 'text-rose-600'}`}>{credit ? '+' : '−'} {inr(t.amount)}</b>
                    </li>
                  );
                })}
              </ul>
            )}
          </Card>
          <Card>
            <CardHead title="Needs your attention" />
            {attention.length === 0 ? <div className="flex items-center gap-2 text-[13px] text-emerald-700"><CheckCircle2 className="w-4.5 h-4.5" /> All clear, nothing is waiting.</div> : (
              <ul className="m-0 p-0 list-none space-y-2.5">
                {attention.map((a) => (
                  <li key={a.text}>
                    <button type="button" onClick={() => navigate(a.to)} className="w-full bg-transparent border-0 p-0 cursor-pointer flex items-center gap-3 text-left">
                      <span className={`w-9 h-9 shrink-0 rounded-xl flex items-center justify-center ${a.tone}`}><a.icon className="w-4.5 h-4.5" /></span>
                      <span className="flex-1 text-[13px] font-semibold text-slate-800">{a.text}</span>
                      <ChevronRight className="w-4 h-4 text-slate-400 shrink-0" />
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        <Card>
          <CardHead title="Network & catalogue" />
          <div className="space-y-4">
            <div><p className="m-0 mb-1.5 text-[12.5px] font-semibold text-slate-600">Sellers</p><SplitBar parts={toParts(people.sellers.status)} /></div>
            <div><p className="m-0 mb-1.5 text-[12.5px] font-semibold text-slate-600">Captains</p><SplitBar parts={toParts(people.captains.status)} /></div>
            <div><p className="m-0 mb-1.5 text-[12.5px] font-semibold text-slate-600">Published products by stock</p><SplitBar parts={stockParts} /></div>
          </div>
        </Card>
        </div>
      </div>

      <section className="rounded-2xl bg-gradient-to-br from-pink-50 via-white to-violet-50 border border-white shadow-[0_2px_14px_rgba(30,64,120,0.07)] p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
          <div>
            <h3 className="m-0 text-[15px] font-extrabold text-slate-900">Employees</h3>
            <p className="m-0 text-[12.5px] text-slate-500">Staff linked to {brandName || 'this brand'} · {num(team.employees)} active</p>
          </div>
          <div className="flex gap-2">
            <button type="button" onClick={() => navigate('/super-admin/employees/directory')} className="px-3 py-1.5 rounded-lg bg-white border border-slate-200 text-[12.5px] font-bold text-slate-700 cursor-pointer">Directory</button>
            <button type="button" onClick={() => navigate('/super-admin/employees/tasks')} className="px-3 py-1.5 rounded-lg bg-indigo-600 border-0 text-[12.5px] font-bold text-white cursor-pointer">Tasks</button>
          </div>
        </div>

        <div className="grid grid-cols-2 md:grid-cols-5 gap-2.5 mb-4">
          {[
            // each tile opens its page already filtered to what was counted
            ['Active staff', team.employees, 'bg-pink-100 text-pink-800', 'directory', { status: 'CURRENT' }],
            ['Present today', pick(att, /present|late|half/i), 'bg-emerald-100 text-emerald-800', 'attendance', { status: 'IN' }],
            ['Absent today', pick(att, /absent/i), 'bg-rose-100 text-rose-800', 'attendance', { status: 'Absent' }],
            ['On leave', pick(att, /leave/i) || (team.byStatus?.['On Leave'] || 0), 'bg-amber-100 text-amber-800', 'leaves'],
            ['Overdue tasks', team.overdueTasks || 0, 'bg-orange-100 text-orange-800', 'tasks', { filter: 'OVERDUE' }],
          ].map(([l, v, tone, page, state]) => (
            <button key={l} type="button" data-testid={`emp-tile-${page}`} onClick={() => navigate(`/super-admin/employees/${page}`, { state })} className={`block w-full text-left border-0 rounded-xl px-3 py-2.5 cursor-pointer transition hover:-translate-y-0.5 hover:shadow-md ${tone}`}><span className="block text-[11.5px] font-semibold opacity-80">{l}</span><span className="block text-[20px] font-extrabold">{num(v)}</span></button>
          ))}
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
          <div className="bg-white/90 rounded-xl border border-slate-100 p-4">
            <p className="m-0 mb-2.5 text-[13px] font-extrabold text-slate-800">By department</p>
            {team.byDepartment?.length ? <HBars rows={team.byDepartment.map((d) => ({ label: d.department, value: d.count }))} color={C.blue} /> : <Empty>No employees yet</Empty>}
          </div>
          <div className="bg-white/90 rounded-xl border border-slate-100 p-4">
            <p className="m-0 mb-2.5 text-[13px] font-extrabold text-slate-800">Attendance today</p>
            {sum(att) ? <Donut parts={Object.entries(att).map(([k, v], i) => ({ label: pretty(k), value: v, color: PALETTE[i % PALETTE.length] }))} center={num(sum(att))} sub="marked" /> : <Empty>No check-ins yet</Empty>}
          </div>
          <div className="bg-white/90 rounded-xl border border-slate-100 p-4">
            <p className="m-0 mb-2.5 text-[13px] font-extrabold text-slate-800">Tasks by status</p>
            {sum(tsk) ? <HBars rows={Object.entries(tsk).map(([k, v]) => ({ label: pretty(k), value: v }))} color={C.aqua} /> : <Empty>No tasks</Empty>}
          </div>
        </div>

        <div className="mt-4 bg-white/90 rounded-xl border border-slate-100 p-4 overflow-x-auto">
          <p className="m-0 mb-2 text-[13px] font-extrabold text-slate-800">Latest team members</p>
          {team.recent?.length ? (
            <table className="w-full text-left text-[13px] border-collapse">
              <thead><tr className="text-slate-500"><th className="py-1.5 pr-3 font-semibold">Employee</th><th className="py-1.5 pr-3 font-semibold">Department</th><th className="py-1.5 pr-3 font-semibold">Brand</th><th className="py-1.5 pr-3 font-semibold">Joined</th><th className="py-1.5 font-semibold">Today</th></tr></thead>
              <tbody>
                {team.recent.map((e) => {
                  const good = /present|late|half/i.test(e.today); const bad = /absent/i.test(e.today);
                  return (
                    <tr key={e.id} className="border-t border-slate-100">
                      <td className="py-2 pr-3"><div className="flex items-center gap-2.5 min-w-0">
                        {e.avatar ? <img src={e.avatar} alt="" className="w-8 h-8 rounded-full object-cover shrink-0" /> : <span className="w-8 h-8 rounded-full bg-indigo-100 text-indigo-700 font-bold text-[12px] flex items-center justify-center shrink-0">{(e.name || '?').slice(0, 1).toUpperCase()}</span>}
                        <span className="min-w-0"><span className="block font-bold text-slate-900 truncate">{e.name}</span><span className="block text-[11.5px] text-slate-400 truncate">{e.designation}</span></span>
                      </div></td>
                      <td className="py-2 pr-3 text-slate-600">{e.department}</td>
                      <td className="py-2 pr-3 text-slate-600" data-testid="team-brand">{e.brand || '—'}</td>
                      <td className="py-2 pr-3 text-slate-600 whitespace-nowrap">{e.joiningDate ? new Date(e.joiningDate).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }) : '—'}</td>
                      <td className="py-2"><span className={`px-2.5 py-0.5 rounded-full text-[11.5px] font-semibold ${good ? 'bg-emerald-50 text-emerald-700' : bad ? 'bg-rose-50 text-rose-700' : 'bg-slate-100 text-slate-600'}`}>{e.today}</span></td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          ) : <Empty>No employees linked to this brand yet</Empty>}
        </div>
      </section>
    </div>
  );
};
