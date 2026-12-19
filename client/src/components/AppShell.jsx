import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { apiFetch } from '../lib/api.js';
import { useAuth } from '../lib/authContext.jsx';
import ErrorBoundary from './ErrorBoundary.jsx';
import Logo from './Logo.jsx';

const NAV = {
  dashboard: { to: '/app', end: true, icon: 'space_dashboard', label: 'Dashboard' },
  add: { to: '/app/add', icon: 'add_circle', label: 'Add expense' },
  review: { to: '/app/review', icon: 'fact_check', label: 'Review', showBadge: true },
  expenses: { to: '/app/expenses', icon: 'receipt_long', label: 'All expenses' },
  analytics: { to: '/app/analytics', icon: 'bar_chart', label: 'Analytics' },
  settings: { to: '/app/settings', icon: 'settings', label: 'Settings' },
};
const SIDEBAR = [NAV.dashboard, NAV.add, NAV.review, NAV.expenses, NAV.analytics, NAV.settings];
const TABS = [
  { ...NAV.dashboard, label: 'Home' },
  { ...NAV.expenses, label: 'Expenses' },
  { ...NAV.add, label: 'Add', isMain: true },
  NAV.review,
  NAV.analytics,
];

function Icon({ name, filled, className = '' }) {
  return (
    <span
      className={`material-symbols-outlined ${className}`}
      style={filled ? { fontVariationSettings: "'FILL' 1, 'wght' 400" } : undefined}
      aria-hidden="true"
    >
      {name}
    </span>
  );
}

function ReviewBadge({ count, className = '' }) {
  if (!count) return null;
  return (
    <span
      role="status"
      aria-label={`${count} expenses to review`}
      className={`inline-flex items-center justify-center min-w-5 h-5 rounded-full bg-review-badge text-on-review-badge px-[6px] font-label text-[11px] leading-none tabular-nums ${className}`}
    >
      {count > 99 ? '99+' : count}
    </span>
  );
}

function Sidebar({ user, reviewCount, onSignOut }) {
  const name = user?.displayName || user?.email || 'Account';
  return (
    <aside
      id="app-sidebar"
      className="on-dark hidden lg:flex flex-col justify-between fixed inset-y-0 left-0 w-64 bg-sidebar text-on-sidebar px-gutter-md py-gutter-lg z-30 overflow-y-auto"
    >
      <div className="flex flex-col gap-gutter-xl">
        <Link to="/app" className="px-gutter-sm rounded-lg self-start">
          <Logo />
        </Link>
        <nav aria-label="Main navigation" className="flex flex-col gap-gutter-xs">
          {SIDEBAR.map(({ to, end, icon, label, showBadge }) => (
            <NavLink
              key={to}
              to={to}
              end={end}
              className={({ isActive }) =>
                `flex items-center gap-[12px] rounded-lg px-[12px] h-11 font-label text-[15px] ${
                  isActive
                    ? 'bg-secondary-dark text-on-sidebar shadow-[inset_0_0_0_1px_rgba(255,255,255,0.07)]'
                    : 'text-on-sidebar-muted hover:text-on-sidebar hover:bg-white/5'
                }`
              }
            >
              {({ isActive }) => (
                <>
                  <Icon
                    name={icon}
                    filled={isActive}
                    className={`text-[21px] shrink-0 ${isActive ? 'text-lime-accent' : ''}`}
                  />
                  <span className="flex-1">{label}</span>
                  {showBadge && <ReviewBadge count={reviewCount} />}
                </>
              )}
            </NavLink>
          ))}
        </nav>
      </div>
      <div className="flex items-center gap-[12px] border-t border-white/10 pt-gutter-md px-gutter-xs">
        <span
          aria-hidden="true"
          className="w-9 h-9 rounded-full bg-secondary-dark text-lime-accent font-label text-label-lg flex items-center justify-center shrink-0"
        >
          {Array.from(name)[0].toUpperCase()}
        </span>
        <span className="flex-1 min-w-0 truncate font-label text-label-lg" title={name}>
          {name}
        </span>
        <button
          type="button"
          onClick={onSignOut}
          aria-label="Sign out"
          title="Sign out"
          className="inline-flex items-center justify-center w-9 h-9 rounded-full text-on-sidebar-muted hover:text-on-sidebar hover:bg-white/5 shrink-0"
        >
          <Icon name="logout" className="text-[20px]" />
        </button>
      </div>
    </aside>
  );
}

