import { useEffect, useState } from 'react';
import { Link, Route, Routes } from 'react-router-dom';

function PlaceholderPage({ title }) {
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
          <h1 className="font-headline text-title-lg text-on-card">{title}</h1>
        </div>
        <p className="font-body text-body-md text-on-surface-variant">
          Expenses &amp; receipt proof.
        </p>
        <div className="flex flex-wrap gap-gutter-sm">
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
        </div>
        <p className="font-body text-label-sm text-on-surface-variant" data-testid="health-status">
          {health ? (health.ok ? 'API ready' : 'API unavailable') : 'Checking API...'}
        </p>
      </main>
    </div>
  );
}

export default function App() {
  return (
    <Routes>
      <Route path="/" element={<PlaceholderPage title="ReceiptVault" />} />
      <Route path="/signup" element={<PlaceholderPage title="Create account" />} />
      <Route path="/signin" element={<PlaceholderPage title="Sign in" />} />
      <Route path="/app/*" element={<PlaceholderPage title="Dashboard" />} />
    </Routes>
  );
}
