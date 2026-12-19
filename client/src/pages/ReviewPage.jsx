import { useCallback, useEffect, useState } from 'react';
import { Link, useOutletContext } from 'react-router-dom';
import DuplicateChoice from '../components/DuplicateChoice.jsx';
import EditExpenseModal from '../components/EditExpenseModal.jsx';
import ExpenseModal from '../components/ExpenseModal.jsx';
import { apiFetch, mapClientError } from '../lib/api.js';
import { useAuth } from '../lib/authContext.jsx';
import { todayIn } from '../lib/expenseSearch.js';
import { formatINR, formatShortDate } from '../lib/format.js';
import { describeReview, reasonLabel } from '../lib/reviewReasons.js';

const BUTTON =
  'inline-flex items-center justify-center rounded-full px-gutter-md py-gutter-xs lg:px-gutter-lg lg:py-gutter-sm font-label text-label-lg disabled:opacity-60 min-h-[44px] lg:min-h-0';
const PRIMARY = `${BUTTON} bg-lime-accent text-on-lime-accent hover:bg-lime-hover`;
const SECONDARY = `${BUTTON} bg-surface-container-lowest text-on-card border border-outline hover:bg-surface-container`;
const AMOUNT_REASONS = ['MISSING_AMOUNT', 'UNGROUNDED_AMOUNT'];

const RESOLVED = {
  discard: 'Removed.',
  keep_both: 'Kept both.',
  keep_new: 'Kept the new one. The earlier entry is gone.',
};

/** The one obvious next step for an entry. */
function mainAction(item) {
  if (item.suggestedAmount && AMOUNT_REASONS.includes(item.reviewReason)) {
    return { kind: 'confirm', label: `Confirm ${formatINR(item.suggestedAmount.value)}` };
  }
  if (AMOUNT_REASONS.includes(item.reviewReason)) return { kind: 'amount', label: 'Enter amount' };
  if (item.reviewReason === 'MISSING_DATE') return { kind: 'date', label: 'Choose date' };
  return { kind: 'edit', label: 'Edit' };
}

function InlineAnswer({ kind, today, busy, onSave, onCancel }) {
  const [value, setValue] = useState(kind === 'date' ? today : '');
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        if (value) onSave(kind, value);
      }}
      className="flex flex-wrap items-center gap-gutter-sm"
    >
      <input
        autoFocus
        type={kind === 'date' ? 'date' : 'number'}
        max={kind === 'date' ? today : undefined}
        min={kind === 'date' ? undefined : '0.01'}
        step={kind === 'date' ? undefined : '0.01'}
        inputMode={kind === 'date' ? undefined : 'decimal'}
        aria-label={kind === 'date' ? 'Date' : 'Amount in rupees'}
        placeholder={kind === 'date' ? undefined : 'Amount in ₹'}
        value={value}
        onChange={(e) => setValue(e.target.value)}
        className="w-44 rounded-full border border-outline bg-surface px-gutter-md py-gutter-xs lg:py-gutter-sm font-body text-body-lg text-on-surface focus:border-primary focus:ring-primary min-h-[44px] lg:min-h-0"
      />
      <button type="submit" disabled={busy || !value} className={PRIMARY}>
        Save
      </button>
      <button type="button" disabled={busy} onClick={onCancel} className={SECONDARY}>
        Cancel
      </button>
    </form>
  );
}