function TabBar({ reviewCount }) {
  return (
    <nav
      aria-label="Main navigation"
      className="rv-tabs lg:hidden fixed inset-x-0 bottom-0 z-30 bg-surface-container-lowest border-t border-outline-variant pb-[env(safe-area-inset-bottom)] shadow-[0_-8px_24px_-16px_rgba(10,32,20,0.25)]"
    >
      <ul className="max-w-lg mx-auto grid grid-cols-5">
        {TABS.map(({ to, end, icon, label, showBadge, isMain }) => (
          <li key={to}>
            <NavLink
              to={to}
              end={end}
              className={({ isActive }) =>
                `relative h-16 flex flex-col items-center justify-center gap-[3px] font-label text-[11px] leading-4 ${
                  isActive ? 'text-on-surface' : 'text-on-surface-variant'
                }`
              }
            >
              {({ isActive }) => (
                <>
                  {isMain ? (
                    <span className="inline-flex items-center justify-center w-11 h-8 rounded-full bg-lime-accent text-on-lime-accent">
                      <Icon name="add" className="text-[22px]" />
                    </span>
                  ) : (
                    <Icon
                      name={icon}
                      filled={isActive}
                      className={`text-[24px] ${isActive ? 'text-primary' : ''}`}
                    />
                  )}
                  {label}
                  {showBadge && (
                    <ReviewBadge
                      count={reviewCount}
                      className="absolute top-[6px] left-1/2 ml-[6px]"
                    />
                  )}
                </>
              )}
            </NavLink>
          </li>
        ))}
      </ul>
    </nav>
  );
}

export default function AppShell() {
  const [reviewCount, setReviewCount] = useState(0);
  const { user, logout } = useAuth();
  const { pathname } = useLocation();
  const navigate = useNavigate();

  // A slow older answer must not replace a newer one
  const latestStats = useRef(0);
  const refreshStats = useCallback(() => {
    latestStats.current += 1;
    const request = latestStats.current;
    apiFetch('/analytics/summary?period=this_month')
      .then((data) => {
        if (data && request === latestStats.current) setReviewCount(Number(data.reviewCount || 0));
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    refreshStats();
  }, [pathname, refreshStats]);

  // A new page starts at its top, as in an installed app, and names the browser tab
  useEffect(() => {
    window.scrollTo(0, 0);
    const page = Object.values(NAV).find((item) => item.to === pathname);
    document.title = `${page?.label ?? 'Page not found'} · ReceiptVault`;
  }, [pathname]);

  // Pages call this after changing an entry, so the badge stays right
  const outletContext = useMemo(() => ({ refreshStats }), [refreshStats]);

  async function handleSignOut() {
    await logout();
    navigate('/signin', { replace: true });
  }

  return (
    <div className="bg-surface text-on-surface font-body min-h-dvh antialiased">
      <Sidebar user={user} reviewCount={reviewCount} onSignOut={handleSignOut} />

      <header className="rv-topbar on-dark lg:hidden sticky top-0 z-30 bg-sidebar text-on-sidebar pt-[env(safe-area-inset-top)]">
        <div className="h-14 px-gutter-md flex items-center justify-between gap-gutter-sm">
          <Link to="/app" className="inline-flex items-center h-11 rounded-lg">
            <Logo />
          </Link>
          <Link
            to="/app/settings"
            aria-label="Settings"
            className={`inline-flex items-center justify-center w-11 h-11 rounded-full hover:bg-white/5 ${
              pathname === '/app/settings' ? 'text-lime-accent' : 'text-on-sidebar-muted'
            }`}
          >
            <Icon name="settings" filled={pathname === '/app/settings'} className="text-[22px]" />
          </Link>
        </div>
      </header>

      <main className="rv-main min-w-0 lg:pb-0 lg:pl-64">
        <ErrorBoundary resetKey={pathname}>
          <Outlet context={outletContext} />
        </ErrorBoundary>
      </main>
      <TabBar reviewCount={reviewCount} />
    </div>
  );
}
