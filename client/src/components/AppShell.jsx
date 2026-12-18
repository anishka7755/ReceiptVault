import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { apiFetch } from '../lib/api.js';
import { useAuth } from '../lib/authContext.jsx';

const NAV_ITEMS = [
  {
    to: '/app',
    end: true,
    icon: 'dashboard',
    label: 'Dashboard',
    sublabel: 'Spending & receipt summary',
  },
  {
    to: '/app/add',
    icon: 'add_circle',
    label: 'Add expense',
    sublabel: 'Log purchase with bill',
  },
  {
    to: '/app/review',
    icon: 'fact_check',
    label: 'Review',
    sublabel: 'Entries that need you',
    showBadge: true,
  },
  {
    to: '/app/expenses',
    icon: 'receipt_long',
    label: 'All expenses',
    sublabel: 'Search every entry',
  },
  {
    to: '/app/budgets',
    icon: 'account_balance_wallet',
    label: 'Budgets',
    sublabel: 'Monthly category limits',
  },
  {
    to: '/app/settings',
    icon: 'settings',
    label: 'Settings',
    sublabel: 'Currency & data',
  },
];

export default function AppShell() {
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [navStats, setNavStats] = useState({ reviewCount: 0, proofPercent: 0 });
  const { user, logout } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const sidebarRef = useRef(null);
  const toggleRef = useRef(null);

  const { reviewCount, proofPercent } = navStats;

  // A slow older answer must not replace a newer one
  const latestStats = useRef(0);
  const refreshStats = useCallback(() => {
    latestStats.current += 1;
    const request = latestStats.current;
    apiFetch('/analytics/summary?period=this_month')
      .then((data) => {
        if (data && request === latestStats.current) {
          setNavStats({
            reviewCount: Number(data.reviewCount || 0),
            proofPercent: Number(data.proofPercent || 0),
          });
        }
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    refreshStats();
  }, [location.pathname, refreshStats]);

  // Pages call this after changing an entry, so the badge and coverage stay right
  const outletContext = useMemo(() => ({ refreshStats }), [refreshStats]);

  // Close mobile drawer on route change
  useEffect(() => {
    setDrawerOpen(false);
  }, [location.pathname]);

  // Escape key and focus trap when mobile drawer is open
  useEffect(() => {
    if (!drawerOpen) return;

    const sidebar = sidebarRef.current;
    const focusables = sidebar
      ? [...sidebar.querySelectorAll('a[href], button:not([disabled]), [tabindex]:not([tabindex="-1"])')]
      : [];
    const first = focusables[0];
    const last = focusables[focusables.length - 1];
    first?.focus();

    function handleKeyDown(e) {
      if (e.key === 'Escape') {
        setDrawerOpen(false);
        toggleRef.current?.focus();
        return;
      }
      if (e.key === 'Tab' && focusables.length > 0) {
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }
    }

    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [drawerOpen]);

  async function handleSignOut() {
    await logout();
    navigate('/signin', { replace: true });
  }

  return (
    <div className="bg-surface text-on-surface font-body min-h-dvh antialiased">
      <div className="min-h-dvh flex flex-col lg:flex-row">
        {/* Mobile Sidebar Backdrop */}
        <div
          id="mobile-sidebar-backdrop"
          onClick={() => setDrawerOpen(false)}
          aria-hidden="true"
          className={`${drawerOpen ? 'block' : 'hidden'} fixed inset-0 bg-sidebar/60 z-40 lg:hidden`}
        />

        {/* Desktop Fixed Left Sidebar / Mobile Slide-Over Drawer */}
        <aside
          id="app-sidebar"
          ref={sidebarRef}
          className={`${drawerOpen ? 'flex' : 'hidden'} lg:flex flex-col justify-between fixed inset-y-0 left-0 w-72 bg-sidebar text-on-sidebar p-gutter-lg z-50 lg:z-30 overflow-y-auto`}
        >
          <div className="flex flex-col gap-gutter-xl">
            <div className="flex items-start justify-between gap-gutter-sm px-gutter-sm">
              <div className="flex flex-col gap-gutter-xs">
                <span className="font-headline text-title-lg text-on-sidebar">ReceiptVault</span>
                <span className="font-body text-body-md text-on-sidebar-muted">Expenses &amp; receipt proof</span>
              </div>
              <button
                id="mobile-sidebar-close"
                type="button"
                aria-label="Close navigation menu"
                onClick={() => {
                  setDrawerOpen(false);
                  toggleRef.current?.focus();
                }}
                className="lg:hidden inline-flex items-center justify-center rounded-lg bg-secondary-dark text-on-secondary-dark p-gutter-xs hover:opacity-90 min-h-[44px] min-w-[44px]"
              >
                <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                  close
                </span>
              </button>
            </div>

            <nav aria-label="Main navigation" className="flex flex-col gap-gutter-xs">
              {NAV_ITEMS.map((item) => (
                <NavLink
                  key={item.to}
                  to={item.to}
                  end={item.end}
                  className={({ isActive }) =>
                    isActive
                      ? 'flex items-center justify-between gap-gutter-sm rounded-xl bg-lime-accent text-on-lime-accent px-gutter-md py-gutter-sm transition-colors duration-state-change ease-state-change min-h-[44px]'
                      : 'flex items-center justify-between gap-gutter-sm rounded-xl text-on-sidebar px-gutter-md py-gutter-sm transition-colors duration-state-change ease-state-change hover:bg-secondary-dark min-h-[44px]'
                  }
                >
                  {({ isActive }) => (
                    <>
                      <span className="flex items-center gap-gutter-md">
                        <span
                          className={`material-symbols-outlined text-title-md shrink-0 ${
                            isActive ? '' : 'text-on-sidebar-muted'
                          }`}
                          style={isActive ? { fontVariationSettings: "'FILL' 1" } : undefined}
                          aria-hidden="true"
                        >
                          {item.icon}
                        </span>
                        <span className="flex flex-col">
                          <span className="font-label text-label-lg">{item.label}</span>
                          <span
                            className={`font-body text-label-sm ${
                              isActive ? 'opacity-90' : 'text-on-sidebar-muted'
                            }`}
                          >
                            {item.sublabel}
                          </span>
                        </span>
                      </span>
                      {item.showBadge && reviewCount > 0 && (
                        <span
                          role="status"
                          aria-label={`${reviewCount} expenses to review`}
                          className="inline-flex items-center justify-center rounded-full bg-review-badge text-on-review-badge px-gutter-sm py-gutter-xs font-label text-label-sm tabular-nums shrink-0"
                        >
                          <span>{reviewCount}</span>
                        </span>
                      )}
                    </>
                  )}
                </NavLink>
              ))}
            </nav>
          </div>

          <div className="flex flex-col gap-gutter-sm">
            <div className="rounded-xl bg-secondary-dark text-on-secondary-dark p-gutter-md flex flex-col gap-gutter-xs">
              <span className="font-label text-label-lg text-lime-accent truncate">
                {proofPercent}% receipt coverage
              </span>
              <p className="font-body text-body-md text-on-sidebar-muted text-pretty">
                {reviewCount > 0
                  ? `${reviewCount} ${reviewCount === 1 ? 'entry needs' : 'entries need'} your attention in Review.`
                  : `Signed in as ${user?.displayName || user?.email || 'Account'}.`}
              </p>
            </div>
            <button
              type="button"
              onClick={handleSignOut}
              className="flex items-center gap-gutter-sm rounded-xl text-on-sidebar-muted hover:text-on-sidebar hover:bg-secondary-dark px-gutter-md py-gutter-sm font-label text-label-lg transition-colors duration-state-change min-h-[44px]"
            >
              <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                logout
              </span>
              <span>Sign out</span>
            </button>
          </div>
        </aside>

        {/* Mobile Top Navigation */}
        <header className="lg:hidden bg-sidebar text-on-sidebar px-gutter-sm sm:px-gutter-md py-gutter-sm sticky top-0 z-30 border-b border-secondary-dark">
          <div className="flex items-center justify-between gap-gutter-xs sm:gap-gutter-md">
            <div className="flex items-center gap-gutter-xs sm:gap-gutter-sm min-w-0">
              <button
                id="mobile-menu-toggle"
                ref={toggleRef}
                type="button"
                aria-expanded={drawerOpen}
                aria-controls="app-sidebar"
                aria-label={drawerOpen ? 'Close navigation menu' : 'Open navigation menu'}
                onClick={() => setDrawerOpen((prev) => !prev)}
                className="inline-flex items-center justify-center rounded-lg bg-secondary-dark text-on-secondary-dark p-gutter-xs hover:opacity-90 min-h-[44px] min-w-[44px] shrink-0"
              >
                <span id="mobile-menu-icon" className="material-symbols-outlined text-title-md" aria-hidden="true">
                  {drawerOpen ? 'close' : 'menu'}
                </span>
              </button>
              <span className="font-headline text-title-md text-on-sidebar truncate">ReceiptVault</span>
            </div>
            <Link
              to="/app/add"
              className="inline-flex items-center justify-center gap-gutter-xs rounded-full bg-lime-accent text-on-lime-accent px-gutter-sm sm:px-gutter-md py-gutter-xs font-label text-label-lg shrink-0 min-h-[44px]"
            >
              <span className="material-symbols-outlined text-title-sm" aria-hidden="true">
                add
              </span>
              <span>Add expense</span>
            </Link>
          </div>
        </header>

        {/* Main Content */}
        <main className="flex-1 min-w-0 lg:pl-72">
          <Outlet context={outletContext} />
        </main>
      </div>
    </div>
  );
}