function ReviewCard({ item, today, timezone, busy, onAnswer, onResolve, onEdit, onViewProof }) {
  const [mode, setMode] = useState(null); // null | 'amount' | 'date' | 'discard'
  const action = mainAction(item);
  const amount = item.amount ?? item.suggestedAmount?.value;
  const heading = [
    item.merchant || 'Expense',
    item.category?.name,
    item.expenseDate && formatShortDate(item.expenseDate),
  ].filter(Boolean);

  function handleMain() {
    if (action.kind === 'confirm') {
      const isUsual = item.suggestedAmount.from === 'usual';
      onAnswer(item, isUsual ? 'amount' : 'confirm_amount', item.suggestedAmount.value);
    } else if (action.kind === 'amount' || action.kind === 'date') {
      setMode(action.kind);
    } else {
      onEdit(item);
    }
  }

  const isDuplicate = item.status === 'DUPLICATE_FLAGGED';

  function handleDuplicate(choice) {
    // Keeping both needs an amount and a date, so a form asks for what is missing
    if (choice === 'keep_both' && !(item.amount && item.expenseDate)) onEdit(item);
    else onResolve(item, choice);
  }

  return (
    <article className="rv-review-card bg-surface-container-lowest text-on-card border border-outline-variant rounded-xl shadow-card p-gutter-md lg:p-gutter-lg flex flex-col gap-gutter-sm lg:gap-gutter-md">
      <div className="flex flex-wrap items-center justify-between gap-gutter-sm">
        <span className="inline-flex items-center rounded-full bg-review-badge text-on-review-badge px-gutter-md py-gutter-xs font-label text-label-sm">
          {reasonLabel(item.reviewReason)}
        </span>
        {amount && (
          <span className="font-title text-title-lg text-on-card tabular-nums">
            {formatINR(amount)}
          </span>
        )}
      </div>
      <div className="flex flex-col gap-gutter-xs [overflow-wrap:anywhere]">
        <h2 className="font-title text-title-md text-on-card">{heading.join(' · ')}</h2>
        <p className="font-body text-body-lg text-on-surface-variant">{describeReview(item)}</p>
      </div>
      {isDuplicate && (
        <DuplicateChoice
          expense={item}
          earlier={item.earlier}
          timezone={timezone}
          busy={busy}
          onViewEarlier={() => onViewProof(item.earlier)}
          onChoose={handleDuplicate}
        />
      )}
      <footer className={`${isDuplicate ? 'hidden' : 'flex'} flex-wrap items-center gap-gutter-sm`}>
        {(mode === 'amount' || mode === 'date') && (
          <InlineAnswer
            kind={mode}
            today={today}
            busy={busy}
            onSave={(kind, value) => onAnswer(item, kind, value)}
            onCancel={() => setMode(null)}
          />
        )}
        {mode === 'discard' && (
          <>
            <span className="font-body text-body-md text-on-card">
              Discard this entry for good?
            </span>
            <button
              type="button"
              disabled={busy}
              onClick={() => onResolve(item, 'discard')}
              className={`${BUTTON} bg-over-budget text-on-over-budget hover:opacity-90`}
            >
              Yes, discard
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => setMode(null)}
              className={SECONDARY}
            >
              Keep it
            </button>
          </>
        )}
        {mode === null && (
          <>
            <button type="button" disabled={busy} onClick={handleMain} className={PRIMARY}>
              {action.label}
            </button>
            {action.kind === 'confirm' && (
              <button
                type="button"
                disabled={busy}
                onClick={() => onEdit(item)}
                className={SECONDARY}
              >
                Edit
              </button>
            )}
            <button
              type="button"
              disabled={busy}
              onClick={() => setMode('discard')}
              className={SECONDARY}
            >
              Discard
            </button>
            {item.hasProof && (
              <button
                type="button"
                onClick={() => onViewProof(item)}
                className="font-label text-label-lg text-primary underline underline-offset-4 px-gutter-sm min-h-[44px] lg:min-h-0"
              >
                View proof
              </button>
            )}
          </>
        )}
      </footer>
    </article>
  );
}

function AllClear() {
  return (
    <section
      id="all-clear-state"
      className="rv-rise rv-stagger-3 bg-surface-container-lowest text-on-card border border-outline-variant rounded-xl shadow-card p-gutter-lg lg:p-gutter-xl flex flex-col items-center text-center gap-gutter-md"
    >
      <div className="w-12 h-12 rounded-full bg-success-container text-on-success-container flex items-center justify-center">
        <span className="material-symbols-outlined text-title-lg" aria-hidden="true">
          check_circle
        </span>
      </div>
      <div className="flex flex-col gap-gutter-xs max-w-md">
        <h2 className="font-headline text-title-lg text-on-card">All clear</h2>
        <p className="font-body text-body-lg text-on-surface-variant">
          Nothing is waiting for your review.
        </p>
      </div>
      <Link
        to="/app/expenses"
        className="inline-flex items-center justify-center rounded-full bg-primary text-on-primary px-gutter-lg py-gutter-sm font-label text-label-lg hover:opacity-90 min-h-[44px] lg:min-h-0"
      >
        View all expenses
      </Link>
    </section>
  );
}

