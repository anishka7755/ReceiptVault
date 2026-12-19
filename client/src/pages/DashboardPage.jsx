import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useOutletContext } from 'react-router-dom';
import { ReviewDot, isPending } from '../components/ReviewDot.jsx';
import SuggestionsCard from '../components/SuggestionsCard.jsx';
import { ApiError, apiFetch } from '../lib/api.js';
import { formatINR, formatShortDate, formatShortMonth, getCategoryIcon } from '../lib/format.js';

const PERIODS = [
  { id: 'this_month', label: 'This month' },
  { id: 'past_week', label: 'Past week' },
  { id: 'past_month', label: 'Past month' },
  { id: 'all', label: 'All time' },
];

function periodEntryLabel(period, monthStr) {
  if (period === 'this_month') return `in ${formatShortMonth(monthStr)}`;
  if (period === 'past_week') return 'in past 7 days';
  if (period === 'past_month') return 'in past 30 days';
  return 'all time';
}

/** What in the total still needs a check, or null. The amount is already part of "Spent". */
function pendingText(pending) {
  const missing = pending?.withoutAmount || 0;
  const parts = [
    Number(pending?.amount) > 0 && `Includes ${formatINR(pending.amount)} to review`,
    missing > 0 && `${missing} more ${missing === 1 ? 'has' : 'have'} no amount yet`,
  ].filter(Boolean);
  return parts.length > 0 ? parts.join('. ') : null;
}

function DashboardSkeleton() {
  return (
    <div
      className="max-w-6xl mx-auto px-gutter-md py-gutter-md lg:px-gutter-xl lg:py-gutter-xl flex flex-col gap-gutter-md lg:gap-gutter-lg"
      role="status"
      aria-busy="true"
      aria-label="Loading dashboard"
    >
      <div className="h-12 w-48 rounded-xl bg-surface-container animate-pulse" />
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-gutter-sm lg:gap-gutter-lg">
        {[1, 2, 3, 4].map((n) => (
          <div
            key={n}
            className="h-32 rounded-xl bg-surface-container-lowest border border-outline-variant animate-pulse"
          />
        ))}
      </div>
      <div className="h-36 rounded-xl bg-surface-container-lowest border border-outline-variant animate-pulse" />
    </div>
  );
}

