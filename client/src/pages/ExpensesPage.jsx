import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useOutletContext, useSearchParams } from 'react-router-dom';
import EditExpenseModal from '../components/EditExpenseModal.jsx';
import ExpenseList from '../components/ExpenseList.jsx';
import ExpenseModal from '../components/ExpenseModal.jsx';
import SearchBox from '../components/SearchBox.jsx';
import { apiFetch, mapClientError } from '../lib/api.js';
import { useAuth } from '../lib/authContext.jsx';
import {
  SHOW_OPTIONS,
  SORT_OPTIONS,
  buildExpensesPath,
  buildExportPath,
  changeParams,
  dateOptions,
  getHighlights,
  getRecentSearches,
  readFilters,
  removeParts,
  saveRecentSearch,
  todayIn,
} from '../lib/expenseSearch.js';
import { formatINR } from '../lib/format.js';

const TYPING_PAUSE_MS = 250;

const PILL =
  'inline-flex items-center justify-center gap-gutter-xs rounded-full bg-surface-container-lowest text-on-card border border-outline px-gutter-md py-gutter-xs font-label text-label-lg hover:bg-surface-container min-h-[44px] lg:min-h-0';

// Read the live URL: the router's own copy can lag by a render, and two quick changes would
// then overwrite each other.
const nextParams = (changes) => changeParams(new URLSearchParams(window.location.search), changes);

/** Loads the page of results for the current URL and cancels the previous request. */
function useExpenses(path, query) {
  const [state, setState] = useState({ data: null, query: '', error: '', loading: true });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    setState((prev) => ({ ...prev, loading: true }));
    apiFetch(path, { signal: controller.signal })
      .then((data) => {
        if (controller.signal.aborted) return;
        setState({ data, query, error: '', loading: false });
      })
      .catch((err) => {
        if (controller.signal.aborted) return;
        setState((prev) => ({ ...prev, error: mapClientError(err), loading: false }));
      });
    return () => controller.abort();
  }, [path, query, attempt]);

  return { ...state, retry: () => setAttempt((n) => n + 1) };
}

