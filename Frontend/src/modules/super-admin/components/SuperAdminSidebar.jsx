import React, { useLayoutEffect, useRef, useState } from 'react';
import { NavLink, useNavigate, useLocation } from 'react-router-dom';
import { useSuperAdmin } from '../context/SuperAdminContext';
import {
  LayoutDashboard,
  BookOpen,
  Receipt,
  Store,
  Building2,
  Wallet,
  Bike,
  RotateCcw,
  Percent,
  BarChart3,
  LogOut,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Lock,
  Boxes,
  FileSpreadsheet,
  Truck,
  Landmark,
  ScanBarcode,
  Users,
  UserCheck,
  CalendarCheck,
  ClipboardList,
  CalendarRange,
  Clock,
  ShoppingBag,
  Camera,
  UserCog,
  FileText,
  IdCard,
  MapPinned,
  Scale,
  HeartPulse,
  Phone,
  FolderOpen,
  FolderPlus,
  FolderTree,
  PackagePlus,
  Leaf,
  Search,
  X,
} from 'lucide-react';
import { getDocumentIcon } from '../../../utils/documentPages';
import { useDocumentSections } from '../../../hooks/useDocumentSections';
import ManageDocumentSectionsModal from '../../../components/ManageDocumentSectionsModal';
import { SuperAdminBrandSwitcher } from './SuperAdminBrandSwitcher';

const OPEN_GROUPS_KEY = 'savitri_sa_sidebar_open_groups';

const isNavItemActive = (item, pathname) =>
  pathname === item.to ||
  (item.to === '/super-admin/employees'
    ? pathname === '/super-admin/employees' || pathname === '/super-admin/employees/' || pathname === '/super-admin/employees/dashboard'
    : item.to.startsWith('/super-admin/documents/')
      ? pathname === item.to
      : item.to !== '/super-admin/dashboard' && pathname.startsWith(item.to));

