import { useEffect, useId, useRef } from 'react';

const FOCUSABLE =
  'button:not([disabled]), a[href], input:not([disabled]):not([type="file"]), select:not([disabled]), textarea';

/** Dialog shell: full screen below sm, focus kept inside, closes on Escape and the backdrop. */
export default function Modal({ title, subtitle, onClose, closeLabel = 'Close', size = 'max-w-md', children }) {
  const dialogRef = useRef(null);
  const closeRef = useRef(null);
  const titleId = useId();

  useEffect(() => {
    const opener = document.activeElement;
    const { overflow } = document.body.style;
    document.body.style.overflow = 'hidden';
    closeRef.current?.focus();
    return () => {
      document.body.style.overflow = overflow;
      opener?.focus?.();
    };
  }, []);

  useEffect(() => {
    function handleKeyDown(e) {
      if (e.key === 'Escape') onClose();
      if (e.key !== 'Tab') return;
      const items = [...dialogRef.current.querySelectorAll(FOCUSABLE)];
      const edge = e.shiftKey ? items[0] : items.at(-1);
      if (document.activeElement === edge || !dialogRef.current.contains(document.activeElement)) {
        e.preventDefault();
        (e.shiftKey ? items.at(-1) : items[0]).focus();
      }
    }
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [onClose]);

  return (
    <div
      ref={dialogRef}
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className="rv-backdrop fixed inset-0 z-50 bg-sidebar/60 flex items-end sm:items-center justify-center sm:p-gutter-md"
    >
      <div
        className={`rv-dialog bg-surface-container-lowest text-on-card rounded-t-xl sm:rounded-xl shadow-raised ${size} w-full max-h-[92dvh] sm:max-h-full overflow-y-auto overscroll-contain px-gutter-md sm:px-gutter-lg pt-gutter-lg pb-[calc(24px+env(safe-area-inset-bottom))] flex flex-col gap-gutter-md`}
      >
        <header className="flex items-center justify-between gap-gutter-md">
          <div className="flex flex-col min-w-0">
            <h2
              id={titleId}
              className="font-headline text-title-lg text-on-card [overflow-wrap:anywhere]"
            >
              {title}
            </h2>
            {subtitle && (
              <span className="font-body text-body-md text-on-surface-variant">{subtitle}</span>
            )}
          </div>
          <button
            ref={closeRef}
            type="button"
            aria-label={closeLabel}
            onClick={onClose}
            className="inline-flex items-center justify-center w-10 h-10 min-w-[44px] min-h-[44px] lg:min-w-0 lg:min-h-0 rounded-full border border-outline-variant hover:bg-surface-container shrink-0"
          >
            <span className="material-symbols-outlined text-title-md" aria-hidden="true">
              close
            </span>
          </button>
        </header>
        {children}
      </div>
    </div>
  );
}

export function FormError({ children }) {
  if (!children) return null;
  return (
    <p
      role="alert"
      className="rounded-lg bg-over-budget-container text-on-over-budget-container px-gutter-md py-gutter-sm font-body text-body-md"
    >
      {children}
    </p>
  );
}
