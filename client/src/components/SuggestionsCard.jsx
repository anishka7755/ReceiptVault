import { useState } from 'react';
import { Link } from 'react-router-dom';
import { apiFetch, mapClientError } from '../lib/api.js';
import { formatINR } from '../lib/format.js';

const BUTTON =
  'inline-flex items-center justify-center rounded-full py-gutter-xs font-label disabled:opacity-60 min-h-[44px] lg:min-h-0';
const OUTLINE = `${BUTTON} bg-surface-container-lowest text-on-card border border-outline px-gutter-md text-label-lg hover:bg-surface-container`;

function Suggestion({ item, onHide, onChanged }) {
  const [pending, setPending] = useState(false);
  const [reply, setReply] = useState(null);
  const [error, setError] = useState('');
  const path = `/suggestions/${encodeURIComponent(item.key)}`;

  async function run(work) {
    setPending(true);
    setError('');
    try {
      await work();
    } catch (err) {
      setError(mapClientError(err));
    } finally {
      setPending(false);
    }
  }

  const handleAdd = () =>
    run(async () => {
      setReply(await apiFetch(`${path}/accept`, { method: 'POST' }));
      onChanged();
    });

  const handleUndo = () =>
    run(async () => {
      await apiFetch(`/expenses/${reply.expense.id}`, { method: 'DELETE' });
      setReply(null);
      onChanged();
    });

  const handleDismiss = (mode) =>
    run(async () => {
      await apiFetch(`${path}/dismiss`, { method: 'POST', body: JSON.stringify({ mode }) });
      onHide(item.key);
    });

  return (
    <li className="flex flex-col justify-between gap-gutter-md py-gutter-md first:pt-0 last:pb-0 lg:py-0 lg:px-gutter-lg lg:first:pl-0 lg:last:pr-0">
      <p role="status" className="font-title text-title-md text-on-card text-balance [overflow-wrap:anywhere]">
        {reply
          ? reply.message
          : `${item.merchant} ${formatINR(item.amount)}, ${item.reason[0].toLowerCase()}${item.reason.slice(1)}`}
      </p>
      {error && (
        <p role="alert" className="font-body text-body-md text-over-budget-text">
          {error}
        </p>
      )}
      <div className="flex flex-wrap items-center gap-gutter-sm">
        {reply ? (
          <>
            <button type="button" disabled={pending} onClick={handleUndo} className={OUTLINE}>
              Undo
            </button>
            {reply.kind !== 'logged' && (
              <Link to="/app/review" className={OUTLINE}>
                Open Review
              </Link>
            )}
          </>
        ) : (
          <>
            <button
              type="button"
              disabled={pending}
              onClick={handleAdd}
              className={`${BUTTON} bg-primary text-on-primary px-gutter-md text-label-lg transition-opacity duration-state-change hover:opacity-90`}
            >
              Add today
            </button>
            <button
              type="button"
              disabled={pending}
              onClick={() => handleDismiss('today')}
              className={OUTLINE}
            >
              Not now
            </button>
            <button
              type="button"
              disabled={pending}
              onClick={() => handleDismiss('never')}
              className={`${BUTTON} bg-surface-container text-on-surface-variant px-gutter-sm text-label-sm hover:bg-surface-container-high`}
            >
              Stop suggesting
            </button>
          </>
        )}
      </div>
    </li>
  );
}

/** Up to 3 suggestions, each with its reason. Nothing is added without a tap. */
export default function SuggestionsCard({ items, onHide, onChanged }) {
  return (
    <section
      aria-labelledby="suggested-heading"
      className="rv-rise rv-stagger-3 bg-surface-container-lowest text-on-card border border-outline-variant rounded-xl shadow-card p-gutter-md lg:p-gutter-lg flex flex-col gap-gutter-md"
    >
      <h2
        id="suggested-heading"
        className="inline-flex items-center gap-gutter-xs font-label text-label-lg text-on-surface-variant"
      >
        <span className="material-symbols-outlined text-title-sm" aria-hidden="true">
          auto_awesome
        </span>
        Suggested for you
      </h2>
      <ul className="grid grid-cols-1 lg:grid-flow-col lg:auto-cols-fr divide-y lg:divide-y-0 lg:divide-x divide-outline-variant">
        {items.map((item) => (
          <Suggestion key={item.key} item={item} onHide={onHide} onChanged={onChanged} />
        ))}
      </ul>
    </section>
  );
}
