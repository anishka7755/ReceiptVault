import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import CategoriesModal from '../components/CategoriesModal.jsx';
import PillSelect from '../components/PillSelect.jsx';
import { ReviewDot, ReviewDotKey, isPending } from '../components/ReviewDot.jsx';
import { apiFetch } from '../lib/api.js';
import { formatINR, formatMonthLabel, formatShortDate, formatShortMonth } from '../lib/format.js';

function getRecentMonths(count = 6) {
  const now = new Date();
  const months = [];
  for (let i = 0; i < count; i += 1) {
    const dt = new Date(now.getFullYear(), now.getMonth() - i, 1);
    const yyyy = dt.getFullYear();
    const mm = String(dt.getMonth() + 1).padStart(2, '0');
    months.push(`${yyyy}-${mm}`);
  }
  return months;
}

function getMonthDateRange(yyyyMm) {
  const [y, m] = yyyyMm.split('-').map(Number);
  const lastDay = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return {
    from: `${yyyyMm}-01`,
    to: `${yyyyMm}-${String(lastDay).padStart(2, '0')}`,
  };
}

function BudgetsSkeleton() {
  return (
    <div
      className="max-w-6xl mx-auto px-gutter-md py-gutter-md lg:px-gutter-xl lg:py-gutter-xl flex flex-col gap-gutter-md lg:gap-gutter-lg"
      role="status"
      aria-busy="true"
      aria-label="Loading analytics"
    >
      <div className="h-12 w-60 rounded-xl bg-surface-container animate-pulse" />
      <div className="h-48 rounded-xl bg-surface-container-lowest border border-outline-variant animate-pulse" />
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-gutter-md lg:gap-gutter-lg">
        <div className="h-64 rounded-xl bg-surface-container-lowest border border-outline-variant animate-pulse" />
        <div className="h-64 rounded-xl bg-surface-container-lowest border border-outline-variant animate-pulse" />
      </div>
    </div>
  );
}

