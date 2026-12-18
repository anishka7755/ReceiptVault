import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import Logo from './Logo.jsx';

const SECTIONS = [
  { href: '#how-it-works', label: 'How it works' },
  { href: '#features', label: 'Features' },
  { href: '#questions', label: 'Questions' },
];
const DRAWER_ITEM =
  'rounded-xl px-gutter-md py-gutter-sm font-label text-label-lg hover:bg-secondary-dark min-h-[44px] flex items-center text-left';

export default function PublicHeader({ signedIn, mainLink, onSignOut }) {
  const [open, setOpen] = useState(false);
  const drawerRef = useRef(null);
  const toggleRef = useRef(null);
  const closeRef = useRef(null);

  useEffect(() => {
    if (!open) return undefined;
    const { overflow } = document.body.style;
    document.body.style.overflow = 'hidden';
    closeRef.current.focus();

    function handleKeyDown(e) {
      if (e.key === 'Escape') {
        setOpen(false);
        toggleRef.current?.focus();
      }
      if (e.key !== 'Tab') return;
      const items = [...drawerRef.current.querySelectorAll('a, button')];
      const edge = e.shiftKey ? items[0] : items.at(-1);
      if (document.activeElement === edge) {
        e.preventDefault();
        (e.shiftKey ? items.at(-1) : items[0]).focus();
      }
    }
    const wide = window.matchMedia('(min-width: 768px)');
    const closeWhenWide = (e) => e.matches && setOpen(false);
    document.addEventListener('keydown', handleKeyDown);
    wide.addEventListener('change', closeWhenWide);
    return () => {
      document.body.style.overflow = overflow;
      document.removeEventListener('keydown', handleKeyDown);
      wide.removeEventListener('change', closeWhenWide);
    };
  }, [open]);

  return (
    <header className="bg-sidebar text-on-sidebar on-dark sticky top-0 z-30 pt-[env(safe-area-inset-top)]">
      <div className="max-w-6xl mx-auto px-gutter-md lg:px-gutter-xl py-gutter-sm lg:py-gutter-md flex items-center justify-between gap-gutter-sm sm:gap-gutter-md">
        <div className="flex items-center gap-gutter-sm">
          <button
            id="public-menu-toggle"
            ref={toggleRef}
            type="button"
            aria-expanded={open}
            aria-controls="public-nav-drawer"
            aria-label="Open navigation menu"
            onClick={() => setOpen(true)}
            className="md:hidden inline-flex items-center justify-center rounded-lg bg-secondary-dark text-on-secondary-dark p-gutter-xs hover:opacity-90 min-w-[44px] min-h-[44px]"
          >
            <span className="material-symbols-outlined text-title-md" aria-hidden="true">
              menu
            </span>
          </button>
          <a
            href="#top"
            className="text-on-sidebar inline-flex items-center min-h-[44px] md:min-h-0 rounded-lg"
          >
            {/* The smallest phones keep the name and drop the mark */}
            <Logo className="[&>svg]:hidden min-[380px]:[&>svg]:block" />
          </a>
        </div>
        <Link
          to={mainLink.to}
          aria-label={mainLink.label}
          className="md:hidden inline-flex items-center justify-center rounded-full bg-lime-accent text-on-lime-accent px-gutter-md py-gutter-xs font-label text-label-lg shrink-0 min-h-[44px]"
        >
          {/* The full label does not fit next to the name on a 320px screen */}
          {signedIn ? 'Dashboard' : mainLink.label}
        </Link>
        <nav
          aria-label="Public navigation"
          className="hidden md:flex items-center gap-gutter-md lg:gap-gutter-lg"
        >
          {SECTIONS.map(({ href, label }) => (
            <a
              key={href}
              href={href}
              className="font-label text-label-lg text-on-sidebar-muted hover:text-on-sidebar"
            >
              {label}
            </a>
          ))}
          {signedIn ? (
            <button
              type="button"
              onClick={onSignOut}
              className="font-label text-label-lg text-on-sidebar hover:text-lime-accent"
            >
              Sign out
            </button>
          ) : (
            <Link
              to="/signin"
              className="font-label text-label-lg text-on-sidebar hover:text-lime-accent"
            >
              Sign in
            </Link>
          )}
          <Link
            to={mainLink.to}
            className="inline-flex items-center justify-center rounded-full bg-lime-accent text-on-lime-accent px-gutter-lg py-gutter-xs font-label text-label-lg transition-opacity duration-state-change hover:bg-lime-hover"
          >
            {mainLink.label}
          </Link>
        </nav>
      </div>

      {open && (
        <div
          id="public-nav-backdrop"
          onClick={() => setOpen(false)}
          aria-hidden="true"
          className="fixed inset-0 z-40 bg-sidebar/60 md:hidden"
        />
      )}
      <aside
        id="public-nav-drawer"
        ref={drawerRef}
        role="dialog"
        aria-modal="true"
        aria-label="Menu"
        className={`${open ? 'flex' : 'hidden'} md:hidden fixed inset-y-0 left-0 z-50 w-72 max-w-[85vw] flex-col gap-gutter-xl overflow-y-auto bg-sidebar text-on-sidebar p-gutter-lg`}
      >
        <div className="flex items-center justify-between gap-gutter-sm">
          <Logo className="px-gutter-sm" />
          <button
            id="public-menu-close"
            ref={closeRef}
            type="button"
            aria-label="Close navigation menu"
            onClick={() => {
              setOpen(false);
              toggleRef.current?.focus();
            }}
            className="inline-flex items-center justify-center rounded-lg bg-secondary-dark text-on-secondary-dark p-gutter-xs hover:opacity-90 min-w-[44px] min-h-[44px]"
          >
            <span className="material-symbols-outlined text-title-md" aria-hidden="true">
              close
            </span>
          </button>
        </div>
        <nav aria-label="Mobile public navigation" className="flex flex-col gap-gutter-xs">
          {SECTIONS.map(({ href, label }) => (
            <a
              key={href}
              href={href}
              onClick={() => setOpen(false)}
              className={`${DRAWER_ITEM} text-on-sidebar`}
            >
              {label}
            </a>
          ))}
          {signedIn ? (
            <button
              type="button"
              onClick={() => {
                setOpen(false);
                onSignOut();
              }}
              className={`${DRAWER_ITEM} text-lime-accent`}
            >
              Sign out
            </button>
          ) : (
            <Link to="/signin" className={`${DRAWER_ITEM} text-lime-accent`}>
              Sign in
            </Link>
          )}
        </nav>
      </aside>
    </header>
  );
}