export const SuperAdminSidebar = () => {
  const { sidebarOpen, setSidebarOpen, logout, superAdmin } = useSuperAdmin();
  const { activePages: docPages, refresh: refreshDocSections } = useDocumentSections();
  const location = useLocation();
  const navigate = useNavigate();
  const [query, setQuery] = useState('');
  const [showManageDocs, setShowManageDocs] = useState(false);
  const [openGroups, setOpenGroups] = useState(() => {
    try {
      const saved = localStorage.getItem(OPEN_GROUPS_KEY);
      if (saved) return JSON.parse(saved);
    } catch { /* ignore */ }
    return {};
  });

  const toggleGroup = (group) => {
    setOpenGroups((prev) => {
      const next = { ...prev, [group]: !prev[group] };
      try { localStorage.setItem(OPEN_GROUPS_KEY, JSON.stringify(next)); } catch { /* ignore */ }
      return next;
    });
  };

  // Keep the open page's section in view (after a reload, a link from a page, or clearing the search). A menu item that
  // is already visible is left where it is, so clicking in the menu never makes it jump.
  const menuRef = useRef(null);
  useLayoutEffect(() => {
    const menu = menuRef.current;
    if (!menu || query) return;
    const links = [...menu.querySelectorAll('[data-active]')];
    const box = menu.getBoundingClientRect();
    const seen = (el) => { const r = el.getBoundingClientRect(); return r.top >= box.top && r.bottom <= box.bottom; };
    if (!links.length || links.some(seen)) return;
    const top = (el) => el.getBoundingClientRect().top - box.top + menu.scrollTop;
    const sectionTop = top(links[0].closest('[data-section]'));
    // the section heading goes to the top; in a long section, far enough down that the open item is still on screen
    menu.scrollTop = Math.max(sectionTop, top(links[0]) + links[0].offsetHeight + 12 - menu.clientHeight);
  }, [location.pathname, query, sidebarOpen]);

  const navigationItems = [
    {
      group: 'TREASURY & LEDGER',
      items: [
        {
          to: '/super-admin/dashboard',
          label: 'Financial Dashboard',
          icon: LayoutDashboard,
        },
        {
          to: '/super-admin/cash-bank',
          label: 'Cash and Bank',
          icon: Landmark,
        },
        {
          to: '/super-admin/transactions',
          label: 'Seller Payments',
          icon: BookOpen,
        },
        {
          to: '/super-admin/payments',
          label: 'Customer Payments',
          icon: Receipt,
        },
      ],
    },
    {
      group: 'MY DOCUMENTS',
      manageAction: () => setShowManageDocs(true),
      items: docPages.map((p) => ({
        to: `/super-admin/documents/${p.slug}`,
        label: p.label,
        icon: getDocumentIcon(p.icon, p.slug),
      })),
    },
    {
      group: 'SETTLEMENTS & PAYOUTS',
      items: [
        {
          to: '/super-admin/payouts/sellers',
          label: 'Seller Payouts',
          icon: Wallet,
        },
        {
          to: '/super-admin/payouts/captains',
          label: 'Captain Payouts',
          icon: Bike,
        },
        {
          to: '/super-admin/seller-settlements',
          label: 'Seller Settlements',
          icon: Store,
        },
        {
          to: '/super-admin/seller-purchases',
          label: 'Seller Purchases',
          icon: ShoppingBag,
        },
        {
          to: '/super-admin/add-purchase',
          label: 'Add Purchase / Stock',
          icon: PackagePlus,
        },
        {
          to: '/super-admin/admin-purchases',
          label: 'Admin Purchases',
          icon: ShoppingBag,
        },
        {
          to: '/super-admin/employees/dung-purchases',
          label: 'Employee Purchases',
          icon: Leaf,
        },
        {
          to: '/super-admin/vendors',
          label: 'Vendors',
          icon: Building2,
        },
        {
          to: '/super-admin/purchase-heads',
          label: 'Purchase Heads',
          icon: FolderTree,
        },
        {
          to: '/super-admin/purchase-reports',
          label: 'Purchase Reports',
          icon: BarChart3,
        },
      ],
    },
    {
      group: 'OPERATIONS & INVENTORY',
      items: [
        {
          to: '/super-admin/brands',
          label: 'Business Brands',
          icon: Building2,
        },
        {
          to: '/super-admin/admin-configuration',
          label: 'Admin Configuration',
          icon: UserCog,
        },
        {
          to: '/super-admin/people',
          label: 'Sellers & Captains',
          icon: Users,
        },
        {
          to: '/super-admin/stores',
          label: 'Stores & Sellers',
          icon: Store,
        },
        {
          to: '/super-admin/orders',
          label: 'All Orders',
          icon: ShoppingBag,
        },
        {
          to: '/super-admin/inventory',
          label: 'Inventory Control',
          icon: Boxes,
        },
        {
          to: '/super-admin/catalog-control',
          label: 'Catalog Control',
          icon: Boxes,
        },
        {
          to: '/super-admin/bulk-uploads',
          label: 'Bulk Uploads',
          icon: Boxes,
        },
        {
          to: '/super-admin/pos-billing',
          label: 'POS Billing',
          icon: ScanBarcode,
        },
        {
          to: '/super-admin/delivery-partners',
          label: 'Delivery Partners',
          icon: Bike,
        },
        {
          to: '/super-admin/quotations',
          label: 'Quotation Management',
          icon: FileSpreadsheet,
        },
        {
          to: '/super-admin/proforma-invoices',
          label: 'Proforma Invoices',
          icon: Receipt,
        },
        {
          to: '/super-admin/delivery-challans',
          label: 'Delivery Challan',
          icon: Truck,
        },
      ],
    },
    {
      group: 'WORKFORCE & EMPLOYEE MANAGEMENT',
      items: [
        {
          to: '/super-admin/employees',
          label: 'Employee Dashboard',
          icon: Users,
        },
        {
          to: '/super-admin/employees/overview',
          label: 'Employee Overview',
          icon: Users,
        },
        {
          to: '/super-admin/employees/registrations',
          label: 'Registration Requests',
          icon: UserCheck,
        },
        {
          to: '/super-admin/employees/directory',
          label: 'Employee Directory',
          icon: UserCheck,
        },
        {
          to: '/super-admin/employees/attendance',
          label: 'Attendance Management',
          icon: CalendarCheck,
        },
        {
          to: '/super-admin/employees/attendance-report',
          label: 'Attendance Reports',
          icon: CalendarCheck,
        },
        {
          to: '/super-admin/employees/work-summary',
          label: 'Work Summary',
          icon: CalendarCheck,
        },
        {
          to: '/super-admin/employees/tasks',
          label: 'Task Management',
          icon: ClipboardList,
        },
        {
          to: '/super-admin/employees/review',
          label: 'Task Review',
          icon: ClipboardList,
        },
        {
          to: '/super-admin/employees/leaves',
          label: 'Leave Management',
          icon: CalendarRange,
        },
        {
          to: '/super-admin/employees/shifts',
          label: 'Shifts & Holidays',
          icon: Clock,
        },
        {
          to: '/super-admin/employees/reports',
          label: 'Workforce Reports',
          icon: BarChart3,
        },
        {
          to: '/super-admin/employees/rules',
          label: 'Attendance Rules',
          icon: Clock,
        },
        {
          to: '/super-admin/employees/payroll',
          label: 'Salary & Payroll',
          icon: Wallet,
        },
        {
          to: '/super-admin/employees/selfies',
          label: 'Selfie Monitoring',
          icon: Camera,
        },
        {
          to: '/super-admin/employees/dung-purchases',
          label: 'Dung Purchases',
          icon: Leaf,
        },
        {
          to: '/super-admin/employees/farmer-logs',
          label: 'Purchases & Farmer Logs',
          icon: ClipboardList,
        },
        {
          to: '/super-admin/employees/departments',
          label: 'Departments & Roles',
          icon: Users,
        },
        {
          to: '/super-admin/employees/activity',
          label: 'Activity Log',
          icon: ClipboardList,
        },
      ],
    },
    {
      group: 'GOVERNANCE & ADJUSTMENTS',
      items: [
        {
          to: '/super-admin/refunds',
          label: 'Refunds & Returns',
          icon: RotateCcw,
        },
        {
          to: '/super-admin/commissions',
          label: 'Commissions',
          icon: Percent,
        },
      ],
    },
    {
      group: 'COMPLIANCE & AUDIT',
      items: [
        {
          to: '/super-admin/reports',
          label: 'Reports & Analytics',
          icon: BarChart3,
        },
      ],
    },
  ];

  // Automatically expand the section containing the currently active route.
  const activeGroup = navigationItems.find((sec) => sec.items.some((item) => isNavItemActive(item, location.pathname)))?.group;
  React.useEffect(() => {
    if (!activeGroup) return;
    setOpenGroups((prev) => {
      if (prev[activeGroup]) return prev;
      const next = { ...prev, [activeGroup]: true };
      try { localStorage.setItem(OPEN_GROUPS_KEY, JSON.stringify(next)); } catch { /* ignore */ }
      return next;
    });
  }, [activeGroup]);

  // Menu search: every typed word must be in the item's name or its section's name. The collapsed (icon) sidebar shows everything.
  const words = sidebarOpen ? query.trim().toLowerCase().split(/\s+/).filter(Boolean) : [];
  const shownSections = !words.length
    ? navigationItems
    : navigationItems
        .map((sec) => ({ ...sec, items: sec.items.filter((item) => words.every((w) => `${sec.group} ${item.label}`.toLowerCase().includes(w))) }))
        .filter((sec) => sec.items.length);
  const onSearchKey = (e) => {
    if (e.key === 'Escape') setQuery('');
    // Enter opens the first match
    if (e.key === 'Enter' && words.length && shownSections.length) { navigate(shownSections[0].items[0].to); setQuery(''); }
  };

  return (
    <aside
      className={`${
        sidebarOpen ? 'w-72' : 'w-20'
      } bg-[#1A2E0A] text-slate-100 transition-all duration-300 flex flex-col h-screen sticky top-0 z-40 shrink-0 select-none shadow-2xl font-sans`}
    >
      {/* Brand switcher header (My Bill Book style) */}
      <div className="shrink-0 border-b border-[#003837] bg-[#001c1b] px-3 py-3">
        <div className={`mb-2 flex items-center ${sidebarOpen ? 'justify-between' : 'justify-center'}`}>
          {sidebarOpen && (
            <p className="text-xs font-normal uppercase tracking-wider text-teal-300/50">Savitri Treasury</p>
          )}
          <button
            onClick={() => setSidebarOpen(!sidebarOpen)}
            className="cursor-pointer rounded-lg border-none bg-transparent p-1.5 text-teal-300/80 transition-colors hover:bg-[#003837] hover:text-white"
            title={sidebarOpen ? 'Collapse sidebar' : 'Expand sidebar'}
          >
            {sidebarOpen ? <ChevronLeft size={18} /> : <ChevronRight size={18} />}
          </button>
        </div>
        <SuperAdminBrandSwitcher collapsed={!sidebarOpen} />
      </div>

      {sidebarOpen && (
        <div className="shrink-0 px-3 pt-3 pb-1">
          <div className="relative">
            <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-teal-300/60 pointer-events-none" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={onSearchKey}
              placeholder="Search menu..."
              aria-label="Search menu"
              data-testid="sa-menu-search"
              autoComplete="off"
              className="w-full box-border rounded-xl border border-white/10 bg-[#001c1b]/70 py-2.5 pl-9 pr-9 text-sm text-white placeholder:text-teal-100/40 focus:border-[#79B433] focus:outline-none"
            />
            {query && (
              <button type="button" onClick={() => setQuery('')} aria-label="Clear search" className="absolute right-2 top-1/2 -translate-y-1/2 rounded-md border-none bg-transparent p-1 text-teal-300/70 cursor-pointer hover:text-white">
                <X size={14} />
              </button>
            )}
          </div>
        </div>
      )}

      {/* Navigation Scrollable Body */}
      <div ref={menuRef} className="flex-1 overflow-y-auto py-4 px-3 space-y-2.5 sidebar-scroll">
        {words.length > 0 && shownSections.length === 0 && <p className="m-0 px-3 text-sm text-teal-100/60">No menu item matches.</p>}
        {shownSections.map((sec, idx) => {
          const isExpanded = !sidebarOpen || words.length > 0 || Boolean(openGroups[sec.group]);
          const hasActive = sec.items.some((item) => isNavItemActive(item, location.pathname));
          return (
          <div key={sec.group} data-section className={`space-y-1.5 ${idx > 0 ? 'border-t border-white/10 pt-2.5' : ''}`}>
            {sidebarOpen && (
              <div
                role="button"
                tabIndex={0}
                onClick={() => toggleGroup(sec.group)}
                onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); toggleGroup(sec.group); } }}
                aria-expanded={isExpanded}
                className={`flex items-center justify-between gap-2 rounded-r-lg border-l-4 border-[#F7941D] px-3 py-2 cursor-pointer transition-colors ${
                  hasActive || isExpanded ? 'bg-[#F7941D]/15 hover:bg-[#F7941D]/20' : 'bg-[#F7941D]/10 hover:bg-[#F7941D]/15'
                }`}
              >
                <h4 className="m-0 min-w-0 flex-1 truncate text-xs font-bold uppercase leading-snug tracking-wide text-[#F7941D]">
                  {sec.group}
                </h4>
                <div className="flex items-center gap-1.5 shrink-0">
                  {sec.manageAction && (
                    <button
                      type="button"
                      onClick={(e) => { e.stopPropagation(); sec.manageAction(); }}
                      title="Manage sections"
                      aria-label="Manage document sections"
                      className="inline-flex items-center gap-1 rounded-md border border-[#F7941D]/40 bg-[#F7941D]/15 px-1.5 py-0.5 text-[10px] font-semibold text-[#F7941D] cursor-pointer hover:bg-[#F7941D] hover:text-[#1A2E0A] transition-colors"
                    >
                      <FolderPlus size={11} /> Manage
                    </button>
                  )}
                  {isExpanded ? (
                    <ChevronDown size={15} className="text-[#F7941D]" />
                  ) : (
                    <ChevronRight size={15} className="text-[#F7941D]/80" />
                  )}
                </div>
              </div>
            )}
            {isExpanded && (
            <div className={`space-y-1 ${sidebarOpen ? 'border-l-2 border-[#F7941D]/35 ml-2 pl-2' : ''}`}>
              {sec.items.map((item) => {
                const Icon = item.icon;
                const isActive = isNavItemActive(item, location.pathname);

                return (
                  <NavLink
                    key={item.to}
                    to={item.to}
                    onClick={() => setQuery('')}
                    data-active={isActive || undefined}
                    className={`flex items-center gap-3 px-3.5 py-2.5 rounded-xl transition-all text-[14.5px] font-normal border-none cursor-pointer no-underline ${
                      isActive
                        ? 'bg-[#79B433] text-white font-medium shadow-md shadow-[#001c1b]/60'
                        : 'text-teal-100/80 hover:text-white hover:bg-[#003837]'
                    }`}
                    title={!sidebarOpen ? item.label : undefined}
                  >
                    <Icon
                      size={18}
                      className={isActive ? 'text-white shrink-0' : 'text-teal-300/70 shrink-0'}
                    />
                    {sidebarOpen && <span className="truncate">{item.label}</span>}
                  </NavLink>
                );
              })}
            </div>
            )}
          </div>
          );
        })}
      </div>

      {/* Footer Profile & Logout */}
      <div className="p-3 border-t border-[#003837] bg-[#001c1b] shrink-0">
        <div className={`flex items-center ${sidebarOpen ? 'justify-between' : 'justify-center'} gap-2`}>
          {sidebarOpen ? (
            <NavLink to="/super-admin/profile" data-testid="sa-profile-link" title="My profile and documents" className="flex items-center gap-3 overflow-hidden no-underline">
              <div className="w-9 h-9 rounded-xl bg-[#003837] border border-[#F7941D]/40 flex items-center justify-center text-[#F7941D] shrink-0 font-medium text-sm">
                CFO
              </div>
              <div className="truncate">
                <p className="text-sm font-normal text-white truncate">
                  {superAdmin?.name || 'Chief Financial Officer'}
                </p>
                <p className="text-xs text-teal-300 truncate font-normal flex items-center gap-1">
                  <Lock size={10} /> Super Admin
                </p>
              </div>
            </NavLink>
          ) : (
            <div className="w-9 h-9 rounded-xl bg-[#003837] border border-[#F7941D]/40 flex items-center justify-center text-[#F7941D] font-black text-xs">
              SA
            </div>
          )}

          {sidebarOpen && (
            <button
              onClick={logout}
              className="p-2 text-teal-300 hover:text-rose-400 hover:bg-rose-500/10 rounded-xl transition-colors border-none bg-transparent cursor-pointer"
              title="Logout from Super Admin Treasury"
            >
              <LogOut size={18} />
            </button>
          )}
        </div>
      </div>

      {showManageDocs && (
        <ManageDocumentSectionsModal
          onClose={() => setShowManageDocs(false)}
          onChanged={refreshDocSections}
        />
      )}
    </aside>
  );
};