export default function AnalyticsPage() {
  const monthOptions = useMemo(() => getRecentMonths(6), []);
  const [selectedMonth, setSelectedMonth] = useState(monthOptions[0]);
  const [activeFilter, setActiveFilter] = useState('all');
  const [summary, setSummary] = useState(null);
  const [trends, setTrends] = useState(null);
  const [patterns, setPatterns] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [editingLimits, setEditingLimits] = useState(false);
  const closeLimits = useCallback(() => setEditingLimits(false), []);

  const loadData = useCallback(async (monthStr) => {
    setError('');
    try {
      const { from, to } = getMonthDateRange(monthStr);
      const [sumData, trendsData, patData] = await Promise.all([
        apiFetch(`/analytics/summary?period=this_month&month=${encodeURIComponent(monthStr)}`),
        apiFetch(`/analytics/trends?month=${encodeURIComponent(monthStr)}`),
        apiFetch(
          `/analytics/patterns?from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}`,
        ),
      ]);
      setSummary(sumData);
      setTrends(trendsData);
      setPatterns(patData);
    } catch (err) {
      setError(err?.message || 'Could not load analytics.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData(selectedMonth);
  }, [selectedMonth, loadData]);

  const categories = useMemo(() => summary?.categories || [], [summary]);

  const filterChips = useMemo(() => {
    const chips = [
      { id: 'all', label: 'All categories' },
      { id: 'over', label: 'Over budget' },
    ];
    for (const cat of categories) {
      if (cat.limit !== null || Number(cat.spent) > 0) {
        chips.push({ id: cat.id || 'uncategorized', label: cat.name });
      }
    }
    return chips;
  }, [categories]);

  const filteredCategories = useMemo(() => {
    const base = categories.filter((c) => c.limit !== null || Number(c.spent) > 0);
    if (activeFilter === 'all') return base;
    if (activeFilter === 'over') {
      return base.filter((c) => c.limit !== null && Number(c.spent) > Number(c.limit));
    }
    return base.filter((c) => (c.id || 'uncategorized') === activeFilter);
  }, [categories, activeFilter]);

  const cumulativeDaily = useMemo(() => {
    const daily = trends?.daily || [];
    let running = 0;
    return daily.map((d) => {
      running += Number(d.total || 0);
      return { date: d.date, cumulative: running, pending: d.pending };
    });
  }, [trends]);

  const dailyMax = useMemo(() => {
    const last = cumulativeDaily[cumulativeDaily.length - 1]?.cumulative || 0;
    return last > 0 ? last : 1;
  }, [cumulativeDaily]);

  const svgPoints = useMemo(() => {
    if (cumulativeDaily.length === 0) return '';
    if (cumulativeDaily.length === 1) {
      const y = 130 - (cumulativeDaily[0].cumulative / dailyMax) * 96;
      return `20,${y.toFixed(1)} 380,${y.toFixed(1)}`;
    }
    return cumulativeDaily
      .map((pt, idx) => {
        const x = 20 + (idx / (cumulativeDaily.length - 1)) * 360;
        const y = 130 - (pt.cumulative / dailyMax) * 96;
        return `${x.toFixed(1)},${y.toFixed(1)}`;
      })
      .join(' ');
  }, [cumulativeDaily, dailyMax]);

  const lastPointY = useMemo(() => {
    if (cumulativeDaily.length === 0) return 130;
    const last = cumulativeDaily[cumulativeDaily.length - 1].cumulative;
    return 130 - (last / dailyMax) * 96;
  }, [cumulativeDaily, dailyMax]);

  const monthlyMax = useMemo(() => {
    const maxVal = Math.max(0, ...(trends?.monthly || []).map((m) => Number(m.total || 0)));
    return maxVal > 0 ? maxVal : 1;
  }, [trends]);

  const dayOfWeekMax = useMemo(() => {
    const maxVal = Math.max(0, ...(patterns?.dayOfWeek || []).map((d) => Number(d.total || 0)));
    return maxVal;
  }, [patterns]);

  const timeOfDayItems = useMemo(() => {
    const tod = patterns?.timeOfDay || {
      morning: '0.00',
      afternoon: '0.00',
      evening: '0.00',
      night: '0.00',
      unknown: '0.00',
    };
    return [
      { key: 'morning', label: 'Morning', total: tod.morning, muted: false },
      { key: 'afternoon', label: 'Afternoon', total: tod.afternoon, muted: false },
      { key: 'evening', label: 'Evening', total: tod.evening, muted: false },
      { key: 'night', label: 'Night', total: tod.night, muted: false },
      { key: 'unknown', label: 'Unknown', total: tod.unknown, muted: true },
    ].map((item) => ({ ...item, pending: patterns?.timeOfDayPending?.[item.key] }));
  }, [patterns]);

  const todMax = useMemo(() => {
    const maxVal = Math.max(0, ...timeOfDayItems.map((i) => Number(i.total || 0)));
    return maxVal > 0 ? maxVal : 1;
  }, [timeOfDayItems]);

  if (loading && !summary) {
    return <BudgetsSkeleton />;
  }

  const cumulativeTotal = cumulativeDaily[cumulativeDaily.length - 1]?.cumulative || 0;
  const firstDate = cumulativeDaily[0]?.date;
  const midDate = cumulativeDaily[Math.floor(cumulativeDaily.length / 2)]?.date;
  const lastDate = cumulativeDaily[cumulativeDaily.length - 1]?.date;

  const topDay = (patterns?.dayOfWeek || []).reduce(
    (best, cur) => (Number(cur.total) > Number(best.total) ? cur : best),
    { day: '—', total: '0.00' },
  );
  const topTod = timeOfDayItems.reduce(
    (best, cur) => (Number(cur.total) > Number(best.total) ? cur : best),
    { label: '—', total: '0.00' },
  );

  return (
    <div className="max-w-6xl mx-auto px-gutter-md py-gutter-md lg:px-gutter-xl lg:py-gutter-xl flex flex-col gap-gutter-md lg:gap-gutter-lg">
      <header className="rv-rise rv-stagger-1 flex flex-col gap-gutter-sm lg:gap-gutter-md">
        <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-gutter-sm lg:gap-gutter-md">
          <div className="flex flex-col gap-gutter-xs max-w-prose">
            <h1 className="font-display font-semibold tracking-[-0.02em] text-headline-lg-mobile lg:text-[40px] lg:leading-[46px] text-on-surface">
              Analytics
            </h1>
            <p className="font-body text-body-md lg:text-body-lg text-on-surface-variant">
              See where your money goes by day, month and category, and how you are doing against
              your limits.
            </p>
          </div>
          <div className="flex items-center gap-gutter-sm shrink-0">
            <PillSelect
              id="month-picker"
              label="Select month"
              value={selectedMonth}
              onChange={(month) => {
                setSelectedMonth(month);
                setActiveFilter('all');
              }}
              options={monthOptions.map((m) => ({ value: m, label: formatMonthLabel(m) }))}
            />
            <Link
              to="/app/add"
              className="hidden lg:inline-flex items-center justify-center gap-gutter-sm rounded-full bg-lime-accent text-on-lime-accent px-gutter-lg py-gutter-sm font-label text-label-lg hover:bg-lime-hover min-h-[44px]"
            >
              <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                add
              </span>
              <span>Add expense</span>
            </Link>
          </div>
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
            onClick={() => loadData(selectedMonth)}
            className="inline-flex items-center justify-center rounded-full bg-sidebar text-on-sidebar px-gutter-md py-gutter-xs font-label text-label-lg min-h-[44px]"
          >
            Try again
          </button>
        </div>
      )}

      <ReviewDotKey when={[...(trends?.monthly ?? []), ...categories].some(isPending)} />

      {/* Daily Line & Six-Month Bars */}
      <div className="rv-rise rv-stagger-2 grid grid-cols-1 lg:grid-cols-2 gap-gutter-md lg:gap-gutter-lg">
        {/* Daily Line Chart */}
        <section className="bg-surface-container-lowest text-on-card border border-outline-variant rounded-xl shadow-card p-gutter-md lg:p-gutter-lg flex flex-col gap-gutter-sm lg:gap-gutter-md">
          <div className="flex flex-col gap-gutter-xs">
            <h2 className="font-headline text-title-lg text-on-card">Daily spending</h2>
            <p className="font-body text-body-md text-on-surface-variant">
              Cumulative rupees spent across {formatMonthLabel(selectedMonth)}
            </p>
          </div>
          {cumulativeTotal === 0 ? (
            <div className="h-36 lg:h-44 flex items-center justify-center rounded-xl bg-surface-container px-gutter-md">
              <p className="font-body text-body-md text-on-surface-variant text-center">
                No spending in {formatMonthLabel(selectedMonth)} yet.
              </p>
            </div>
          ) : (
            <svg
              viewBox="0 0 400 160"
              className="w-full h-36 lg:h-44"
              role="img"
              aria-label={`Cumulative daily spending for ${formatMonthLabel(selectedMonth)}, total ${formatINR(cumulativeTotal)}`}
            >
              <line x1="20" y1="130" x2="380" y2="130" stroke="#DFE4DB" strokeWidth="1" />
              <line
                x1="20"
                y1="80"
                x2="380"
                y2="80"
                stroke="#DFE4DB"
                strokeWidth="1"
                strokeDasharray="4 4"
              />
              <line
                x1="20"
                y1="30"
                x2="380"
                y2="30"
                stroke="#DFE4DB"
                strokeWidth="1"
                strokeDasharray="4 4"
              />
              <polyline
                fill="none"
                stroke="#1F5C3C"
                strokeWidth="3"
                strokeLinecap="round"
                strokeLinejoin="round"
                points={svgPoints}
              />
              <circle cx="380" cy={lastPointY} r="5" fill="#1F5C3C" />
              {/* Days that include an entry to review */}
              {cumulativeDaily.map((point, i) =>
                isPending(point) ? (
                  <circle
                    key={point.date}
                    cx={20 + (i / Math.max(1, cumulativeDaily.length - 1)) * 360}
                    cy={130 - (point.cumulative / dailyMax) * 96}
                    r="5"
                    fill="#DB9600"
                    stroke="#fff"
                    strokeWidth="1.5"
                  >
                    <title>{`${formatShortDate(point.date)}: includes entries to review`}</title>
                  </circle>
                ) : null,
              )}
            </svg>
          )}
          <div className="flex justify-between font-label text-label-sm text-on-surface-variant tabular-nums">
            <span>{formatShortDate(firstDate)}</span>
            <span>{formatShortDate(midDate)}</span>
            <span>
              {formatShortDate(lastDate)} ({formatINR(cumulativeTotal)})
            </span>
          </div>
        </section>

        {/* Six-Month Bars */}
        <section className="bg-surface-container-lowest text-on-card border border-outline-variant rounded-xl shadow-card p-gutter-md lg:p-gutter-lg flex flex-col gap-gutter-sm lg:gap-gutter-md">
          <div className="flex flex-col gap-gutter-xs">
            <h2 className="font-headline text-title-lg text-on-card">Six-month totals</h2>
            <p className="font-body text-body-md text-on-surface-variant">
              {trends?.monthly?.length
                ? `${formatMonthLabel(trends.monthly[0].month)} to ${formatMonthLabel(
                    trends.monthly[trends.monthly.length - 1].month,
                  )} in rupees`
                : 'Last 6 months in rupees'}
            </p>
          </div>
          <div className="grid grid-cols-6 gap-gutter-sm items-end h-36 lg:h-44 pt-gutter-md">
            {(trends?.monthly || []).map((m) => {
              const totalNum = Number(m.total || 0);
              const pct = totalNum > 0 ? Math.max(8, Math.round((totalNum / monthlyMax) * 100)) : 4;
              const isSelected = m.month === selectedMonth;
              return (
                <div
                  key={m.month}
                  className="flex flex-col items-center gap-gutter-xs h-full justify-end"
                  title={`${formatMonthLabel(m.month)}: ${formatINR(m.total)}`}
                >
                  {/* The bar has its own box, so the label never squeezes a tall one */}
                  <div className="flex-1 min-h-0 w-full flex items-end">
                    <div className="relative w-full" style={{ height: `${pct}%` }}>
                      <span className="absolute inset-x-0 -top-4 flex justify-center">
                        <ReviewDot when={isPending(m)} />
                      </span>
                      <div
                        className={`rv-vbar w-full h-full rounded-md ${
                          isSelected
                            ? 'bg-sidebar'
                            : totalNum > 0
                              ? 'bg-primary'
                              : 'bg-surface-container-high'
                        }`}
                      />
                    </div>
                  </div>
                  <span
                    className={`font-label text-label-sm ${
                      isSelected ? 'text-on-card' : 'text-on-surface-variant'
                    }`}
                  >
                    {formatShortMonth(m.month)}
                  </span>
                </div>
              );
            })}
          </div>
          <p className="font-body text-body-md text-on-surface-variant tabular-nums">
            {formatMonthLabel(selectedMonth)} total:{' '}
            {formatINR(
              (trends?.monthly || []).find((m) => m.month === selectedMonth)?.total || '0.00',
            )}
          </p>
        </section>
      </div>

      {/* Day-of-Week Bars & Time-of-Day Bars */}
      <div className="rv-rise rv-stagger-3 grid grid-cols-1 lg:grid-cols-2 gap-gutter-lg">
        {/* Day-of-Week Bars */}
        <section className="bg-surface-container-lowest text-on-card border border-outline-variant rounded-xl shadow-card p-gutter-lg flex flex-col gap-gutter-md">
          <h2 className="font-headline text-title-lg text-on-card">By day of week</h2>
          <div className="flex flex-col gap-gutter-sm">
            {(patterns?.dayOfWeek || []).map((item) => {
              const totalNum = Number(item.total || 0);
              const pct = dayOfWeekMax > 0 ? Math.round((totalNum / dayOfWeekMax) * 100) : 0;
              const isHighest = dayOfWeekMax > 0 && totalNum === dayOfWeekMax;
              return (
                <div key={item.day} className="flex items-center gap-gutter-md">
                  <span className="w-10 font-label text-label-sm">{item.day}</span>
                  <div className="flex-1 h-2.5 bg-surface-container-high rounded-full overflow-hidden">
                    <div
                      className={`rv-bar h-full rounded-full ${
                        isHighest ? 'bg-over-budget' : 'bg-primary'
                      }`}
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                  <span className="w-[100px] inline-flex items-center justify-end gap-gutter-xs font-body text-body-md tabular-nums">
                    <ReviewDot when={isPending(item)} />
                    {formatINR(item.total)}
                  </span>
                </div>
              );
            })}
          </div>
          <p className="font-body text-body-md text-on-surface-variant">
            {Number(topDay.total) > 0
              ? `Highest spending day: ${topDay.day} (${formatINR(topDay.total)}).`
              : 'No expenses in this month yet.'}
          </p>
        </section>

        {/* Time-of-Day Bars with Unknown */}
        <section className="bg-surface-container-lowest text-on-card border border-outline-variant rounded-xl shadow-card p-gutter-lg flex flex-col gap-gutter-md">
          <h2 className="font-headline text-title-lg text-on-card">By time of day</h2>
          <div className="flex flex-col gap-gutter-sm">
            {timeOfDayItems.map((item) => {
              const totalNum = Number(item.total || 0);
              const pct =
                Number(todMax) > 0 && totalNum > 0 ? Math.round((totalNum / todMax) * 100) : 0;
              return (
                <div key={item.key} className="flex items-center gap-gutter-md">
                  <span
                    className={`w-20 font-label text-label-sm ${
                      item.muted ? 'text-on-surface-variant' : ''
                    }`}
                  >
                    {item.label}
                  </span>
                  <div className="flex-1 h-2.5 bg-surface-container-high rounded-full overflow-hidden">
                    <div
                      className={`rv-bar h-full rounded-full ${
                        item.muted ? 'bg-outline' : 'bg-primary'
                      }`}
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                  <span
                    className={`w-[100px] inline-flex items-center justify-end gap-gutter-xs font-body text-body-md tabular-nums ${
                      item.muted ? 'text-on-surface-variant' : ''
                    }`}
                  >
                    <ReviewDot when={isPending(item)} />
                    {formatINR(item.total)}
                  </span>
                </div>
              );
            })}
          </div>
          <p className="font-body text-body-md text-on-surface-variant">
            {Number(topTod.total) > 0
              ? `Most spending recorded in ${topTod.label.toLowerCase()} (${formatINR(topTod.total)}).`
              : 'No time-of-day data for this month yet.'}
          </p>
        </section>
      </div>

      {/* Category Budget Bars */}
      <section
        aria-labelledby="cat-budgets-title"
        className="rv-rise rv-stagger-4 bg-surface-container-lowest text-on-card border border-outline-variant rounded-xl shadow-card p-gutter-md lg:p-gutter-lg flex flex-col gap-gutter-md lg:gap-gutter-lg"
      >
        <div className="flex flex-wrap items-center justify-between gap-gutter-sm">
          <h2 id="cat-budgets-title" className="font-headline text-title-lg text-on-card">
            Monthly budget bars
          </h2>
          <button
            type="button"
            onClick={() => setEditingLimits(true)}
            className="inline-flex items-center justify-center rounded-full bg-surface-container-lowest text-on-card border border-outline px-gutter-md py-gutter-xs font-label text-label-lg hover:bg-surface-container min-h-[44px] lg:min-h-0"
          >
            Set limits
          </button>
        </div>
        {/* Category & Budget Status Filters (filter budget bars only) */}
        <div
          className="flex items-center gap-gutter-xs lg:gap-gutter-sm overflow-x-auto pb-gutter-xs -mb-gutter-xs"
          role="group"
          aria-label="Budget category filter"
        >
          {filterChips.map((chip) => {
            const active = activeFilter === chip.id;
            return (
              <button
                key={chip.id}
                type="button"
                aria-pressed={active}
                onClick={() => setActiveFilter(chip.id)}
                className={
                  active
                    ? 'rv-period-btn inline-flex items-center justify-center rounded-full bg-sidebar text-on-sidebar px-gutter-md py-gutter-xs font-label text-label-sm lg:text-label-lg shrink-0 min-h-[44px]'
                    : 'rv-period-btn inline-flex items-center justify-center rounded-full bg-surface-container-lowest text-on-card border border-outline px-gutter-md py-gutter-xs font-label text-label-sm lg:text-label-lg hover:bg-surface-container shrink-0 min-h-[44px]'
                }
              >
                {chip.label}
              </button>
            );
          })}
        </div>
        {filteredCategories.length === 0 ? (
          <p className="font-body text-body-md text-on-surface-variant">
            {activeFilter === 'over'
              ? 'No categories are over budget for this month.'
              : 'No budgets or spending recorded for this selection.'}
          </p>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-gutter-md lg:gap-gutter-lg">
            {filteredCategories.map((cat) => {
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
                  <div className="flex justify-between gap-gutter-sm font-label text-label-lg">
                    <span className="truncate">
                      {cat.name}
                      {isOver ? ' (Over)' : ''}
                    </span>
                    <span
                      className={`inline-flex items-center gap-gutter-xs tabular-nums shrink-0 ${
                        isOver ? 'text-over-budget-text' : 'text-on-surface-variant'
                      }`}
                    >
                      <ReviewDot when={isPending(cat)} />
                      {limitNum !== null
                        ? `${formatINR(cat.spent)} / ${formatINR(cat.limit)}`
                        : `${formatINR(cat.spent)} (no limit)`}
                    </span>
                  </div>
                  <div className="w-full h-3 rounded-full bg-surface-container-high overflow-hidden">
                    <div
                      className={`rv-bar h-full rounded-full ${
                        isOver ? 'bg-over-budget' : limitNum === null ? 'bg-outline' : 'bg-primary'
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

      {editingLimits && (
        <CategoriesModal
          month={selectedMonth}
          onClose={closeLimits}
          onSaved={() => loadData(selectedMonth)}
        />
      )}
    </div>
  );
}
