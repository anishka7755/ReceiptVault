import { Navigate, useLocation } from 'react-router-dom';
import { useAuth } from '../lib/authContext.jsx';

export default function ProtectedRoute({ children }) {
  const { status } = useAuth();
  const location = useLocation();

  if (status === 'loading') {
    return (
      <div className="min-h-dvh bg-surface text-on-surface flex items-center justify-center px-gutter-md">
        <div className="w-full max-w-md bg-surface-container-lowest border border-outline-variant rounded-xl p-gutter-xl flex flex-col gap-gutter-md">
          <div className="h-6 w-36 rounded bg-surface-container animate-pulse" />
          <div className="h-4 w-64 rounded bg-surface-container animate-pulse" />
          <div className="h-10 w-full rounded-full bg-surface-container animate-pulse" />
        </div>
      </div>
    );
  }

  if (status === 'unauthenticated') {
    return <Navigate to="/signin" replace state={{ from: location.pathname }} />;
  }

  return children;
}
