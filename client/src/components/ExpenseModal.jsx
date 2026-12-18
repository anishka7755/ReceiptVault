import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { apiFetch, mapClientError } from '../lib/api.js';
import { formatFullDate, formatINR, formatMoment } from '../lib/format.js';
import { RECEIPT_ACCEPT, prepareReceiptFile, validateReceiptFile } from '../lib/receiptFile.js';
import Modal, { FormError } from './Modal.jsx';
import { ReviewDot } from './ReviewDot.jsx';

const ZOOM = { min: 75, max: 150, step: 25 };
const PILL =
  'inline-flex items-center justify-center rounded-full border border-outline px-gutter-md py-gutter-xs font-label hover:bg-surface-container disabled:opacity-60 min-h-[44px] lg:min-h-0';

function useProofImage(expense) {
  const [state, setState] = useState({ url: '', isPdf: false, failed: false });
  const [attempt, setAttempt] = useState(0);

  // Proof is private, so it is fetched with the access token instead of a plain image link.
  useEffect(() => {
    if (!expense.hasProof) return undefined;
    const controller = new AbortController();
    let objectUrl = '';
    setState({ url: '', failed: false });
    apiFetch(`/expenses/${expense.id}/proof`, { signal: controller.signal, as: 'blob' })
      .then((blob) => {
        if (controller.signal.aborted) return;
        objectUrl = URL.createObjectURL(blob);
        setState({ url: objectUrl, isPdf: blob.type === 'application/pdf', failed: false });
      })
      .catch(() => {
        if (!controller.signal.aborted) setState({ url: '', failed: true });
      });
    return () => {
      controller.abort();
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [expense.id, expense.hasProof, attempt]);

  return {
    ...state,
    fail: () => setState({ url: '', failed: true }),
    retry: () => setAttempt((n) => n + 1),
  };
}

function ProofViewer({ expense, name }) {
  const image = useProofImage(expense);
  const [zoom, setZoom] = useState(100);

  if (image.failed) {
    return (
      <>
        <p role="alert" className="font-body text-body-md text-on-surface-variant text-center">
          This receipt could not be opened.
        </p>
        <button type="button" onClick={image.retry} className={`${PILL} text-label-lg`}>
          Try again
        </button>
      </>
    );
  }
  if (image.url && image.isPdf) {
    return (
      <>
        {/* Phones cannot show a PDF inside a page, so there the link opens it */}
        <iframe
          src={image.url}
          title={`Receipt for ${name}`}
          className="hidden lg:block w-full h-[45dvh] rounded-lg border border-outline-variant"
        />
        <a href={image.url} target="_blank" rel="noreferrer" className={`${PILL} text-label-lg`}>
          Open PDF
        </a>
      </>
    );
  }
  return (
    <>
      <div className="w-full h-[45dvh] overflow-auto flex" tabIndex={-1}>
        {image.url ? (
          // At 100% the whole receipt fits. Zooming in scrolls instead of cropping.
          <div className="m-auto shrink-0" style={{ width: `${zoom}%`, height: `${zoom}%` }}>
            <img
              src={image.url}
              alt={`Receipt for ${name}`}
              onError={image.fail}
              className="w-full h-full object-contain"
            />
          </div>
        ) : (
          <p role="status" className="m-auto font-body text-body-md text-on-surface-variant">
            Opening receipt...
          </p>
        )}
      </div>
      <div className="flex items-center gap-gutter-sm">
        <button
          type="button"
          aria-label="Zoom out"
          disabled={zoom <= ZOOM.min}
          onClick={() => setZoom((z) => Math.max(ZOOM.min, z - ZOOM.step))}
          className={`${PILL} text-label-sm`}
        >
          Zoom -
        </button>
        <span aria-live="polite" className="font-label text-label-sm tabular-nums">
          {zoom}%
        </span>
        <button
          type="button"
          aria-label="Zoom in"
          disabled={zoom >= ZOOM.max}
          onClick={() => setZoom((z) => Math.min(ZOOM.max, z + ZOOM.step))}
          className={`${PILL} text-label-sm`}
        >
          Zoom +
        </button>
      </div>
    </>
  );
}

function AttachReceipt({ expense, onAttached }) {
  const inputRef = useRef(null);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');

  async function handleFile(e) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const problem = validateReceiptFile(file);
    setError(problem || '');
    if (problem) return;

    setPending(true);
    try {
      const processed = await prepareReceiptFile(file);
      const body = new FormData();
      body.append('image', processed, processed.name);
      const res = await apiFetch(`/expenses/${expense.id}/proof`, { method: 'POST', body });
      onAttached(res.expense);
    } catch (err) {
      setError(mapClientError(err));
    } finally {
      setPending(false);
    }
  }

  return (
    <>
      <p className="font-body text-body-md text-on-surface-variant text-center">
        No receipt is attached to this expense.
      </p>
      <input
        ref={inputRef}
        type="file"
        accept={RECEIPT_ACCEPT}
        aria-label="Choose receipt file"
        onChange={handleFile}
        className="hidden"
      />
      <button
        type="button"
        disabled={pending}
        onClick={() => inputRef.current?.click()}
        className="inline-flex items-center justify-center gap-gutter-xs rounded-full bg-lime-accent text-on-lime-accent px-gutter-md py-gutter-xs font-label text-label-lg hover:bg-lime-hover disabled:opacity-60 min-h-[44px]"
      >
        <span className="material-symbols-outlined text-title-sm" aria-hidden="true">
          attach_file
        </span>
        {pending ? 'Attaching...' : 'Attach receipt'}
      </button>
      <FormError>{error}</FormError>
    </>
  );
}

const CREATED = {
  text: 'Recorded via chat',
  voice: 'Recorded by voice',
  upload: 'Recorded from a receipt photo',
  suggestion: 'Added from a suggestion',
  manual: 'Recorded',
};
const EVENTS = {
  proof_attached: 'Receipt photo attached',
  edited: 'Details changed',
  answered: 'Question answered',
  answer_unreadable: 'Answer could not be read',
  deferred: 'Left for later',
  flagged_duplicate: 'Marked as a possible duplicate',
  resolved_log: 'Checked and logged',
  resolved_keep_both: 'Kept as a separate expense',
  resolved_keep_new: 'Kept instead of the earlier entry',
};

function History({ expense, timezone }) {
  const [events, setEvents] = useState(null);

  useEffect(() => {
    let cancelled = false;
    apiFetch(`/expenses/${expense.id}`)
      .then((res) => {
        if (!cancelled) setEvents(res.events ?? []);
      })
      .catch(() => {
        if (!cancelled) setEvents([]);
      });
    return () => {
      cancelled = true;
    };
    // updatedAt: an attached receipt or an edit adds a line
  }, [expense.id, expense.updatedAt]);

  const lines = (events ?? []).map((event) => ({
    id: event.id,
    time: formatMoment(event.createdAt, timezone),
    text:
      event.event === 'created'
        ? (CREATED[event.detail?.source ?? expense.source] ?? 'Recorded')
        : (EVENTS[event.event] ?? 'Updated'),
  }));
  return (
    <div className="flex flex-col gap-gutter-xs">
      <h3 className="font-label text-label-lg text-on-card">History</h3>
      <ul className="font-body text-body-md text-on-surface-variant flex flex-col gap-gutter-xs">
        {events === null && <li>Loading history...</li>}
        {events !== null && lines.length === 0 && (
          <li>{formatMoment(expense.loggedAt, timezone)} — Recorded</li>
        )}
        {lines.map((line) => (
          <li key={line.id}>
            {line.time} — {line.text}
          </li>
        ))}
      </ul>
    </div>
  );
}

function DeleteButton({ expense, onDeleted }) {
  const [asking, setAsking] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');

  async function handleDelete() {
    setPending(true);
    setError('');
    try {
      await apiFetch(`/expenses/${expense.id}`, { method: 'DELETE' });
      onDeleted();
    } catch (err) {
      setError(mapClientError(err));
      setPending(false);
    }
  }

  if (!asking) {
    return (
      <button type="button" onClick={() => setAsking(true)} className={`${PILL} text-label-lg`}>
        Delete
      </button>
    );
  }
  return (
    <div className="flex flex-wrap items-center gap-gutter-sm">
      <span className="font-body text-body-md text-on-card">Delete this for good?</span>
      <button
        type="button"
        disabled={pending}
        onClick={handleDelete}
        className="inline-flex items-center justify-center rounded-full bg-over-budget text-on-over-budget px-gutter-md py-gutter-xs font-label text-label-lg hover:opacity-90 disabled:opacity-60 min-h-[44px] lg:min-h-0"
      >
        Yes, delete
      </button>
      <button
        type="button"
        disabled={pending}
        onClick={() => setAsking(false)}
        className={`${PILL} text-label-lg`}
      >
        Keep it
      </button>
      <FormError>{error}</FormError>
    </div>
  );
}

/** One expense: its receipt with zoom (or Attach receipt), history and, if allowed, actions. */
export default function ExpenseModal({ expense, timezone, onClose, onChanged, onEdit, onDeleted }) {
  const name = expense.merchant || expense.category?.name || 'No shop name';
  const details = [
    expense.amount && formatINR(expense.amount),
    expense.category?.name,
    expense.expenseDate && formatFullDate(expense.expenseDate),
  ].filter(Boolean);

  return (
    <Modal
      title={`${expense.hasProof ? 'Receipt proof' : 'Expense'} · ${name}`}
      subtitle={details.join(' · ')}
      closeLabel={expense.hasProof ? 'Close proof viewer' : 'Close expense'}
      size="max-w-2xl"
      onClose={onClose}
    >
      <div className="bg-surface rounded-xl border border-outline-variant p-gutter-lg flex flex-col items-center gap-gutter-md">
        {expense.hasProof ? (
          <ProofViewer expense={expense} name={name} />
        ) : (
          <AttachReceipt expense={expense} onAttached={onChanged} />
        )}
      </div>
      {onEdit && expense.status !== 'LOGGED' && (
        <p className="flex flex-wrap items-center gap-x-gutter-sm font-body text-body-md text-on-card">
          <ReviewDot label="Needs review" />
          {expense.status === 'DUPLICATE_FLAGGED'
            ? 'This may be a duplicate.'
            : 'This entry still needs a check.'}
          <Link
            to="/app/review"
            className="inline-flex items-center font-label text-label-lg text-primary underline underline-offset-4 min-h-[44px] lg:min-h-0"
          >
            Decide in Review
          </Link>
        </p>
      )}
      {expense.note && (
        <p className="font-body text-body-md text-on-surface-variant [overflow-wrap:anywhere]">
          Note: {expense.note}
        </p>
      )}
      <History expense={expense} timezone={timezone} />
      {onEdit && (
        <div className="flex flex-wrap items-center gap-gutter-sm">
          <button type="button" onClick={onEdit} className={`${PILL} text-label-lg`}>
            Change
          </button>
          <DeleteButton expense={expense} onDeleted={onDeleted} />
        </div>
      )}
    </Modal>
  );
}
