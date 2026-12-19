import { useEffect, useState } from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { useAuth } from '../lib/authContext.jsx';
import Logo from './Logo.jsx';

const SLOW_AFTER_MS = 2500;

/** The server sleeps when nobody uses it, so the first visit can take up to a minute. */
function Opening({ isOffline }) {
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setSlow(true), SLOW_AFTER_MS);
    return () => clearTimeout(timer);
  }, []);

  const message = isOffline
    ? 'You are offline. ReceiptVault opens as soon as you are connected.'
    : 'Waking up the server. This can take up to a minute the first time.';
  return (
    <main
      aria-busy="true"
      className="on-dark min-h-dvh bg-sidebar text-on-sidebar flex flex-col items-center justify-center gap-gutter-lg px-gutter-md text-center"
    >
      <Logo />
      <span className="flex items-center gap-gutter-sm" aria-hidden="true">
        <span className="rv-dot-1 w-2 h-2 rounded-full bg-lime-accent" />
        <span className="rv-dot-2 w-2 h-2 rounded-full bg-lime-accent" />
        <span className="rv-dot-3 w-2 h-2 rounded-full bg-lime-accent" />
      </span>
      <p
        role="status"
        className="min-h-[48px] max-w-xs font-body text-body-lg text-on-sidebar-muted"
      >
        {slow || isOffline ? message : ''}
      </p>
    </main>
  );
}

export default function ProtectedRoute({ children }) {
  const { status, isOffline } = useAuth();
  const location = useLocation();

  if (status === 'loading') return <Opening isOffline={isOffline} />;
  if (status === 'unauthenticated') {
    const from = location.pathname + location.search;
    return <Navigate to="/signin" replace state={{ from }} />;
  }
  return children;
}