function FilterSelect({ id, label, value, onChange, options, className = '' }) {
  return (
    <div className={`flex flex-col gap-gutter-xs min-w-0 ${className}`}>
      <label htmlFor={id} className="font-label text-label-lg text-on-card">
        {label}
      </label>
      <select
        id={id}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="w-full truncate rounded-full border border-outline bg-surface pl-gutter-md pr-10 py-gutter-xs font-body text-body-lg lg:text-body-md text-on-surface focus:border-primary focus:ring-primary min-h-[44px] lg:min-h-0"
      >
        {options.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
    </div>
  );
}

function ListSkeleton() {
  return (
    <div
      aria-busy="true"
      aria-label="Loading expenses"
      className="p-gutter-md flex flex-col gap-gutter-md"
    >
      {[1, 2, 3, 4, 5].map((n) => (
        <div key={n} className="h-10 rounded-lg bg-surface-container animate-pulse" />
      ))}
    </div>
  );
}

export default function ExpensesPage() {
  const { user } = useAuth();
  const userId = user?.id;
  const [searchParams, setSearchParams] = useSearchParams();
  const filters = readFilters(searchParams);
  const today = todayIn(user?.timezone);
  const { data, query, error, loading, retry } = useExpenses(
    buildExpensesPath(filters, today),
    filters.q,
  );

  const [text, setText] = useState(filters.q);
  const [filtersOpen, setFiltersOpen] = useState(
    () => window.matchMedia('(min-width: 1024px)').matches,
  );
  const [categories, setCategories] = useState([]);
  const [recent, setRecent] = useState(() => getRecentSearches(userId));
  const { refreshStats } = useOutletContext();
  const [opened, setOpened] = useState(null); // the expense in the details modal
  const [editing, setEditing] = useState(null);
  const [exporting, setExporting] = useState(false);
  const [exportError, setExportError] = useState('');
  const searchRef = useRef(null);
  const tableRef = useRef(null);
  const sentQuery = useRef(filters.q);

  const update = useCallback(
    (changes, options) => {
      if ('q' in changes) {
        sentQuery.current = changes.q;
        setText(changes.q);
      }
      setSearchParams(nextParams(changes), options);
    },
    [setSearchParams],
  );

  // Search while typing, after a short pause. Typing replaces the history entry so that
  // Back leaves the page instead of stepping through half-typed words.
  useEffect(() => {
    const next = text.trim();
    if (next === sentQuery.current) return undefined;
    const timer = setTimeout(() => {
      sentQuery.current = next;
      setSearchParams(nextParams({ q: next }), { replace: true });
    }, TYPING_PAUSE_MS);
    return () => clearTimeout(timer);
  }, [text, setSearchParams]);

  // Back and Forward change the URL, so bring the box in line with it.
  useEffect(() => {
    if (filters.q === sentQuery.current) return;
    sentQuery.current = filters.q;
    setText(filters.q);
  }, [filters.q]);

  useEffect(() => {
    let cancelled = false;
    apiFetch('/categories')
      .then((res) => {
        if (!cancelled) setCategories(res?.categories ?? []);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    function handleSlash(e) {
      if (e.key !== '/' || e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.target.closest?.('input, textarea, select, [role="dialog"]')) return;
      e.preventDefault();
      searchRef.current?.focus();
    }
    document.addEventListener('keydown', handleSlash);
    return () => document.removeEventListener('keydown', handleSlash);
  }, []);

  const highlights = useMemo(
    () => getHighlights(query, data?.interpreted ?? []),
    [query, data?.interpreted],
  );
  const closeOpened = useCallback(() => setOpened(null), []);
  const closeEditing = useCallback(() => setEditing(null), []);

  const total = data?.total ?? 0;
  const pageCount = Math.max(1, Math.ceil(total / (data?.pageSize ?? 20)));
  const pastLastPage = !loading && total > 0 && filters.page > pageCount;
  useEffect(() => {
    if (pastLastPage) update({ page: pageCount }, { replace: true });
  }, [pastLastPage, pageCount, update]);

  const interpreted = data?.interpreted ?? [];
  const filterCount = [filters.dates, filters.category, filters.show].filter(Boolean).length;
  const hasFilters = filterCount > 0;
  const hasDates = Boolean(filters.dates) || interpreted.some((part) => part.kind === 'date');
  const isNewUser = data && total === 0 && !filters.q && !hasFilters;
  const summary = data
    ? `${total.toLocaleString('en-IN')} ${total === 1 ? 'entry' : 'entries'} · ${formatINR(data.loggedTotal)} logged`
    : '';

  function commitSearch() {
    if (text.trim()) setRecent(saveRecentSearch(userId, text));
  }

  /** Show the changed entry in the list and the sidebar. */
  function reload() {
    retry();
    refreshStats();
  }

  async function handleExport() {
    setExporting(true);
    setExportError('');
    try {
      const blob = await apiFetch(buildExportPath(filters, today), { as: 'blob' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `receiptvault-${today}.csv`;
      link.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      setExportError(mapClientError(err));
    } finally {
      setExporting(false);
    }
  }

  function goToPage(page) {
    update({ page });
    tableRef.current?.scrollIntoView({ block: 'start' });
  }

  const listProps = {
    today,
    highlights,
    sort: filters.sort,
    onSort: (sort) => update({ sort }),
    onOpen: setOpened,
  };

  return (
    <div className="max-w-6xl mx-auto px-gutter-md py-gutter-md lg:px-gutter-xl lg:py-gutter-xl flex flex-col gap-gutter-md lg:gap-gutter-lg">
      <header className="rv-rise rv-stagger-1 flex flex-col sm:flex-row sm:items-start sm:justify-between gap-gutter-sm lg:gap-gutter-md">
        <div className="flex flex-col gap-gutter-xs max-w-prose">
          <h1 className="font-display font-semibold tracking-[-0.02em] text-headline-lg-mobile lg:text-[40px] lg:leading-[46px] text-on-surface">
            All expenses
          </h1>
          <p className="font-body text-body-md lg:text-body-lg text-on-surface-variant">
            Search and filter every recorded purchase, inspect attached receipt proof, or download a
            CSV.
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

      {/* Above the table section, so the recent searches list is never covered */}
      <section
        aria-label="Search and filters"
        className="rv-rise rv-stagger-2 relative z-10 flex flex-col gap-gutter-sm"
      >
        <div className="flex flex-wrap items-center justify-between gap-gutter-sm">
          <button
            id="toggle-filters-btn"
            type="button"
            aria-expanded={filtersOpen}
            aria-controls="filters-panel"
            onClick={() => setFiltersOpen((open) => !open)}
            className={PILL}
          >
            <span className="material-symbols-outlined text-title-sm" aria-hidden="true">
              tune
            </span>
            <span>{filterCount > 0 ? `Filters (${filterCount})` : 'Filters'}</span>
          </button>
          <span
            role="status"
            data-testid="search-summary"
            className="order-last w-full sm:order-none sm:w-auto sm:ml-auto font-body text-body-md text-on-surface-variant tabular-nums"
          >
            {loading ? 'Searching...' : summary}
          </span>
          <button
            type="button"
            disabled={exporting || total === 0}
            aria-label="Download CSV"
            onClick={handleExport}
            className={`${PILL} disabled:opacity-60`}
          >
            <span className="material-symbols-outlined text-title-sm" aria-hidden="true">
              download
            </span>
            <span>{exporting ? 'Saving...' : 'CSV'}</span>
          </button>
        </div>

        <div
          className={`flex bg-surface-container-lowest text-on-card border border-outline-variant rounded-xl shadow-card p-gutter-md lg:p-gutter-lg flex-col gap-gutter-md`}
        >
          <div className="grid grid-cols-2 lg:grid-cols-5 gap-gutter-sm lg:gap-gutter-md items-end">
            <div
              className={`flex flex-col gap-gutter-xs col-span-2 ${filtersOpen ? '' : 'lg:col-span-5'}`}
            >
              <label htmlFor="search-expenses" className="font-label text-label-lg text-on-card">
                Search
              </label>
              <SearchBox
                inputRef={searchRef}
                value={text}
                onChange={(value, { now } = {}) => (now ? update({ q: value }) : setText(value))}
                onCommit={commitSearch}
                recent={recent}
                onPickRecent={(search) => update({ q: search })}
              />
            </div>
            <div id="filters-panel" className={filtersOpen ? 'contents' : 'hidden'}>
              <FilterSelect
                id="filter-dates"
                label="Dates"
                value={filters.dates}
                onChange={(dates) => update({ dates })}
                options={dateOptions(today, filters.dates)}
              />
              <FilterSelect
                id="filter-category"
                label="Category"
                value={filters.category}
                onChange={(category) => update({ category })}
                options={[
                  { value: '', label: 'All categories' },
                  ...categories.map((c) => ({ value: c.id, label: c.name })),
                  { value: 'none', label: 'Uncategorized' },
                ]}
              />
              <FilterSelect
                id="filter-receipt"
                label="Status &amp; receipt"
                value={filters.show}
                onChange={(show) => update({ show })}
                options={SHOW_OPTIONS}
                className="col-span-2 lg:col-span-1"
              />
              {/* The table headers sort from lg up; cards have no headers */}
              <FilterSelect
                id="sort-expenses"
                label="Sort by"
                value={filters.sort}
                onChange={(sort) => update({ sort })}
                options={SORT_OPTIONS}
                className="col-span-2 lg:hidden"
              />
            </div>
          </div>

          {interpreted.length > 0 && (
            <ul aria-label="What your search means" className="flex flex-wrap gap-gutter-sm">
              {interpreted.map((part, index) => (
                <li key={`${index}-${part.text}`} className="max-w-full">
                  <button
                    type="button"
                    aria-label={`Remove ${part.label}`}
                    onClick={() =>
                      update({ q: removeParts(query, interpreted, (other) => other === part) })
                    }
                    className={`${PILL} max-w-full`}
                  >
                    <span className="truncate">{part.label}</span>
                    <span className="material-symbols-outlined text-title-sm" aria-hidden="true">
                      close
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      </section>

      {exportError && (
        <p
          role="alert"
          className="rounded-xl border border-over-budget bg-over-budget-container text-on-over-budget-container p-gutter-md font-body text-body-md"
        >
          {exportError}
        </p>
      )}

      {error && (
        <div
          role="alert"
          className="rounded-xl border border-over-budget bg-over-budget-container text-on-over-budget-container p-gutter-md flex flex-wrap items-center justify-between gap-gutter-sm"
        >
          <p className="font-body text-body-md">{error}</p>
          <button
            type="button"
            onClick={retry}
            className="inline-flex items-center justify-center rounded-full bg-sidebar text-on-sidebar px-gutter-md py-gutter-xs font-label text-label-lg min-h-[44px]"
          >
            Try again
          </button>
        </div>
      )}

      {(data || !error) && (
        <section
          ref={tableRef}
          aria-label="Expenses table"
          aria-busy={loading}
          className="rv-rise rv-stagger-3 scroll-mt-20 lg:scroll-mt-gutter-md bg-surface-container-lowest text-on-card border border-outline-variant rounded-xl shadow-card overflow-hidden"
        >
          {!data && <ListSkeleton />}

          {data && total > 0 && (
            <>
              <ExpenseList items={data.items} {...listProps} />
              <footer className="border-t border-outline-variant px-gutter-lg py-gutter-md flex flex-wrap items-center justify-between gap-gutter-sm">
                <span className="font-body text-body-md text-on-surface-variant tabular-nums">
                  Page {data.page} of {pageCount}
                </span>
                <div className="flex items-center gap-gutter-sm">
                  {[
                    { label: 'Previous', page: filters.page - 1, off: filters.page <= 1 },
                    { label: 'Next', page: filters.page + 1, off: filters.page >= pageCount },
                  ].map(({ label, page, off }) => (
                    <button
                      key={label}
                      type="button"
                      disabled={off}
                      onClick={() => goToPage(page)}
                      className={`inline-flex items-center justify-center rounded-full border px-gutter-md py-gutter-xs font-label text-label-lg min-h-[44px] lg:min-h-0 ${
                        off
                          ? 'bg-surface-container border-outline-variant text-on-surface-variant cursor-not-allowed'
                          : 'border-outline text-on-card hover:bg-surface-container'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </footer>
            </>
          )}

          {isNewUser && (
            <div className="p-gutter-lg flex flex-col items-start gap-gutter-md">
              <div className="flex flex-col gap-gutter-xs">
                <h2 className="font-title text-title-md text-on-card">No expenses yet</h2>
                <p className="font-body text-body-md text-on-surface-variant">
                  Add your first one and it will show up here.
                </p>
              </div>
              <Link
                to="/app/add"
                className="inline-flex items-center justify-center rounded-full bg-lime-accent text-on-lime-accent px-gutter-lg py-gutter-sm font-label text-label-lg hover:bg-lime-hover min-h-[44px]"
              >
                Add expense
              </Link>
            </div>
          )}

          {data && total === 0 && !isNewUser && (
            <>
              <div className="p-gutter-lg flex flex-col gap-gutter-md">
                <div className="flex flex-col gap-gutter-xs">
                  <h2 className="font-title text-title-md text-on-card [overflow-wrap:anywhere]">
                    {query ? `No entries match “${query}”` : 'No entries match these filters'}
                  </h2>
                  <p className="font-body text-body-md text-on-surface-variant">
                    Try fewer words or a wider date range.
                  </p>
                </div>
                <div className="flex flex-wrap gap-gutter-sm">
                  {hasDates && (
                    <button
                      type="button"
                      onClick={() =>
                        update({
                          dates: '',
                          q: removeParts(query, interpreted, (part) => part.kind === 'date'),
                        })
                      }
                      className={PILL}
                    >
                      Search all dates
                    </button>
                  )}
                  {hasFilters && (
                    <button
                      type="button"
                      onClick={() => update({ dates: '', category: '', show: '' })}
                      className={PILL}
                    >
                      Clear filters
                    </button>
                  )}
                  {query && (
                    <button type="button" onClick={() => update({ q: '' })} className={PILL}>
                      Clear search
                    </button>
                  )}
                </div>
              </div>
              {data.closeMatches.length > 0 && (
                <div className="border-t border-outline-variant">
                  <h3 className="px-gutter-lg py-gutter-md font-title text-title-sm text-on-card">
                    Close matches
                  </h3>
                  <ExpenseList items={data.closeMatches} {...listProps} />
                </div>
              )}
            </>
          )}
        </section>
      )}

      {opened && (
        <ExpenseModal
          expense={opened}
          timezone={user?.timezone}
          onClose={closeOpened}
          onChanged={(updated) => {
            setOpened(updated);
            reload();
          }}
          onEdit={() => {
            setEditing(opened);
            closeOpened();
          }}
          onDeleted={() => {
            closeOpened();
            reload();
          }}
        />
      )}
      {editing && (
        <EditExpenseModal
          expense={editing}
          categories={categories}
          today={today}
          onClose={closeEditing}
          onSaved={() => {
            closeEditing();
            reload();
          }}
          onDuplicate={() => {
            closeEditing();
            reload();
          }}
        />
      )}
    </div>
  );
}