export default function ReviewPage() {
  const { user } = useAuth();
  const { refreshStats } = useOutletContext();
  const today = todayIn(user?.timezone);
  const [items, setItems] = useState(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busyId, setBusyId] = useState(null);
  const [categories, setCategories] = useState([]);
  const [editing, setEditing] = useState(null);
  const [viewing, setViewing] = useState(null);

  const load = useCallback(async () => {
    try {
      const data = await apiFetch('/expenses/review');
      setItems(data.items);
      setError('');
    } catch (err) {
      setError(mapClientError(err));
    }
  }, []);

  useEffect(() => {
    load();
    apiFetch('/categories')
      .then((data) => setCategories(data.categories ?? []))
      .catch(() => {});
  }, [load]);

  const closeEditing = useCallback(() => setEditing(null), []);
  const closeViewing = useCallback(() => setViewing(null), []);

  async function reload(message) {
    await load();
    setNotice(message);
    refreshStats();
  }

  async function run(item, path, body, describe) {
    setBusyId(item.id);
    setError('');
    setNotice('');
    try {
      const result = await apiFetch(`/expenses/${item.id}/${path}`, {
        method: 'POST',
        body: JSON.stringify(body),
      });
      await reload(describe(result));
    } catch (err) {
      setError(mapClientError(err));
    } finally {
      setBusyId(null);
    }
  }

  const handleAnswer = (item, field, value) =>
    // A follow-up question shows as the next step on the same card.
    run(item, 'answer', { field, value }, (reply) =>
      reply.kind === 'question' ? '' : reply.message,
    );

  const handleResolve = (item, action) => run(item, 'resolve', { action }, () => RESOLVED[action]);

  return (
    <div className="max-w-5xl mx-auto px-gutter-md py-gutter-md lg:px-gutter-xl lg:py-gutter-xl flex flex-col gap-gutter-md lg:gap-gutter-xl">
      <header className="rv-rise rv-stagger-1 flex flex-col sm:flex-row sm:items-start sm:justify-between gap-gutter-sm lg:gap-gutter-md">
        <div className="flex flex-col gap-gutter-xs max-w-prose">
          <h1 className="font-display font-semibold tracking-[-0.02em] text-headline-lg-mobile lg:text-[40px] lg:leading-[46px] text-on-surface">
            Review
          </h1>
          <p className="font-body text-body-lg text-on-surface-variant">
            Resolve expenses that are missing a date or amount, or look like duplicates.
          </p>
        </div>
        <div className="hidden lg:block shrink-0">
          <Link
            to="/app/add"
            className="inline-flex items-center justify-center gap-gutter-sm rounded-full bg-lime-accent text-on-lime-accent px-gutter-lg py-gutter-sm font-label text-label-lg hover:bg-lime-hover"
          >
            <span className="material-symbols-outlined text-title-md" aria-hidden="true">
              add
            </span>
            <span>Add expense</span>
          </Link>
        </div>
      </header>

      <p role="status" className={notice ? 'font-title text-title-sm text-primary' : 'sr-only'}>
        {notice}
      </p>

      {error && (
        <div
          role="alert"
          className="rounded-xl border border-over-budget bg-over-budget-container text-on-over-budget-container p-gutter-md flex flex-wrap items-center justify-between gap-gutter-sm"
        >
          <p className="font-body text-body-md">{error}</p>
          <button
            type="button"
            onClick={load}
            className="inline-flex items-center justify-center rounded-full bg-sidebar text-on-sidebar px-gutter-md py-gutter-xs font-label text-label-lg min-h-[44px]"
          >
            Try again
          </button>
        </div>
      )}

      {!items && !error && (
        <div
          role="status"
          aria-busy="true"
          aria-label="Loading review"
          className="flex flex-col gap-gutter-md"
        >
          {[1, 2].map((n) => (
            <div
              key={n}
              className="h-44 rounded-xl bg-surface-container-lowest border border-outline-variant animate-pulse"
            />
          ))}
        </div>
      )}

      {items?.length > 0 && (
        <section
          id="review-list"
          aria-label="Items to review"
          className="rv-rise rv-stagger-2 flex flex-col gap-gutter-sm lg:gap-gutter-md"
        >
          {items.map((item) => (
            <ReviewCard
              // A changed reason is a new question, so the card starts fresh
              key={`${item.id}-${item.reviewReasons.join()}`}
              item={item}
              today={today}
              timezone={user?.timezone}
              busy={busyId === item.id}
              onAnswer={handleAnswer}
              onResolve={handleResolve}
              onEdit={setEditing}
              onViewProof={setViewing}
            />
          ))}
        </section>
      )}
      {items?.length === 0 && <AllClear />}

      {viewing && (
        <ExpenseModal expense={viewing} timezone={user?.timezone} onClose={closeViewing} />
      )}
      {editing && (
        <EditExpenseModal
          expense={editing}
          categories={categories}
          today={today}
          onClose={closeEditing}
          onSaved={() => {
            closeEditing();
            reload('Saved and logged.');
          }}
          onDuplicate={({ message }) => {
            closeEditing();
            reload(message);
          }}
        />
      )}
    </div>
  );
}
