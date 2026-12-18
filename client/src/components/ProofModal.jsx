import { useEffect, useRef, useState } from 'react';
import { apiFetch } from '../lib/api.js';
import { formatFullDate, formatINR } from '../lib/format.js';

export default function ProofModal({ expense, onClose }) {
  const [imageUrl, setImageUrl] = useState('');
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const dialogRef = useRef(null);
  const closeRef = useRef(null);

  // Proof is private, so it is fetched with the access token instead of a plain image link.
  useEffect(() => {
    const controller = new AbortController();
    let objectUrl = '';
    setFailed(false);
    setImageUrl('');
    apiFetch(`/expenses/${expense.id}/proof`, { signal: controller.signal, as: 'blob' })
      .then((blob) => {
        if (controller.signal.aborted) return;
        objectUrl = URL.createObjectURL(blob);
        setImageUrl(objectUrl);
      })
      .catch(() => {
        if (!controller.signal.aborted) setFailed(true);
      });
    return () => {
      controller.abort();
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [expense.id, attempt]);

  useEffect(() => {
    const opener = document.activeElement;
    closeRef.current?.focus();
    return () => opener?.focus?.();
  }, []);

  useEffect(() => {
    function handleKeyDown(e) {
      if (e.key === 'Escape') onClose();
      if (e.key !== 'Tab') return;
      const buttons = [...dialogRef.current.querySelectorAll('button')];
      const edge = e.shiftKey ? buttons[0] : buttons.at(-1);
      if (document.activeElement === edge || !dialogRef.current.contains(document.activeElement)) {
        e.preventDefault();
        (e.shiftKey ? buttons.at(-1) : buttons[0]).focus();
      }
    }
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [onClose]);

  const name = expense.merchant || expense.category?.name || 'No shop name';
  const details = [
    expense.amount && formatINR(expense.amount),
    expense.category?.name,
    expense.expenseDate && formatFullDate(expense.expenseDate),
  ].filter(Boolean);

  return (
    <div
      id="proof-modal"
      ref={dialogRef}
      role="dialog"
      aria-modal="true"
      aria-labelledby="proof-modal-title"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className="fixed inset-0 z-50 bg-sidebar/75 flex items-center justify-center sm:p-gutter-md"
    >
      <div className="bg-surface-container-lowest text-on-card border border-outline-variant sm:rounded-xl max-w-2xl w-full h-full sm:h-auto sm:max-h-full overflow-y-auto p-gutter-lg flex flex-col gap-gutter-md">
        <header className="flex items-center justify-between gap-gutter-md">
          <div className="flex flex-col min-w-0">
            <h2
              id="proof-modal-title"
              className="font-headline text-title-lg text-on-card [overflow-wrap:anywhere]"
            >
              Receipt proof &middot; {name}
            </h2>
            <span className="font-body text-body-md text-on-surface-variant">
              {details.join(' · ')}
            </span>
          </div>
          <button
            id="close-proof"
            ref={closeRef}
            type="button"
            aria-label="Close proof viewer"
            onClick={onClose}
            className="inline-flex items-center justify-center w-10 h-10 min-w-[44px] min-h-[44px] lg:min-w-0 lg:min-h-0 rounded-full border border-outline-variant hover:bg-surface-container shrink-0"
          >
            <span className="material-symbols-outlined text-title-md" aria-hidden="true">
              close
            </span>
          </button>
        </header>
        <div className="bg-surface rounded-xl border border-outline-variant p-gutter-lg flex flex-col items-center justify-center gap-gutter-md min-h-48">
          {imageUrl && !failed && (
            <img
              src={imageUrl}
              alt={`Receipt for ${name}`}
              onError={() => setFailed(true)}
              className="max-w-full max-h-[60dvh] object-contain rounded-lg"
            />
          )}
          {!imageUrl && !failed && (
            <p role="status" className="font-body text-body-md text-on-surface-variant">
              Opening receipt...
            </p>
          )}
          {failed && (
            <>
              <p role="alert" className="font-body text-body-md text-on-surface-variant text-center">
                This receipt could not be opened.
              </p>
              <button
                type="button"
                onClick={() => setAttempt((n) => n + 1)}
                className="inline-flex items-center justify-center rounded-full border border-outline px-gutter-md py-gutter-xs font-label text-label-lg hover:bg-surface-container min-h-[44px]"
              >
                Try again
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
