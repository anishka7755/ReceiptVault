import { useEffect, useState } from 'react';
import { Link, Route, Routes } from 'react-router-dom';
import AppShell from './components/AppShell.jsx';
import ProtectedRoute from './components/ProtectedRoute.jsx';
import { AuthProvider, useAuth } from './lib/authContext.jsx';
import AuthPage from './pages/AuthPage.jsx';

function LandingPlaceholder() {
  const { status, logout } = useAuth();
  const [health, setHealth] = useState(null);

  useEffect(() => {
    let cancelled = false;
    fetch('/api/health')
      .then((res) => res.json())
      .then((data) => {
        if (!cancelled) setHealth(data);
      })
      .catch(() => {
        if (!cancelled) setHealth({ ok: false, db: false });
      });
    return () => {
      cancelled = true;
    };
  }, []);

  return (
    <div className="min-h-dvh bg-surface text-on-surface flex flex-col items-center justify-center px-gutter-md py-gutter-xl">
      <main className="w-full max-w-md bg-surface-container-lowest border border-outline-variant rounded-xl p-gutter-lg flex flex-col gap-gutter-md">
        <div className="flex items-center gap-gutter-sm">
          <span className="material-symbols-outlined text-title-lg text-primary" aria-hidden="true">
            receipt_long
          </span>
          <h1 className="font-headline text-title-lg text-on-card">ReceiptVault</h1>
        </div>
        <p className="font-body text-body-md text-on-surface-variant">
          Expenses &amp; receipt proof.
        </p>
        <div className="flex flex-wrap gap-gutter-sm">
          {status === 'authenticated' ? (
            <>
              <Link
                to="/app"
                className="inline-flex items-center justify-center rounded-full bg-lime-accent text-on-lime-accent px-gutter-lg py-gutter-sm font-label text-label-lg min-h-[44px]"
              >
                Go to dashboard
              </Link>
              <button
                type="button"
                onClick={logout}
                className="inline-flex items-center justify-center rounded-full bg-surface-container-lowest text-on-card border border-outline px-gutter-lg py-gutter-sm font-label text-label-lg min-h-[44px]"
              >
                Sign out
              </button>
            </>
          ) : (
            <>
              <Link
                to="/signup"
                className="inline-flex items-center justify-center rounded-full bg-lime-accent text-on-lime-accent px-gutter-lg py-gutter-sm font-label text-label-lg min-h-[44px]"
              >
                Try it
              </Link>
              <Link
                to="/signin"
                className="inline-flex items-center justify-center rounded-full bg-surface-container-lowest text-on-card border border-outline px-gutter-lg py-gutter-sm font-label text-label-lg min-h-[44px]"
              >
                Sign in
              </Link>
            </>
          )}
        </div>
        <p className="font-body text-label-sm text-on-surface-variant" data-testid="health-status">
          {health ? (health.ok ? 'API ready' : 'API unavailable') : 'Checking API...'}
        </p>
      </main>
    </div>
  );
}

function AppSectionPlaceholder({ title, subtitle }) {
  return (
    <div className="max-w-6xl mx-auto px-gutter-md py-gutter-md lg:px-gutter-xl lg:py-gutter-xl flex flex-col gap-gutter-md lg:gap-gutter-lg">
      <header className="rv-rise rv-stagger-1 flex flex-col gap-gutter-xs max-w-prose">
        <h1 className="font-headline text-headline-lg-mobile lg:text-headline-lg text-on-surface">
          {title}
        </h1>
        <p className="font-body text-body-md lg:text-body-lg text-on-surface-variant text-pretty">
          {subtitle}
        </p>
      </header>
    </div>
  );
}

export default function App() {
  return (
    <AuthProvider>
      <Routes>
        <Route path="/" element={<LandingPlaceholder />} />
        <Route path="/signup" element={<AuthPage initialMode="signup" />} />
        <Route path="/signin" element={<AuthPage initialMode="signin" />} />
        <Route
          path="/app"
          element={
            <ProtectedRoute>
              <AppShell />
            </ProtectedRoute>
          }
        >
          <Route
            index
            element={
              <AppSectionPlaceholder
                title="Dashboard"
                subtitle="See your spending in rupees, log a quick expense, and check your category limits."
              />
            }
          />
          <Route
            path="add"
            element={
              <AppSectionPlaceholder
                title="Add expense"
                subtitle="Type what you spent or attach a receipt."
              />
            }
          />
          <Route
            path="review"
            element={
              <AppSectionPlaceholder
                title="Review"
                subtitle="Entries that need your attention."
              />
            }
          />
          <Route
            path="expenses"
            element={
              <AppSectionPlaceholder
                title="All expenses"
                subtitle="Search every entry."
              />
            }
          />
          <Route
            path="budgets"
            element={
              <AppSectionPlaceholder
                title="Budgets & trends"
                subtitle="Monthly category limits and spending patterns."
              />
            }
          />
          <Route
            path="settings"
            element={
              <AppSectionPlaceholder
                title="Settings"
                subtitle="Currency, categories, and data."
              />
            }
          />
        </Route>
      </Routes>
    </AuthProvider>
  );
}
