import { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import Logo from '../components/Logo.jsx';
import { PaperReceipt, RecordedCard } from '../components/ReceiptArt.jsx';
import { useAuth } from '../lib/authContext.jsx';

export default function AuthPage({ initialMode = 'signup' }) {
  const location = useLocation();
  const navigate = useNavigate();
  const { register, login, status } = useAuth();

  const isSignUp =
    location.pathname === '/signup' ||
    (location.pathname !== '/signin' && initialMode === 'signup');

  const [displayName, setDisplayName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState('');
  const [fieldErrors, setFieldErrors] = useState({});

  useEffect(() => {
    if (status === 'authenticated') {
      const dest = location.state?.from || '/app';
      navigate(dest, { replace: true });
    }
  }, [status, navigate, location.state]);

  useEffect(() => {
    document.title = `${isSignUp ? 'Create account' : 'Sign in'} · ReceiptVault`;
  }, [isSignUp]);

  function handleSwitchMode() {
    setFormError('');
    setFieldErrors({});
    navigate(isSignUp ? '/signin' : '/signup');
  }

  async function handleSubmit(e) {
    e.preventDefault();
    setFormError('');
    setFieldErrors({});

    const trimmedEmail = email.trim();
    const nextFieldErrors = {};
    if (!trimmedEmail) {
      nextFieldErrors.email = 'Enter your email address.';
    }
    if (isSignUp && password.length < 8) {
      nextFieldErrors.password = 'Password must be at least 8 characters.';
    } else if (!isSignUp && !password) {
      nextFieldErrors.password = 'Enter your password.';
    }

    if (Object.keys(nextFieldErrors).length > 0) {
      setFieldErrors(nextFieldErrors);
      return;
    }

    setSubmitting(true);
    try {
      if (isSignUp) {
        await register({
          email: trimmedEmail,
          password,
          displayName: displayName.trim() || undefined,
        });
      } else {
        await login({
          email: trimmedEmail,
          password,
        });
      }
      const dest = location.state?.from || '/app';
      navigate(dest, { replace: true });
    } catch (err) {
      setFormError(err.message || 'Could not complete request.');
      if (err.fields && Object.keys(err.fields).length > 0) {
        setFieldErrors(err.fields);
      }
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="bg-surface text-on-surface font-body min-h-dvh antialiased lg:grid lg:grid-cols-2">
      <aside
        aria-hidden="true"
        className="hidden lg:flex flex-col justify-between bg-sidebar text-on-sidebar p-[48px]"
      >
        <Logo />
        <div className="relative w-[340px] mx-auto pb-[52px]">
          <PaperReceipt />
          <RecordedCard className="absolute bottom-0 -left-gutter-xl" />
        </div>
        <p className="font-display text-[26px] leading-9 tracking-[-0.01em] max-w-md">
          Every rupee, with its receipt.
        </p>
      </aside>
      <div className="min-h-dvh flex flex-col justify-center items-center px-gutter-md py-gutter-xl">
        <main className="rv-rise w-full max-w-md flex flex-col gap-gutter-lg">
          <div className="flex items-center justify-between">
            <Link
              to="/"
              className="inline-flex items-center gap-gutter-xs font-label text-label-lg text-primary hover:underline underline-offset-4 min-h-[44px]"
            >
              <span className="material-symbols-outlined text-title-sm" aria-hidden="true">
                arrow_back
              </span>
              <span>Back to home</span>
            </Link>
            <Logo className="lg:hidden" />
          </div>

          <section className="bg-surface-container-lowest text-on-card border border-outline-variant rounded-xl shadow-card p-gutter-lg sm:p-gutter-xl flex flex-col gap-gutter-lg">
            <header className="flex flex-col gap-gutter-xs">
              <h1
                id="auth-title"
                className="font-display font-semibold tracking-[-0.02em] text-headline-lg-mobile lg:text-[40px] lg:leading-[46px] text-on-card"
              >
                {isSignUp ? 'Create account' : 'Sign in'}
              </h1>
              <p id="auth-subtitle" className="font-body text-body-lg text-on-surface-variant">
                {isSignUp
                  ? 'Start tracking expenses and keeping receipt proof in rupees.'
                  : 'Welcome back. Open your saved expenses and receipts.'}
              </p>
            </header>

            {formError && (
              <div
                role="alert"
                className="rounded-md bg-over-budget-container text-on-over-budget-container px-gutter-md py-gutter-sm font-body text-body-md"
              >
                {formError}
              </div>
            )}

            <form onSubmit={handleSubmit} noValidate className="flex flex-col gap-gutter-md">
              {isSignUp && (
                <div className="flex flex-col gap-gutter-xs">
                  <label htmlFor="signup-name" className="font-label text-label-lg text-on-card">
                    Name
                  </label>
                  <input
                    id="signup-name"
                    type="text"
                    autoComplete="name"
                    placeholder="Aarav Mehta"
                    value={displayName}
                    onChange={(e) => setDisplayName(e.target.value)}
                    className="rounded-md border border-outline bg-surface px-gutter-md py-gutter-sm font-body text-body-lg text-on-surface focus:border-primary focus:ring-primary min-h-[44px]"
                  />
                </div>
              )}

              <div className="flex flex-col gap-gutter-xs">
                <label
                  htmlFor={isSignUp ? 'signup-email' : 'signin-email'}
                  className="font-label text-label-lg text-on-card"
                >
                  Email
                </label>
                <input
                  id={isSignUp ? 'signup-email' : 'signin-email'}
                  type="email"
                  autoComplete="email"
                  placeholder="aarav@example.in"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  aria-invalid={Boolean(fieldErrors.email)}
                  className="rounded-md border border-outline bg-surface px-gutter-md py-gutter-sm font-body text-body-lg text-on-surface focus:border-primary focus:ring-primary min-h-[44px]"
                />
                {fieldErrors.email && (
                  <p className="font-body text-body-md text-over-budget-text">
                    {fieldErrors.email}
                  </p>
                )}
              </div>

              <div className="flex flex-col gap-gutter-xs">
                <label
                  htmlFor={isSignUp ? 'signup-password' : 'signin-password'}
                  className="font-label text-label-lg text-on-card"
                >
                  Password
                </label>
                <input
                  id={isSignUp ? 'signup-password' : 'signin-password'}
                  type="password"
                  autoComplete={isSignUp ? 'new-password' : 'current-password'}
                  placeholder={isSignUp ? 'At least 8 characters' : 'Your password'}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  aria-invalid={Boolean(fieldErrors.password)}
                  className="rounded-md border border-outline bg-surface px-gutter-md py-gutter-sm font-body text-body-lg text-on-surface focus:border-primary focus:ring-primary min-h-[44px]"
                />
                {fieldErrors.password && (
                  <p className="font-body text-body-md text-over-budget-text">
                    {fieldErrors.password}
                  </p>
                )}
              </div>

              <button
                type="submit"
                disabled={submitting}
                className="mt-gutter-xs inline-flex items-center justify-center rounded-full bg-lime-accent text-on-lime-accent px-gutter-xl py-gutter-md font-label text-label-lg transition-opacity duration-state-change hover:bg-lime-hover disabled:opacity-60 min-h-[44px]"
              >
                <span>
                  {submitting
                    ? isSignUp
                      ? 'Creating account...'
                      : 'Signing in...'
                    : isSignUp
                      ? 'Create account'
                      : 'Sign in'}
                </span>
              </button>
            </form>

            <footer className="border-t border-outline-variant pt-gutter-md flex items-center justify-between gap-gutter-sm">
              <span id="switch-prompt" className="font-body text-body-md text-on-surface-variant">
                {isSignUp ? 'Already have an account?' : 'New to ReceiptVault?'}
              </span>
              <button
                id="switch-btn"
                type="button"
                onClick={handleSwitchMode}
                className="font-label text-label-lg text-primary underline underline-offset-4 min-h-[44px] min-w-[44px] px-gutter-xs inline-flex items-center justify-center"
              >
                <span>{isSignUp ? 'Sign in' : 'Create account'}</span>
              </button>
            </footer>
          </section>
        </main>
      </div>
    </div>
  );
}
