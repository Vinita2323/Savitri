import React, { useState, useEffect, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { SuperAdminHeader } from '../components/SuperAdminHeader';
import { LineMonths, Empty, inr } from '../components/dashboard/DashCharts';
import { DashboardOverview } from '../components/dashboard/DashboardOverview';
import { superAdminService } from '../../../services/superAdminService';
import {
  DollarSign,
  TrendingUp,
  Store,
  Truck,
  ArrowUpRight,
  Clock,
  CheckCircle,
  AlertTriangle,
  RotateCcw,
  Percent,
  Wallet,
  Building2,
  Landmark,
  Calendar,
  Layers,
  ArrowRight,
  Loader2,
  RefreshCw,
} from 'lucide-react';

import { useSuperAdmin } from '../context/SuperAdminContext';

export const SuperAdminDashboard = () => {
  const navigate = useNavigate();
  const { selectedBrandId, selectedBrand } = useSuperAdmin();
  const hour = new Date().getHours();
  const greeting = hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening';
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [data, setData] = useState(null);
  const [overview, setOverview] = useState(null);
  const [error, setError] = useState(null);

  const fetchData = useCallback(async (isManual = false) => {
    if (isManual) setRefreshing(true);
    else {
      setLoading(true);
      setData(null); // Prevent previous brand's data from flashing
      setOverview(null);
    }
    setError(null);

    try {
      const [res, ov] = await Promise.allSettled([
        superAdminService.getDashboardMetrics({ brandId: selectedBrandId }),
        superAdminService.getDashboardOverview({ brandId: selectedBrandId }),
      ]);
      if (res.status === 'fulfilled' && res.value.success) setData(res.value);
      if (ov.status === 'fulfilled' && ov.value.success) setOverview(ov.value);
      if (res.status === 'rejected' && ov.status === 'rejected') throw res.reason;
    } catch (err) {
      console.error('Super Admin Metrics Error:', err);
      setError(err.response?.data?.message || err.message || 'Failed to load financial metrics');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [selectedBrandId]);

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  const metrics = data?.metrics || {};
  const monthlyChartData = data?.monthlyChartData || [];
  const recentLedger = data?.recentLedger || [];

  const rs = (n) => `₹${Number(n || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  const financeCards = [
    { label: 'Platform commission', value: rs(metrics.totalPlatformCommission), hint: 'Net platform realized revenue', Icon: Percent, bg: 'bg-emerald-50 border-emerald-200', icon: 'bg-emerald-200/70 text-emerald-800', to: '/super-admin/transactions' },
    { label: 'Seller earnings', value: rs(metrics.totalSellerEarnings), hint: 'Cumulative seller share', Icon: Store, bg: 'bg-blue-50 border-blue-200', icon: 'bg-blue-200/70 text-blue-800', to: '/super-admin/payouts/sellers' },
    { label: 'Captain earnings', value: rs(metrics.totalCaptainEarnings), hint: 'Delivery & transport fees', Icon: Truck, bg: 'bg-amber-50 border-amber-200', icon: 'bg-amber-200/70 text-amber-800', to: '/super-admin/payouts/captains' },
    { label: 'Outstanding liabilities', value: rs(metrics.totalOutstandingLiabilities), hint: 'Held in seller & captain wallets', Icon: Wallet, bg: 'bg-orange-50 border-orange-200', icon: 'bg-orange-200/70 text-orange-800', to: '/super-admin/cash-bank' },
    { label: 'Pending seller payouts', value: rs(metrics.totalPendingSellerPayouts), hint: `${metrics.pendingSellerPayoutsCount || 0} requests awaiting review`, Icon: Clock, bg: 'bg-purple-50 border-purple-200', icon: 'bg-purple-200/70 text-purple-800', to: '/super-admin/payouts/sellers' },
    { label: 'Pending captain payouts', value: rs(metrics.totalPendingCaptainPayouts), hint: `${metrics.pendingCaptainPayoutsCount || 0} requests awaiting review`, Icon: Clock, bg: 'bg-indigo-50 border-indigo-200', icon: 'bg-indigo-200/70 text-indigo-800', to: '/super-admin/payouts/captains' },
    { label: 'Completed payouts', value: rs(metrics.totalCompletedPayouts), hint: `${metrics.totalCompletedPayoutsCount || 0} successfully settled`, Icon: CheckCircle, bg: 'bg-teal-50 border-teal-200', icon: 'bg-teal-200/70 text-teal-800', to: '/super-admin/payouts/sellers' },
    { label: 'Pending settlements', value: rs(metrics.totalPendingSettlements), hint: `${metrics.pendingSettlementsCount || 0} orders in delivery transit`, Icon: Layers, bg: 'bg-yellow-50 border-yellow-200', icon: 'bg-yellow-200/70 text-yellow-800', to: '/super-admin/seller-settlements' },
    { label: "Today's transactions", value: rs(metrics.todayTransactionsVolume), hint: `${metrics.todayTransactionsCount || 0} orders processed today`, Icon: Calendar, bg: 'bg-sky-50 border-sky-200', icon: 'bg-sky-200/70 text-sky-800', to: '/super-admin/transactions' },
    { label: "Today's payouts settled", value: rs(metrics.todayPayoutsAmount), hint: `${metrics.todayPayoutsCount || 0} payouts completed today`, Icon: CheckCircle, bg: 'bg-lime-50 border-lime-200', icon: 'bg-lime-200/70 text-lime-800', to: '/super-admin/payouts/sellers' },
    { label: 'Total refunds', value: rs(metrics.totalRefundsAmount), hint: `${metrics.totalRefundsCount || 0} completed refund requests`, Icon: RotateCcw, bg: 'bg-rose-50 border-rose-200', icon: 'bg-rose-200/70 text-rose-800', to: '/super-admin/refunds' },
    { label: 'Liability split', value: rs(metrics.sellerOutstandingLiability), hint: `Sellers · Captains ${rs(metrics.captainOutstandingLiability)}`, Icon: Building2, bg: 'bg-cyan-50 border-cyan-200', icon: 'bg-cyan-200/70 text-cyan-800', to: '/super-admin/cash-bank' },
  ];

  const maxChartVolume = Math.max(
    ...(monthlyChartData.map((d) => Number(d.volume) || 0)),
    1
  );

  return (
    <div className="flex min-h-full w-full min-w-0 flex-1 flex-col bg-gradient-to-b from-[#eef4ff] via-[#f6f9ff] to-[#f8fafc] font-sans text-slate-800">
      <SuperAdminHeader
        title="Dashboard"
        subtitle="Sales, people, stock, purchases and finance at a glance"
        onRefresh={() => fetchData(true)}
        refreshing={refreshing}
      />

      <div className="w-full min-w-0 flex-1 space-y-6 p-4 sm:p-6 lg:p-8">
        {error && (
          <div className="p-4 bg-rose-50 border border-rose-200 rounded-md text-rose-800 text-xs font-semibold flex items-center justify-between shadow-2xs">
            <span>{error}</span>
            <button
              onClick={() => fetchData(true)}
              className="underline bg-transparent border-none text-rose-700 cursor-pointer font-bold"
            >
              Retry
            </button>
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="m-0 text-2xl font-extrabold text-slate-900">{greeting}, Super Admin!</h2>
            <p className="m-0 text-[13.5px] text-slate-500">Here is what is happening across {selectedBrand?.name || 'all brands'} today.</p>
          </div>
          <span className="inline-flex items-center gap-2 rounded-xl border border-white bg-white/90 px-3.5 py-2 text-[13px] font-semibold text-slate-700 shadow-[0_2px_14px_rgba(30,64,120,0.07)]"><Calendar size={15} className="text-blue-600" />{new Date().toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' })}</span>
        </div>
        {loading ? (
          // show nothing half-filled: the whole page appears once, with its real numbers
          <div data-testid="dash-loading" className="flex min-h-[50vh] items-center justify-center gap-2 text-sm font-semibold text-slate-500"><Loader2 size={18} className="animate-spin" /> Loading dashboard...</div>
        ) : (
        <>
        {overview && <DashboardOverview overview={overview} metrics={metrics} ledger={recentLedger} brandName={selectedBrand?.name} />}
        <h2 className="m-0 pt-4 text-lg font-extrabold text-slate-900">Finance details</h2>

        {/* 1. Treasury banner */}
        <div className="rounded-xl bg-gradient-to-r from-sky-100 via-indigo-100 to-violet-100 border border-white shadow-[0_2px_10px_rgba(30,64,120,0.08)] px-4 py-3 flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0 flex items-center gap-3">
            <span className="w-10 h-10 shrink-0 rounded-xl bg-white/80 text-indigo-600 flex items-center justify-center"><Landmark size={19} /></span>
            <div className="min-w-0">
              <p className="m-0 text-[11px] font-bold uppercase tracking-wide text-indigo-700">Central treasury</p>
              <h2 className="m-0 text-[19px] leading-tight font-extrabold text-slate-900 truncate">
                Platform gross revenue: {inr(metrics.totalPlatformRevenue)}
              </h2>
              <p className="m-0 text-[12px] text-slate-600">
                {metrics.totalCustomerTransactions || 0} customer orders · commission realized <b className="text-emerald-700">{inr(metrics.totalPlatformCommission)}</b>
              </p>
            </div>
          </div>
          <button
            onClick={() => navigate('/super-admin/payouts/sellers')}
            className="px-3.5 py-2 bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-xs rounded-lg border-none cursor-pointer flex items-center gap-1.5 shadow-sm transition active:scale-95"
          >
            <ArrowUpRight size={15} />
            <span>Seller payouts</span>
          </button>
        </div>

        {/* 2. Key Metrics Grid (12 Primary Cards) */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5">
          {financeCards.map((c) => (
            <button
              key={c.label}
              type="button"
              onClick={() => navigate(c.to)}
              className={`text-left rounded-xl border px-3 py-2.5 flex items-center gap-3 min-w-0 cursor-pointer shadow-xs hover:shadow-md hover:-translate-y-px transition ${c.bg}`}
            >
              <span className={`w-9 h-9 shrink-0 rounded-lg flex items-center justify-center ${c.icon}`}><c.Icon size={17} /></span>
              <span className="min-w-0 flex-1">
                <span className="block text-[11px] font-bold uppercase tracking-wide text-slate-600 truncate">{c.label}</span>
                <span className="block text-[18px] leading-tight font-extrabold text-slate-900 truncate">{c.value}</span>
                <span className="block text-[11px] text-slate-600 truncate">{c.hint}</span>
              </span>
              <ArrowRight size={14} className="text-slate-400 shrink-0" />
            </button>
          ))}
        </div>

        {/* 3. Monthly Volume Visual & Liabilities Split */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          {/* Monthly Transaction Volume Chart */}
          <div className="lg:col-span-2 bg-white border border-white rounded-2xl p-5 shadow-[0_2px_14px_rgba(30,64,120,0.07)]">
            <div className="flex items-start justify-between gap-3 mb-2">
              <div>
                <h3 className="text-[15px] font-extrabold text-slate-900 m-0">Monthly transaction volume</h3>
                <p className="text-[12.5px] text-slate-500 m-0 mt-0.5">Order value processed by the platform, last 6 months</p>
              </div>
              <div className="text-right shrink-0">
                <p className="m-0 text-[11.5px] text-slate-500">6-month total</p>
                <p className="m-0 text-[18px] font-extrabold text-slate-900">{inr(monthlyChartData.reduce((t, d) => t + (Number(d.volume) || 0), 0))}</p>
              </div>
            </div>
            {monthlyChartData.length ? <LineMonths rows={monthlyChartData.map((d) => ({ label: d.month, value: d.volume }))} /> : <Empty>No data yet</Empty>}
          </div>

          {/* Quick Payout Approval Direct Action */}
          <div className="bg-white border border-slate-200/80 rounded-lg p-6 shadow-xs space-y-5 flex flex-col justify-between">
            <div className="space-y-3">
              <h3 className="text-base font-black text-[#1A2E0A] m-0">Payout Approval Queue</h3>
              <p className="text-xs text-slate-500 m-0 leading-relaxed">
                Requires Super Admin authorization before money can be released from platform accounts.
              </p>

              <div className="space-y-3 pt-2">
                <div
                  onClick={() => navigate('/super-admin/payouts/sellers')}
                  className="p-3.5 bg-slate-50 hover:bg-slate-100 border border-slate-200 rounded-md cursor-pointer transition-all flex items-center justify-between shadow-2xs"
                >
                  <div className="flex items-center gap-3">
                    <div className="p-2 rounded-md bg-purple-100 text-purple-700">
                      <Store size={18} />
                    </div>
                    <div>
                      <p className="text-xs font-extrabold text-slate-900 m-0">Seller Payouts</p>
                      <p className="text-[11px] text-slate-500 m-0">
                        {metrics.pendingSellerPayoutsCount || 0} Pending Requests
                      </p>
                    </div>
                  </div>
                  <span className="text-sm font-black text-purple-700">
                    ₹{Number(metrics.totalPendingSellerPayouts || 0).toFixed(2)}
                  </span>
                </div>

                <div
                  onClick={() => navigate('/super-admin/payouts/captains')}
                  className="p-3.5 bg-slate-50 hover:bg-slate-100 border border-slate-200 rounded-md cursor-pointer transition-all flex items-center justify-between shadow-2xs"
                >
                  <div className="flex items-center gap-3">
                    <div className="p-2 rounded-md bg-indigo-100 text-indigo-700">
                      <Truck size={18} />
                    </div>
                    <div>
                      <p className="text-xs font-extrabold text-slate-900 m-0">Captain Payouts</p>
                      <p className="text-[11px] text-slate-500 m-0">
                        {metrics.pendingCaptainPayoutsCount || 0} Pending Requests
                      </p>
                    </div>
                  </div>
                  <span className="text-sm font-black text-indigo-700">
                    ₹{Number(metrics.totalPendingCaptainPayouts || 0).toFixed(2)}
                  </span>
                </div>
              </div>
            </div>

            <button
              onClick={() => navigate('/super-admin/payouts/sellers')}
              className="w-full py-2.5 bg-[#1A2E0A] hover:bg-[#003837] text-white font-extrabold text-xs rounded-xl border-none cursor-pointer flex items-center justify-center gap-2 transition-all shadow-xs active:scale-95"
            >
              <span>View Seller Payouts</span>
              <ArrowRight size={14} />
            </button>
          </div>
        </div>

        {/* 4. Recent Central Ledger Entries */}
        <div className="bg-white border border-slate-200/80 rounded-lg p-6 shadow-xs space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="text-base font-black text-[#1A2E0A] m-0">Recent Central Ledger Entries</h3>
              <p className="text-xs text-slate-500 m-0">Immutable, audited real-time platform financial movements</p>
            </div>
            <button
              onClick={() => navigate('/super-admin/transactions')}
              className="text-xs text-[#F7941D] hover:text-[#ea4e00] font-bold bg-transparent border-none cursor-pointer flex items-center gap-1"
            >
              <span>View Full Ledger</span>
              <ArrowRight size={14} />
            </button>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="bg-slate-50/80 border-b border-slate-200/80 text-slate-500 uppercase tracking-wider font-extrabold text-[10.5px]">
                  <th className="py-3 px-3">Txn ID</th>
                  <th className="py-3 px-3">Category</th>
                  <th className="py-3 px-3">Party</th>
                  <th className="py-3 px-3">Amount</th>
                  <th className="py-3 px-3">Type</th>
                  <th className="py-3 px-3">Status</th>
                  <th className="py-3 px-3">Date & Time</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {recentLedger.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="py-8 text-center text-slate-400 font-medium">
                      No central ledger transactions recorded yet.
                    </td>
                  </tr>
                ) : (
                  recentLedger.map((txn) => (
                    <tr key={txn._id} className="hover:bg-slate-50/70 transition-colors">
                      <td className="py-3 px-3 font-mono font-bold text-[#F7941D]">{txn.transactionId}</td>
                      <td className="py-3 px-3 font-semibold text-slate-800">{txn.category?.replace(/_/g, ' ')}</td>
                      <td className="py-3 px-3 text-slate-600">{txn.entityName || txn.entityType}</td>
                      <td className="py-3 px-3 font-black text-slate-900 font-mono">₹{Number(txn.amount || 0).toFixed(2)}</td>
                      <td className="py-3 px-3">
                        <span
                          className={`px-2 py-0.5 rounded-full font-extrabold font-mono text-[10px] ${
                            txn.type === 'CREDIT'
                              ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                              : 'bg-rose-50 text-rose-800 border border-rose-200'
                          }`}
                        >
                          {txn.type}
                        </span>
                      </td>
                      <td className="py-3 px-3">
                        <span className="px-2 py-0.5 rounded-full font-bold text-[10px] bg-emerald-50 text-emerald-800 border border-emerald-200">
                          {txn.status || 'SUCCESS'}
                        </span>
                      </td>
                      <td className="py-3 px-3 text-slate-500 font-mono text-[11px]">
                        {new Date(txn.createdAt).toLocaleString('en-IN')}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
        </>
        )}
      </div>
    </div>
  );
};
