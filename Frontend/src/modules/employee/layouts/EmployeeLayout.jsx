import DailyTaskBrief from '../components/DailyTaskBrief';
import React, { useEffect, useState } from 'react';
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { Bell, CalendarCheck, CalendarDays, Camera, CheckSquare, ClipboardList, Clock, LayoutDashboard, FolderOpen, Leaf, LogOut, MoreHorizontal, User, Wallet, X } from 'lucide-react';
import { useEmployeeAuth } from '../context/EmployeeAuthContext';
import useEmployeeNotifications from '../hooks/useEmployeeNotifications';
import { PushPrompt } from '../components/PushWidgets';
import { SelfieProvider, useSelfie } from '../context/SelfieContext';
import { SelfieChecking, SelfieGate, SelfieReminderBanner } from '../components/SelfieWidgets';

// Desktop sidebar shows everything; the phone's bottom bar keeps four everyday tabs plus a More menu
// (notifications live behind the bell, the profile behind the avatar).
const SIDEBAR_NAV = [
  { to: '/employee/dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { to: '/employee/attendance', label: 'Attendance', icon: Clock },
  { to: '/employee/selfie', label: 'Selfie Verification', icon: Camera },
  { to: '/employee/salary', label: 'My Salary', icon: Wallet },
  { to: '/employee/tasks', label: 'My Tasks', icon: CheckSquare },
  { to: '/employee/leaves', label: 'Leave', icon: CalendarCheck },
  { to: '/employee/holidays', label: 'Holidays', icon: CalendarDays },
  // Hidden for now: dung entries are made from a farmer's card in Purchases & Farmers, which still opens the page
  // { to: '/employee/dung-purchase', label: 'Dung Purchase', icon: Leaf },
  { to: '/employee/farmer-logs', label: 'Purchases & Farmers', icon: ClipboardList },
  { to: '/employee/documents', label: 'My Documents', icon: FolderOpen },
  { to: '/employee/notifications', label: 'Notifications', icon: Bell },
  { to: '/employee/profile', label: 'My Profile', icon: User },
];
const TABS = [
  { to: '/employee/dashboard', label: 'Home', icon: LayoutDashboard },
  { to: '/employee/attendance', label: 'Attendance', icon: Clock },
  { to: '/employee/salary', label: 'Salary', icon: Wallet },
  { to: '/employee/tasks', label: 'Tasks', icon: CheckSquare },
];
// everything else on the phone lives behind "More"
const MORE = SIDEBAR_NAV.filter((n) => !TABS.some((t) => t.to === n.to) && n.to !== '/employee/dashboard');

export default function EmployeeLayout() {
  return (
    <SelfieProvider>
      <EmployeeLayoutInner />
    </SelfieProvider>
  );
}

function EmployeeLayoutInner() {
  const { employee, logout } = useEmployeeAuth();
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const [moreOpen, setMoreOpen] = useState(false);
  useEffect(() => { setMoreOpen(false); }, [pathname]);
  const moreActive = MORE.some((m) => pathname.startsWith(m.to));
  const unread = useEmployeeNotifications(employee?._id || employee?.id || employee?.employeeId);
  const { status: selfieStatus, loaded: selfieLoaded, error: selfieError, refresh: refreshSelfie, needsAction } = useSelfie();
  // The app stays closed until today's login selfie exists (or the server says none is needed)
  const gateOpen = selfieLoaded && selfieStatus?.required && selfieStatus?.loginRequired;
  const checking = !selfieLoaded || (selfieError && !selfieStatus);

  const handleLogout = async () => {
    Object.keys(sessionStorage).filter((k) => k.startsWith('emp_brief_')).forEach((k) => sessionStorage.removeItem(k));
    await logout();
    navigate('/employee/login', { replace: true });
  };

  const avatar = employee?.avatar ? (
    <img src={employee.avatar} alt="" className="w-9 h-9 rounded-full object-cover" />
  ) : (
    <span className="w-9 h-9 rounded-full bg-emerald-100 text-emerald-700 text-sm font-bold flex items-center justify-center">{(employee?.fullName || '?').charAt(0).toUpperCase()}</span>
  );

  return (
    <div className="min-h-[100dvh] bg-slate-50 lg:flex">
      {/* Desktop sidebar */}
      <aside className="hidden lg:flex lg:flex-col w-64 shrink-0 bg-white border-r border-slate-200 sticky top-0 h-screen">
        <div className="flex items-center gap-3 px-5 py-5 border-b border-slate-100">
          <img src="/LogoSavitri.png" alt="" className="w-9 h-9 object-contain" onError={(e) => (e.currentTarget.style.display = 'none')} />
          <div className="min-w-0 flex-1">
            <p className="text-sm font-extrabold text-slate-900 m-0 leading-tight">Employee Portal</p>
            {employee?.brands?.length > 1 ? (
              <select
                aria-label="Active brand"
                data-testid="employee-brand-switcher"
                value={employee.activeBrandId || employee.brandId}
                onChange={(e) => {
                  localStorage.setItem('savitri_employee_active_brand_id', e.target.value);
                  window.location.reload();
                }}
                className="mt-1 w-full text-xs font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-lg px-2 py-1 cursor-pointer"
              >
                {employee.brands.map((b) => (
                  <option key={b.brandId} value={b.brandId}>{b.brandName}{b.isPrimary ? ' (Primary)' : ''}</option>
                ))}
              </select>
            ) : (
              <p className="text-xs text-slate-500 m-0 truncate">{employee?.activeBrandName || employee?.brandName}</p>
            )}
          </div>
        </div>
        <nav className="flex-1 overflow-y-auto p-3 space-y-1">
          {SIDEBAR_NAV.map(({ to, label, icon: Icon }) => (
            <NavLink
              key={to}
              to={to}
              className={({ isActive }) =>
                `flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-semibold no-underline transition-colors ${isActive ? 'bg-emerald-50 text-emerald-700' : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'}`
              }
            >
              <Icon className="w-5 h-5" />
              <span className="flex-1">{label}</span>
              {to.endsWith('notifications') && unread > 0 && (
                <span className="min-w-5 h-5 px-1.5 rounded-full bg-rose-500 text-white text-[11px] font-bold flex items-center justify-center">{unread > 99 ? '99+' : unread}</span>
              )}
            </NavLink>
          ))}
        </nav>
        <div className="p-3 border-t border-slate-100">
          <button type="button" onClick={handleLogout} className="w-full flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-semibold text-rose-600 hover:bg-rose-50 cursor-pointer bg-transparent border-0">
            <LogOut className="w-5 h-5" /> Logout
          </button>
        </div>
      </aside>

      <div className="flex-1 min-w-0 flex flex-col">
        {/* Top bar: compact on phones */}
        <header className="sticky top-0 z-30 bg-white/95 backdrop-blur border-b border-slate-200 px-3 min-[360px]:px-4 sm:px-6 h-14 flex items-center gap-1 min-[360px]:gap-3 pt-[env(safe-area-inset-top,0px)] box-content">
          <div className="lg:hidden flex items-center gap-2 min-[360px]:gap-2.5 min-w-0">
            <img src="/LogoSavitri.png" alt="" className="w-7 h-7 min-[360px]:w-8 min-[360px]:h-8 object-contain shrink-0" onError={(e) => (e.currentTarget.style.display = 'none')} />
            <div className="min-w-0 leading-tight">
              <p className="text-sm min-[400px]:text-[15px] font-bold text-slate-900 m-0 truncate">Employee Portal</p>
              {employee?.brands?.length > 1 ? (
                <select
                  aria-label="Active brand"
                  value={employee.activeBrandId || employee.brandId}
                  onChange={(e) => {
                    localStorage.setItem('savitri_employee_active_brand_id', e.target.value);
                    window.location.reload();
                  }}
                  className="text-[11px] font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200 rounded px-1.5 py-0.5 max-w-[160px] cursor-pointer"
                >
                  {employee.brands.map((b) => (
                    <option key={b.brandId} value={b.brandId}>{b.brandName}</option>
                  ))}
                </select>
              ) : (
                <p className="text-xs text-slate-500 m-0 truncate">{employee?.activeBrandName || employee?.brandName}</p>
              )}
            </div>
          </div>
          <div className="flex-1" />
          <NavLink to="/employee/selfie" data-testid="header-selfie" className="relative w-10 h-10 min-[360px]:w-11 min-[360px]:h-11 rounded-full hover:bg-slate-100 text-slate-600 flex items-center justify-center" aria-label="Selfie verification">
            <Camera className="w-6 h-6" />
            {needsAction && <span data-testid="header-selfie-dot" className="absolute top-2 right-2 w-3 h-3 rounded-full bg-rose-500 border-2 border-white" />}
          </NavLink>
          <NavLink to="/employee/notifications" className="relative w-10 h-10 min-[360px]:w-11 min-[360px]:h-11 -mr-1 rounded-full hover:bg-slate-100 text-slate-600 flex items-center justify-center" aria-label="Notifications">
            <Bell className="w-6 h-6" />
            {unread > 0 && <span className="absolute top-2 right-2 min-w-4 h-4 px-1 rounded-full bg-rose-500 text-white text-[10px] font-bold flex items-center justify-center">{unread > 9 ? '9+' : unread}</span>}
          </NavLink>
          <NavLink to="/employee/profile" className="flex items-center justify-center gap-2.5 no-underline min-w-11 min-h-11" aria-label="My profile">
            {avatar}
            <div className="hidden sm:block leading-tight">
              <p className="text-sm font-semibold text-slate-800 m-0">{employee?.fullName}</p>
              <p className="text-xs text-slate-500 m-0">{employee?.employeeId}</p>
            </div>
          </NavLink>
        </header>

        <main className="flex-1 w-full px-4 pt-4 sm:p-6 pb-[calc(4.75rem+env(safe-area-inset-bottom,0px))] lg:pb-6">
          {!checking && !gateOpen && (
            <>
              {pathname !== '/employee/notifications' && <PushPrompt />}
              <SelfieReminderBanner />
              <DailyTaskBrief employeeKey={employee?._id || employee?.id || employee?.employeeId} />
              <Outlet />
            </>
          )}
        </main>
        {checking && <SelfieChecking error={selfieError} onRetry={refreshSelfie} onLogout={handleLogout} />}
        {gateOpen && <SelfieGate onLogout={handleLogout} />}

        {/* Phone bottom tab bar */}
        <nav className="lg:hidden fixed bottom-0 inset-x-0 z-40 bg-white border-t border-slate-200 shadow-[0_-4px_16px_rgba(0,0,0,0.06)] pb-[env(safe-area-inset-bottom,0px)]" aria-label="Main">
          <ul className="grid grid-cols-5 list-none m-0 p-0">
            {TABS.map(({ to, label, icon: Icon }) => (
              <li key={to}>
                <NavLink
                  to={to}
                  className={({ isActive }) => `flex flex-col items-center justify-center gap-0.5 h-14 no-underline text-[10px] font-semibold transition-colors ${isActive ? 'text-emerald-700' : 'text-slate-500'}`}
                >
                  {({ isActive }) => (
                    <>
                      <span className={`w-11 h-6 rounded-full flex items-center justify-center transition-colors ${isActive ? 'bg-emerald-100' : ''}`}><Icon className="w-5 h-5" /></span>
                      <span>{label}</span>
                    </>
                  )}
                </NavLink>
              </li>
            ))}
            <li>
              <button type="button" data-testid="tab-more" onClick={() => setMoreOpen(true)} className={`w-full bg-transparent border-0 cursor-pointer flex flex-col items-center justify-center gap-0.5 h-14 text-[10px] font-semibold ${moreActive ? 'text-emerald-700' : 'text-slate-500'}`}>
                <span className={`w-11 h-6 rounded-full flex items-center justify-center ${moreActive ? 'bg-emerald-100' : ''}`}><MoreHorizontal className="w-5 h-5" /></span>
                <span>More</span>
              </button>
            </li>
          </ul>
        </nav>

        {moreOpen && (
          <div className="lg:hidden fixed inset-0 z-50" data-testid="more-sheet" role="dialog" aria-label="More">
            <button type="button" aria-label="Close" className="absolute inset-0 bg-black/40 border-0" onClick={() => setMoreOpen(false)} />
            <div className="absolute bottom-0 inset-x-0 bg-white rounded-t-2xl p-4 pb-[calc(1rem+env(safe-area-inset-bottom,0px))] shadow-xl">
              <div className="flex items-center justify-between mb-3">
                <p className="m-0 font-extrabold text-slate-900">More</p>
                <button type="button" aria-label="Close" className="w-9 h-9 rounded-full bg-slate-100 border-0 flex items-center justify-center" onClick={() => setMoreOpen(false)}><X className="w-5 h-5" /></button>
              </div>
              <div className="grid grid-cols-3 gap-2">
                {MORE.map(({ to, label, icon: Icon }) => (
                  <NavLink key={to} to={to} className={({ isActive }) => `flex flex-col items-center gap-1.5 rounded-xl p-3 no-underline text-xs font-semibold ${isActive ? 'bg-emerald-50 text-emerald-700' : 'bg-slate-50 text-slate-700'}`}>
                    <Icon className="w-6 h-6" /><span className="text-center leading-tight">{label}</span>
                  </NavLink>
                ))}
              </div>
              <button type="button" data-testid="more-logout" onClick={handleLogout} className="mt-3 w-full flex items-center justify-center gap-2 rounded-xl border border-rose-200 bg-rose-50 text-rose-600 font-semibold py-3 cursor-pointer"><LogOut className="w-5 h-5" />Logout</button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
