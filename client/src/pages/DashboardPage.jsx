import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useOutletContext } from 'react-router-dom';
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

/** "+ ₹1,250 and 2 without an amount waiting in Review", or null when nothing is waiting. */
function waitingText(waiting) {
  const hasAmount = Number(waiting?.amount) > 0;
  const missing = waiting?.withoutAmount || 0;
  if (!hasAmount && !missing) return null;
  const parts = [
    hasAmount && `+ ${formatINR(waiting.amount)}`,
    missing > 0 && `${missing} without an amount`,
  ].filter(Boolean);
  return `${parts.join(' and ')} waiting in Review`;
}

function DashboardSkeleton() {
  return (
    <div className="max-w-6xl mx-auto px-gutter-md py-gutter-md lg:px-gutter-xl lg:py-gutter-xl flex flex-col gap-gutter-md lg:gap-gutter-lg" aria-busy="true" aria-label="Loading dashboard">
      <div className="h-12 w-48 rounded-xl bg-surface-container animate-pulse" />
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-gutter-sm lg:gap-gutter-lg">
        {[1, 2, 3, 4].map((n) => (
          <div key={n} className="h-32 rounded-xl bg-surface-container-lowest border border-outline-variant animate-pulse" />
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
      const data = await apiFetch(`/analytics/summary?period=${encodeURIComponent(selectedPeriod)}`);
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
      {/* Page Title & Top-Right Action */}
      <header className="rv-rise rv-stagger-1 flex flex-col gap-gutter-sm lg:gap-gutter-md">
        <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-gutter-sm lg:gap-gutter-md">
          <div className="flex flex-col gap-gutter-xs max-w-prose">
            <h1 className="font-headline text-headline-lg-mobile lg:text-headline-lg text-on-surface">
              Dashboard
            </h1>
            <p className="font-body text-body-md lg:text-body-lg text-on-surface-variant text-pretty">
              See your spending in rupees, log a quick expense, and check your category limits.
            </p>
          </div>
          <div className="hidden lg:block shrink-0">
            <Link
              to="/app/add"
              data-component-id="button-with-icon"
              data-component-type="button"
              data-component-variant="with-icon"
              className="inline-flex items-center justify-center gap-gutter-sm rounded-full bg-lime-accent text-on-lime-accent px-gutter-lg py-gutter-sm font-label text-label-lg transition-colors duration-state-change ease-state-change hover:opacity-90 min-h-[44px]"
            >
              <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                add
              </span>
              <span>Add expense</span>
            </Link>
          </div>
        </div>

        {/* Time Range Filters */}
        <div
          className="flex items-center gap-gutter-xs lg:gap-gutter-sm overflow-x-auto pb-gutter-xs"
          role="group"
          aria-label="Time period filter"
        >
          <span className="hidden sm:inline font-label text-label-lg text-on-surface-variant mr-gutter-xs shrink-0">
            Showing:
          </span>
          {PERIODS.map((p) => {
            const active = period === p.id;
            return (
              <button
                key={p.id}
                type="button"
                aria-pressed={active}
                onClick={() => setPeriod(p.id)}
                className={
                  active
                    ? 'rv-period-btn inline-flex items-center justify-center rounded-full bg-sidebar text-on-sidebar px-gutter-md py-gutter-xs font-label text-label-sm lg:text-label-lg shrink-0 min-h-[44px]'
                    : 'rv-period-btn inline-flex items-center justify-center rounded-full bg-surface-container-lowest text-on-card border border-outline px-gutter-md py-gutter-xs font-label text-label-sm lg:text-label-lg hover:bg-surface-container shrink-0 min-h-[44px]'
                }
              >
                {p.label}
              </button>
            );
          })}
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
              className="rv-rise rv-stagger-1 bg-review-badge text-on-review-badge rounded-xl px-gutter-md py-gutter-sm lg:px-gutter-lg lg:py-gutter-md flex items-center justify-between gap-gutter-sm lg:gap-gutter-md"
            >
              <div className="flex items-center gap-gutter-sm lg:gap-gutter-md min-w-0">
                <span className="material-symbols-outlined text-title-md lg:text-title-lg shrink-0" aria-hidden="true">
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

          {/* 4 Summary Metric Cards (2x2 on mobile, 4-col on desktop) */}
          <section
            aria-label="Monthly summary"
            className="rv-rise rv-stagger-2 grid grid-cols-2 lg:grid-cols-4 gap-gutter-sm lg:gap-gutter-lg items-stretch"
          >
            <article
              data-component-id="card-elevated"
              data-component-type="card"
              data-component-variant="elevated"
              className="bg-surface-container-lowest text-on-card border border-outline-variant rounded-xl p-gutter-md lg:p-gutter-lg flex flex-col justify-between gap-gutter-sm lg:gap-gutter-md h-full min-w-0"
            >
              <div className="flex items-center justify-between gap-gutter-xs">
                <span className="font-label text-label-lg text-on-surface-variant">Spent</span>
                <span className="w-8 h-8 lg:w-9 lg:h-9 rounded-full bg-surface-container flex items-center justify-center text-primary shrink-0">
                  <span className="material-symbols-outlined text-title-sm" aria-hidden="true">
                    payments
                  </span>
                </span>
              </div>
              <p className="font-display text-headline-lg-mobile lg:text-display-lg text-on-card tabular-nums truncate" title={formatINR(summary.spent)}>
                {formatINR(summary.spent)}
              </p>
              <div className="flex flex-col">
                <span className="font-body text-body-md text-on-surface-variant">
                  {summary.entryCount} {summary.entryCount === 1 ? 'entry' : 'entries'}{' '}
                  {periodEntryLabel(period, summary.month)}
                </span>
                {waitingText(summary.waiting) && (
                  <Link
                    to="/app/review"
                    className="inline-flex items-center font-label text-label-sm text-primary underline underline-offset-4 min-h-[44px] lg:min-h-0 lg:mt-gutter-xs"
                  >
                    {waitingText(summary.waiting)}
                  </Link>
                )}
              </div>
            </article>

            <article
              data-component-id="card-elevated"
              data-component-type="card"
              data-component-variant="elevated"
              className="bg-surface-container-lowest text-on-card border border-outline-variant rounded-xl p-gutter-md lg:p-gutter-lg flex flex-col justify-between gap-gutter-sm lg:gap-gutter-md h-full min-w-0"
            >
              <div className="flex items-center justify-between gap-gutter-xs">
                <span className="font-label text-label-lg text-on-surface-variant">Remaining</span>
                <span className="w-8 h-8 lg:w-9 lg:h-9 rounded-full bg-success-container flex items-center justify-center text-on-success-container shrink-0">
                  <span className="material-symbols-outlined text-title-sm" aria-hidden="true">
                    savings
                  </span>
                </span>
              </div>
              <p
                className={`font-display text-headline-lg-mobile lg:text-display-lg tabular-nums truncate ${
                  budgetRemainingNum < 0 ? 'text-over-budget-text' : 'text-on-card'
                }`}
                title={formatINR(summary.budgetRemaining)}
              >
                {formatINR(summary.budgetRemaining)}
              </p>
              <span className="font-body text-body-md text-on-surface-variant tabular-nums">
                {budgetTotalNum > 0
                  ? `of ${formatINR(summary.budgetTotal)} (${remainingPct}%)`
                  : 'No monthly budgets set'}
              </span>
            </article>

            <article
              data-component-id="card-elevated"
              data-component-type="card"
              data-component-variant="elevated"
              className="bg-surface-container-lowest text-on-card border border-outline-variant rounded-xl p-gutter-md lg:p-gutter-lg flex flex-col justify-between gap-gutter-sm lg:gap-gutter-md h-full min-w-0"
            >
              <div className="flex items-center justify-between gap-gutter-xs">
                <span className="font-label text-label-lg text-on-surface-variant">With receipt</span>
                <span className="w-8 h-8 lg:w-9 lg:h-9 rounded-full bg-success-container flex items-center justify-center text-on-success-container shrink-0">
                  <span className="material-symbols-outlined text-title-sm" aria-hidden="true">
                    receipt_long
                  </span>
                </span>
              </div>
              <p className="font-display text-headline-lg-mobile lg:text-display-lg text-on-card tabular-nums">
                {summary.proofPercent}%
              </p>
              <div className="w-full h-2 rounded-full bg-surface-container-high overflow-hidden">
                <div
                  className="rv-bar h-full rounded-full bg-primary"
                  style={{ width: `${Math.min(100, Math.max(0, summary.proofPercent))}%` }}
                />
              </div>
            </article>

            <article
              data-component-id="card-elevated"
              data-component-type="card"
              data-component-variant="elevated"
              className="bg-surface-container-lowest text-on-card border border-outline-variant rounded-xl p-gutter-md lg:p-gutter-lg flex flex-col justify-between gap-gutter-sm lg:gap-gutter-md h-full min-w-0"
            >
              <div className="flex items-center justify-between gap-gutter-xs">
                <span className="font-label text-label-lg text-on-surface-variant">Needs review</span>
                {summary.reviewCount > 0 && (
                  <span className="inline-flex items-center justify-center rounded-full bg-review-badge text-on-review-badge px-gutter-sm py-gutter-xs font-label text-label-sm shrink-0">
                    Action
                  </span>
                )}
              </div>
              <p className="font-display text-headline-lg-mobile lg:text-display-lg text-on-card tabular-nums">
                {summary.reviewCount}
              </p>
              <Link
                to="/app/review"
                className="inline-flex items-center font-label text-label-lg text-primary underline underline-offset-4 min-h-[44px]"
              >
                Open Review
              </Link>
            </article>
          </section>

          {/* Quick-Add Box & Suggested for You */}
          <div className="rv-rise rv-stagger-3 grid grid-cols-1 lg:grid-cols-12 gap-gutter-md lg:gap-gutter-lg items-stretch">
            <section
              aria-labelledby="quick-add-label"
              className={`${suggestions.length > 0 ? 'lg:col-span-7' : 'lg:col-span-12'} bg-sidebar text-on-sidebar rounded-xl p-gutter-md lg:p-gutter-lg flex flex-col justify-between gap-gutter-md h-full`}
            >
              <div className="flex items-start justify-between gap-gutter-md">
                <div className="flex flex-col gap-gutter-xs">
                  <label id="quick-add-label" htmlFor="quick-add-input" className="font-headline text-title-lg text-on-sidebar">
                    Quick add
                  </label>
                  <p className="font-body text-body-md text-on-sidebar-muted">
                    Type what you spent in plain words, like &ldquo;Auto ₹85 to Metro&rdquo;.
                  </p>
                </div>
                <span className="material-symbols-outlined text-title-lg text-lime-accent shrink-0" aria-hidden="true">
                  bolt
                </span>
              </div>
              <form
                onSubmit={handleQuickAdd}
                className="flex flex-col sm:flex-row items-stretch sm:items-center gap-gutter-sm"
              >
                <input
                  id="quick-add-input"
                  type="text"
                  value={quickNote}
                  onChange={(e) => setQuickNote(e.target.value)}
                  disabled={quickPending}
                  placeholder="e.g. Paid ₹180 at Medical Store"
                  className="flex-1 rounded-full border border-secondary-dark bg-secondary-dark px-gutter-md py-gutter-sm font-body text-[16px] lg:text-body-lg text-on-sidebar placeholder:text-on-sidebar-muted focus:border-lime-accent focus:ring-lime-accent min-h-[44px]"
                />
                <button
                  type="submit"
                  disabled={quickPending}
                  className="inline-flex items-center justify-center rounded-full bg-lime-accent text-on-lime-accent px-gutter-lg py-gutter-sm font-label text-label-lg shrink-0 transition-opacity duration-state-change hover:opacity-90 disabled:opacity-60 min-h-[44px]"
                >
                  <span>{quickPending ? 'Recording…' : 'Record'}</span>
                </button>
              </form>
              {quickError && (
                <p role="alert" className="font-body text-body-md text-review-badge">
                  {quickError}
                </p>
              )}
            </section>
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
          </div>

          {/* Category Budget Bars & Recent Entries */}
          <div className="rv-rise rv-stagger-4 grid grid-cols-1 lg:grid-cols-12 gap-gutter-md lg:gap-gutter-lg items-start">
            {/* Category Budget Bars */}
            <section
              aria-labelledby="budgets-heading"
              className="lg:col-span-7 bg-surface-container-lowest text-on-card border border-outline-variant rounded-xl p-gutter-md lg:p-gutter-lg flex flex-col gap-gutter-md lg:gap-gutter-lg"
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
                  to="/app/budgets"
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
                    to="/app/budgets"
                    className="inline-flex items-center font-label text-label-lg text-primary underline underline-offset-4 min-h-[44px]"
                  >
                    Open Budgets and trends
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
                            className={`tabular-nums ${
                              isOver
                                ? 'font-label text-label-lg text-over-budget-text'
                                : 'font-body text-body-md text-on-surface-variant'
                            }`}
                          >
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
              className="lg:col-span-5 bg-surface-container-lowest text-on-card border border-outline-variant rounded-xl p-gutter-md lg:p-gutter-lg flex flex-col gap-gutter-md"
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
                      className="py-gutter-sm first:pt-0 last:pb-0 flex items-center justify-between gap-gutter-sm"
                    >
                      <div className="flex flex-col min-w-0">
                        <span className="font-title text-title-sm text-on-card truncate">
                          {entry.merchant || entry.category}
                        </span>
                        <span className="font-body text-body-md text-on-surface-variant truncate">
                          {entry.category} &middot; {formatShortDate(entry.expenseDate)}
                        </span>
                      </div>
                      <div className="flex flex-col items-end shrink-0">
                        <span className="font-title text-title-sm text-on-card tabular-nums">
                          {formatINR(entry.amount)}
                        </span>
                        {entry.hasProof ? (
                          <span className="font-label text-label-sm text-primary">Receipt saved</span>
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