export default function DashboardPage() {
  const [period, setPeriod] = useState('this_month');
  const [summary, setSummary] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [suggestions, setSuggestions] = useState([]);
  const { refreshStats } = useOutletContext();
  const [quickNote, setQuickNote] = useState('');
  const [quickPending, setQuickPending] = useState(false);
  const [quickError, setQuickError] = useState('');
  const navigate = useNavigate();

  const loadSummary = useCallback(async (selectedPeriod) => {
    setError('');
    try {
      const data = await apiFetch(
        `/analytics/summary?period=${encodeURIComponent(selectedPeriod)}`,
      );
      setSummary(data);
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        setError('Your session expired. Please sign in again.');
      } else {
        setError(err?.message || 'Could not load dashboard summary.');
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadSummary(period);
  }, [period, loadSummary]);

  // Suggestions are extra help, so the page works without them
  useEffect(() => {
    let cancelled = false;
    apiFetch('/suggestions')
      .then((data) => {
        if (!cancelled) setSuggestions(data?.items ?? []);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, []);

  async function handleQuickAdd(e) {
    e.preventDefault();
    const note = quickNote.trim();
    if (!note) {
      setQuickError('Type an expense note first, like "Auto ₹85 to Metro".');
      return;
    }
    setQuickError('');
    setQuickPending(true);
    try {
      const reply = await apiFetch('/intake/text', {
        method: 'POST',
        body: JSON.stringify({ note }),
      });
      navigate('/app/add', {
        state: { quickAddNote: note, quickAddReply: reply },
      });
    } catch (err) {
      setQuickError(err?.message || 'Could not record that expense. Please try again.');
    } finally {
      setQuickPending(false);
    }
  }

  if (loading && !summary) {
    return <DashboardSkeleton />;
  }

  const budgetTotalNum = Number(summary?.budgetTotal || 0);
  const budgetRemainingNum = Number(summary?.budgetRemaining || 0);
  const remainingPct =
    budgetTotalNum > 0 ? Math.max(0, Math.round((budgetRemainingNum / budgetTotalNum) * 100)) : 0;

  const visibleCategories = (summary?.categories || []).filter(
    (cat) => cat.limit !== null || Number(cat.spent) > 0,
  );
  const hasAnyBudget = (summary?.categories || []).some((cat) => cat.limit !== null);

  return (
    <div className="max-w-6xl mx-auto px-gutter-md py-gutter-md lg:px-gutter-xl lg:py-gutter-xl flex flex-col gap-gutter-md lg:gap-gutter-lg">
      <header className="rv-rise rv-stagger-1 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-gutter-md">
        <h1 className="font-display font-semibold tracking-[-0.02em] text-headline-lg-mobile lg:text-[40px] lg:leading-[46px] text-on-surface">
          Dashboard
        </h1>
        <div
          role="group"
          aria-label="Time period filter"
          className="grid grid-cols-4 sm:flex rounded-full bg-surface-container-high p-gutter-xs"
        >
          {PERIODS.map((p) => (
            <button
              key={p.id}
              type="button"
              aria-pressed={period === p.id}
              onClick={() => setPeriod(p.id)}
              className={`inline-flex items-center justify-center rounded-full px-gutter-xs sm:px-gutter-md font-label text-label-sm sm:text-label-lg min-h-[44px] lg:min-h-9 ${
                period === p.id
                  ? 'bg-surface-container-lowest text-on-surface shadow-card'
                  : 'text-on-surface-variant hover:text-on-surface'
              }`}
            >
              {p.label}
            </button>
          ))}
        </div>
      </header>

      {error && (
        <div
          role="alert"
          className="rounded-xl border border-over-budget bg-over-budget-container text-on-over-budget-container p-gutter-md flex flex-wrap items-center justify-between gap-gutter-sm"
        >
          <p className="font-body text-body-md">{error}</p>
          <button
            type="button"
            onClick={() => loadSummary(period)}
            className="inline-flex items-center justify-center rounded-full bg-sidebar text-on-sidebar px-gutter-md py-gutter-xs font-label text-label-lg min-h-[44px]"
          >
            Try again
          </button>
        </div>
      )}

      {summary && (
        <>
          {/* Review Waiting Banner (hidden at zero) */}
          {summary.reviewCount > 0 && (
            <section
              aria-label="Review reminder"
              className="rv-rise rv-stagger-1 bg-review-badge text-on-review-badge rounded-xl pl-gutter-md pr-gutter-sm py-gutter-sm lg:pl-gutter-lg flex items-center justify-between gap-gutter-sm lg:gap-gutter-md"
            >
              <div className="flex items-center gap-gutter-sm lg:gap-gutter-md min-w-0">
                <span
                  className="material-symbols-outlined text-title-md lg:text-title-lg shrink-0"
                  aria-hidden="true"
                >
                  pending_actions
                </span>
                <p className="font-title text-title-sm text-on-review-badge">
                  {summary.reviewCount} {summary.reviewCount === 1 ? 'entry' : 'entries'} waiting
                </p>
              </div>
              <Link
                to="/app/review"
                className="inline-flex items-center justify-center rounded-full bg-sidebar text-on-sidebar px-gutter-md py-gutter-xs font-label text-label-lg shrink-0 transition-opacity duration-state-change hover:opacity-90 min-h-[44px]"
              >
                <span>Review now</span>
              </Link>
            </section>
          )}

          {/* The statement: what was spent, and what is left */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-gutter-md lg:gap-gutter-lg items-stretch">
            <section
              aria-label="Monthly summary"
              className="on-dark rv-rise rv-stagger-2 lg:col-span-7 bg-sidebar text-on-sidebar rounded-xl shadow-raised p-gutter-lg lg:p-gutter-xl flex flex-col gap-gutter-lg"
            >
              <div className="flex flex-col gap-gutter-xs">
                <h2 className="font-label text-label-lg text-on-sidebar-muted">Spent</h2>
                <p
                  className={`font-headline font-semibold tracking-[-0.03em] tabular-nums ${
                    // Very large totals get a smaller size, so they are never cut off
                    formatINR(summary.spent).length > 9
                      ? 'text-[32px] leading-[52px] lg:text-[48px] lg:leading-[68px]'
                      : 'text-[44px] leading-[52px] lg:text-[60px] lg:leading-[68px]'
                  }`}
                >
                  {formatINR(summary.spent)}
                </p>
                <p className="font-body text-body-lg text-on-sidebar-muted">
                  {(summary.entryCount ?? 0).toLocaleString('en-IN')}{' '}
                  {summary.entryCount === 1 ? 'entry' : 'entries'}{' '}
                  {periodEntryLabel(period, summary.month)}
                </p>
                {pendingText(summary.pending) && (
                  <Link
                    to="/app/review"
                    className="self-start inline-flex items-center gap-gutter-sm font-label text-label-lg text-review-badge underline underline-offset-4 decoration-review-badge/40 hover:decoration-review-badge min-h-[44px]"
                  >
                    <ReviewDot onDark label="To review" />
                    {pendingText(summary.pending)}
                  </Link>
                )}
              </div>
              <div className="rv-perforation mt-auto" />
              <div className="grid grid-cols-2 gap-gutter-lg">
                <div className="flex flex-col gap-gutter-sm min-w-0">
                  <span className="font-label text-label-lg text-on-sidebar-muted">
                    {budgetRemainingNum < 0 ? 'Over budget' : 'Left to spend'}
                  </span>
                  {budgetTotalNum > 0 ? (
                    <>
                      <span
                        className={`font-headline text-[20px] sm:text-[24px] leading-8 font-semibold tabular-nums [overflow-wrap:anywhere] ${
                          budgetRemainingNum < 0 ? 'text-[#FFB48F]' : ''
                        }`}
                      >
                        {formatINR(String(summary.budgetRemaining).replace('-', ''))}
                      </span>
                      <div className="h-[6px] rounded-full bg-white/15 overflow-hidden">
                        <div
                          className="rv-bar h-full rounded-full bg-lime-accent"
                          style={{ width: `${remainingPct}%` }}
                        />
                      </div>
                      <span className="font-body text-body-md text-on-sidebar-muted">
                        of {formatINR(summary.budgetTotal)} this month
                      </span>
                    </>
                  ) : (
                    <Link
                      to="/app/settings"
                      className="self-start inline-flex items-center font-label text-label-lg text-on-sidebar underline underline-offset-4 min-h-[44px]"
                    >
                      Set a monthly limit
                    </Link>
                  )}
                </div>
                <div className="flex flex-col gap-gutter-sm min-w-0">
                  <span className="font-label text-label-lg text-on-sidebar-muted">
                    With receipt
                  </span>
                  <span className="font-headline text-[24px] leading-8 font-semibold tabular-nums">
                    {summary.proofPercent}%
                  </span>
                  <div className="h-[6px] rounded-full bg-white/15 overflow-hidden">
                    <div
                      className="rv-bar h-full rounded-full bg-on-sidebar-muted"
                      style={{ width: `${summary.proofPercent}%` }}
                    />
                  </div>
                  <span className="font-body text-body-md text-on-sidebar-muted">
                    of these entries
                  </span>
                </div>
              </div>
            </section>

            <div className="rv-rise rv-stagger-3 lg:col-span-5 flex flex-col">
              <section
                aria-labelledby="quick-add-label"
                className="bg-surface-container-lowest text-on-card border border-outline-variant rounded-xl shadow-card p-gutter-lg flex flex-col gap-gutter-md flex-1"
              >
                <div className="flex flex-col gap-gutter-xs">
                  <label
                    id="quick-add-label"
                    htmlFor="quick-add-input"
                    className="font-headline text-title-lg text-on-card"
                  >
                    Quick add
                  </label>
                  <p className="font-body text-body-md text-on-surface-variant">
                    Type it in plain words. You can list several at once.
                  </p>
                </div>
                <form
                  onSubmit={handleQuickAdd}
                  className="flex-1 flex flex-col rounded-xl border border-outline bg-surface transition-colors duration-state-change focus-within:border-primary"
                >
                  <textarea
                    id="quick-add-input"
                    value={quickNote}
                    onChange={(e) => setQuickNote(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
                        handleQuickAdd(e);
                      }
                    }}
                    disabled={quickPending}
                    maxLength={1000}
                    enterKeyHint="send"
                    placeholder="Chai 20, samosa 30 and auto 80 today"
                    className="flex-1 block w-full min-h-[72px] resize-none border-0 bg-transparent px-gutter-md pt-gutter-md pb-0 font-body text-body-lg text-on-surface placeholder:text-on-surface-variant focus:ring-0"
                  />
                  <div className="flex items-center justify-between gap-gutter-sm p-gutter-sm">
                    <Link
                      to="/app/add"
                      className="inline-flex items-center gap-gutter-sm rounded-full px-gutter-sm font-label text-label-lg text-on-card hover:bg-surface-container-high min-h-[44px]"
                    >
                      <span className="material-symbols-outlined text-[20px]" aria-hidden="true">
                        photo_camera
                      </span>
                      Receipt or voice
                    </Link>
                    <button
                      type="submit"
                      disabled={quickPending}
                      className="inline-flex items-center justify-center rounded-full bg-lime-accent text-on-lime-accent px-gutter-lg font-label text-label-lg shrink-0 hover:bg-lime-hover disabled:opacity-60 min-h-[44px]"
                    >
                      {quickPending ? 'Recording…' : 'Record'}
                    </button>
                  </div>
                </form>
                {quickError && (
                  <p role="alert" className="font-body text-body-md text-over-budget-text">
                    {quickError}
                  </p>
                )}
              </section>
            </div>
          </div>

          {suggestions.length > 0 && (
            <SuggestionsCard
              items={suggestions}
              onHide={(key) => setSuggestions((prev) => prev.filter((s) => s.key !== key))}
              onChanged={() => {
                loadSummary(period);
                refreshStats();
              }}
            />
          )}

          {/* Category Budget Bars & Recent Entries */}
          <div className="rv-rise rv-stagger-4 grid grid-cols-1 lg:grid-cols-12 gap-gutter-md lg:gap-gutter-lg items-start">
            {/* Category Budget Bars */}
            <section
              aria-labelledby="budgets-heading"
              className="lg:col-span-7 bg-surface-container-lowest text-on-card border border-outline-variant rounded-xl shadow-card p-gutter-md lg:p-gutter-lg flex flex-col gap-gutter-md lg:gap-gutter-lg"
            >
              <header className="flex flex-wrap items-center justify-between gap-gutter-sm">
                <div className="flex flex-col gap-gutter-xs">
                  <h2 id="budgets-heading" className="font-headline text-title-lg text-on-card">
                    Category budgets
                  </h2>
                  <p className="font-body text-body-md text-on-surface-variant">
                    Monthly limits across your spending categories
                  </p>
                </div>
                <Link
                  to="/app/analytics"
                  className="inline-flex items-center justify-center rounded-full bg-surface-container-lowest text-on-card border border-outline px-gutter-md py-gutter-xs font-label text-label-lg hover:bg-surface-container min-h-[44px]"
                >
                  <span>See trends</span>
                </Link>
              </header>

              {visibleCategories.length === 0 ? (
                <div className="rounded-xl bg-surface-container p-gutter-md flex flex-col gap-gutter-xs">
                  <p className="font-body text-body-md text-on-surface-variant">
                    {hasAnyBudget
                      ? 'No spending recorded in your categories this month yet.'
                      : 'No monthly budgets or spending recorded yet.'}
                  </p>
                  <Link
                    to="/app/analytics"
                    className="inline-flex items-center font-label text-label-lg text-primary underline underline-offset-4 min-h-[44px]"
                  >
                    Open Analytics
                  </Link>
                </div>
              ) : (
                <div className="grid grid-cols-1 gap-gutter-md">
                  {visibleCategories.map((cat) => {
                    const spentNum = Number(cat.spent || 0);
                    const limitNum = cat.limit !== null ? Number(cat.limit) : null;
                    const isOver = limitNum !== null && spentNum > limitNum;
                    const pct =
                      limitNum && limitNum > 0
                        ? Math.min(100, Math.round((spentNum / limitNum) * 100))
                        : spentNum > 0
                          ? 100
                          : 0;

                    return (
                      <div key={cat.id || 'uncategorized'} className="flex flex-col gap-gutter-xs">
                        <div className="flex flex-wrap items-center justify-between gap-gutter-xs">
                          <div className="flex items-center gap-gutter-sm min-w-0">
                            <span className="inline-flex items-center gap-gutter-xs font-label text-label-lg text-on-card truncate">
                              <span
                                className={`material-symbols-outlined text-title-sm shrink-0 ${
                                  isOver ? 'text-over-budget-text' : 'text-primary'
                                }`}
                                aria-hidden="true"
                              >
                                {getCategoryIcon(cat.name)}
                              </span>
                              <span className="truncate">{cat.name}</span>
                            </span>
                            {isOver && (
                              <span className="inline-flex items-center rounded-full bg-over-budget-container text-on-over-budget-container px-gutter-sm py-gutter-xs font-label text-label-sm">
                                Over
                              </span>
                            )}
                          </div>
                          <span
                            className={`inline-flex items-center gap-gutter-xs tabular-nums ${
                              isOver
                                ? 'font-label text-label-lg text-over-budget-text'
                                : 'font-body text-body-md text-on-surface-variant'
                            }`}
                          >
                            <ReviewDot when={isPending(cat)} />
                            {limitNum !== null
                              ? `${formatINR(cat.spent)} / ${formatINR(cat.limit)}`
                              : `${formatINR(cat.spent)} (no limit)`}
                          </span>
                        </div>
                        <div
                          className="w-full h-3 rounded-full bg-surface-container-high overflow-hidden"
                          role="progressbar"
                          aria-valuenow={pct}
                          aria-valuemin={0}
                          aria-valuemax={100}
                          aria-label={`${cat.name} budget`}
                        >
                          <div
                            className={`rv-bar h-full rounded-full ${
                              isOver
                                ? 'bg-over-budget'
                                : limitNum === null
                                  ? 'bg-outline'
                                  : 'bg-primary'
                            }`}
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </section>

            {/* Recent Entries Strip */}
            <section
              aria-labelledby="recent-home-heading"
              className="lg:col-span-5 bg-surface-container-lowest text-on-card border border-outline-variant rounded-xl shadow-card p-gutter-md lg:p-gutter-lg flex flex-col gap-gutter-md"
            >
              <header className="flex items-center justify-between gap-gutter-sm">
                <h2 id="recent-home-heading" className="font-headline text-title-lg text-on-card">
                  Recent entries
                </h2>
                <Link
                  to="/app/expenses"
                  className="inline-flex items-center font-label text-label-lg text-primary underline underline-offset-4 min-h-[44px]"
                >
                  View all
                </Link>
              </header>

              {(summary.recentEntries || []).length === 0 ? (
                <div className="rounded-xl bg-surface-container p-gutter-md flex flex-col gap-gutter-xs">
                  <p className="font-body text-body-md text-on-surface-variant">
                    No logged expenses yet. Use Quick add or Add expense to log your first one.
                  </p>
                </div>
              ) : (
                <ul className="flex flex-col divide-y divide-outline-variant">
                  {summary.recentEntries.map((entry) => (
                    <li
                      key={entry.id}
                      className="py-[12px] first:pt-0 last:pb-0 flex items-center justify-between gap-[12px]"
                    >
                      <span className="inline-flex items-center justify-center w-10 h-10 rounded-full bg-surface-container text-primary shrink-0">
                        <span className="material-symbols-outlined text-[20px]" aria-hidden="true">
                          {getCategoryIcon(entry.category)}
                        </span>
                      </span>
                      <div className="flex flex-col min-w-0 flex-1">
                        <span className="font-title text-title-sm text-on-card truncate">
                          {entry.merchant || entry.category}
                        </span>
                        <span className="font-body text-body-md text-on-surface-variant truncate">
                          {entry.category} &middot; {formatShortDate(entry.expenseDate)}
                        </span>
                      </div>
                      <div className="flex flex-col items-end shrink-0">
                        <span className="inline-flex items-center gap-gutter-xs font-title text-title-sm text-on-card tabular-nums">
                          <ReviewDot when={Boolean(entry.needsReview)} label="Needs review" />
                          {formatINR(entry.amount)}
                        </span>
                        {entry.hasProof ? (
                          <span className="font-label text-label-sm text-primary">
                            Receipt saved
                          </span>
                        ) : (
                          <span className="inline-flex rounded-full bg-surface-container text-on-surface-variant px-gutter-sm font-label text-label-sm">
                            No receipt
                          </span>
                        )}
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </div>
        </>
      )}
    </div>
  );
}
