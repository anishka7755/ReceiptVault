import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import CategoriesModal from '../components/CategoriesModal.jsx';
import DeleteDataModal from '../components/DeleteDataModal.jsx';
import { apiFetch, mapClientError } from '../lib/api.js';
import { useAuth } from '../lib/authContext.jsx';
import { todayIn } from '../lib/expenseSearch.js';
import { formatINR } from '../lib/format.js';
import { timezoneOptions } from '../lib/timezones.js';

const CARD =
  'bg-surface-container-lowest text-on-card border border-outline-variant rounded-xl shadow-card p-gutter-md lg:p-gutter-lg flex flex-col gap-gutter-sm lg:gap-gutter-md';
const SELECT =
  'w-full truncate rounded-md border border-outline bg-surface pl-gutter-md pr-10 py-gutter-xs lg:py-gutter-sm font-body text-body-lg text-on-surface focus:border-primary focus:ring-primary min-h-[44px]';
const SMALL_PILL =
  'inline-flex items-center justify-center rounded-full border border-outline px-gutter-md py-gutter-xs font-label text-label-sm hover:bg-surface-container disabled:opacity-60 shrink-0 min-h-[44px] lg:min-h-0';

function Toggle({ label, hint, on, disabled, onChange, divided }) {
  return (
    <div
      className={`flex items-center justify-between gap-gutter-md py-gutter-xs lg:py-gutter-sm ${
        divided ? 'border-b border-outline-variant' : ''
      }`}
    >
      <div className="flex flex-col gap-gutter-xs">
        <span className="font-title text-title-sm text-on-card">{label}</span>
        <span className="font-body text-body-md text-on-surface-variant">{hint}</span>
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={on}
        aria-label={label}
        disabled={disabled}
        onClick={() => onChange(!on)}
        className="rv-toggle-btn no-press inline-flex items-center justify-center shrink-0 min-h-[44px] min-w-[52px] rounded-full disabled:opacity-60"
      >
        <span
          className={`relative w-[48px] h-[28px] rounded-full transition-colors duration-state-change ${
            on ? 'bg-hero-green' : 'bg-outline'
          }`}
        >
          <span
            className={`absolute top-[3px] left-[3px] w-[22px] h-[22px] rounded-full bg-white shadow-card transition-transform duration-surface-enter ease-surface-enter ${
              on ? 'translate-x-[20px]' : ''
            }`}
          />
        </span>
      </button>
    </div>
  );
}

function habitText(habit) {
  return [
    habit.merchant,
    habit.usualAmount && `usually ${formatINR(habit.usualAmount)}`,
    habit.category,
    habit.neverSuggest && 'not suggested',
  ]
    .filter(Boolean)
    .join(' · ');
}

function LearnedHabits({ habits, busyKey, onForget, onAllow }) {
  if (habits === null) {
    return (
      <div
        role="status"
        aria-busy="true"
        aria-label="Loading habits"
        className="flex flex-col gap-gutter-sm"
      >
        {[1, 2].map((n) => (
          <div key={n} className="h-10 rounded-lg bg-surface-container animate-pulse" />
        ))}
      </div>
    );
  }
  if (habits.length === 0) {
    return (
      <p className="rounded-xl bg-surface-container p-gutter-md font-body text-body-md text-on-surface-variant">
        Nothing yet. Usual amounts and categories show up here as you add expenses.
      </p>
    );
  }
  return (
    <ul className="flex flex-col divide-y divide-outline-variant">
      {habits.map((habit) => (
        <li
          key={habit.key}
          className="py-gutter-sm flex flex-wrap sm:flex-nowrap items-center justify-between gap-gutter-sm sm:gap-gutter-md"
        >
          <span className="font-body text-body-lg text-on-card min-w-0 [overflow-wrap:anywhere]">
            {habitText(habit)}
          </span>
          <div className="flex items-center gap-gutter-sm shrink-0">
            {habit.neverSuggest && (
              <button
                type="button"
                disabled={busyKey === habit.key}
                aria-label={`Suggest ${habit.merchant} again`}
                onClick={() => onAllow(habit)}
                className={SMALL_PILL}
              >
                Suggest again
              </button>
            )}
            {(habit.usualAmount || habit.category) && (
              <button
                type="button"
                disabled={busyKey === habit.key}
                aria-label={`Forget ${habit.merchant}`}
                onClick={() => onForget(habit)}
                className={`rv-forget-btn ${SMALL_PILL}`}
              >
                Forget
              </button>
            )}
          </div>
        </li>
      ))}
    </ul>
  );
}

export default function SettingsPage() {
  const { user, updateUser, endSession, logout } = useAuth();
  const navigate = useNavigate();
  const [settings, setSettings] = useState(null);
  const [categories, setCategories] = useState([]);
  const [habits, setHabits] = useState(null);
  const [saving, setSaving] = useState(false);
  const [busyKey, setBusyKey] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [openModal, setOpenModal] = useState(null); // null | 'categories' | 'delete'

  const timezone = settings?.timezone ?? user?.timezone;
  const timezones = useMemo(() => timezoneOptions(timezone), [timezone]);
  const closeModal = useCallback(() => setOpenModal(null), []);

  const load = useCallback(async () => {
    setError('');
    try {
      const [settingsRes, categoriesRes, habitsRes] = await Promise.all([
        apiFetch('/settings'),
        apiFetch('/categories'),
        apiFetch('/habits'),
      ]);
      setSettings(settingsRes.settings);
      setCategories(categoriesRes.categories);
      setHabits(habitsRes.items);
    } catch (err) {
      setError(mapClientError(err));
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  async function reloadCategories() {
    const res = await apiFetch('/categories').catch(() => null);
    if (res) setCategories(res.categories);
  }

  async function change(changes) {
    const before = settings;
    setSettings({ ...settings, ...changes });
    setSaving(true);
    setError('');
    setNotice('');
    try {
      const res = await apiFetch('/settings', { method: 'PATCH', body: JSON.stringify(changes) });
      setSettings(res.settings);
      updateUser(res.settings);
      setNotice('Saved.');
    } catch (err) {
      setSettings(before);
      setError(mapClientError(err));
    } finally {
      setSaving(false);
    }
  }

  async function changeHabit(habit, options, message) {
    setBusyKey(habit.key);
    setError('');
    setNotice('');
    try {
      await apiFetch(`/habits/${encodeURIComponent(habit.key)}`, options);
      const res = await apiFetch('/habits');
      setHabits(res.items);
      setNotice(message);
    } catch (err) {
      setError(mapClientError(err));
    } finally {
      setBusyKey('');
    }
  }

  return (
    <div className="max-w-4xl mx-auto px-gutter-md py-gutter-md lg:px-gutter-xl lg:py-gutter-xl flex flex-col gap-gutter-md lg:gap-gutter-lg">
      <header className="rv-rise rv-stagger-1 flex flex-col sm:flex-row sm:items-start sm:justify-between gap-gutter-sm lg:gap-gutter-md">
        <div className="flex flex-col gap-gutter-xs max-w-prose">
          <h1 className="font-display font-semibold tracking-[-0.02em] text-headline-lg-mobile lg:text-[40px] lg:leading-[46px] text-on-surface">
            Settings
          </h1>
          <p className="font-body text-body-lg text-on-surface-variant">
            Manage your categories, timezone, currency, smart suggestions, and saved habit memory.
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

      <section aria-labelledby="prefs-heading" className={`rv-rise rv-stagger-2 ${CARD}`}>
        <h2 id="prefs-heading" className="font-headline text-title-lg text-on-card">
          Preferences
        </h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-gutter-sm lg:gap-gutter-md">
          <div className="flex flex-col gap-gutter-xs min-w-0">
            <label htmlFor="setting-timezone" className="font-label text-label-lg text-on-card">
              Timezone
            </label>
            <select
              id="setting-timezone"
              value={timezone ?? ''}
              disabled={!settings || saving}
              onChange={(e) => change({ timezone: e.target.value })}
              className={SELECT}
            >
              {timezones.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
          </div>
          <div className="flex flex-col gap-gutter-xs min-w-0">
            <label htmlFor="setting-currency" className="font-label text-label-lg text-on-card">
              Currency
            </label>
            <select id="setting-currency" disabled className={SELECT}>
              <option>Indian Rupee (₹ INR)</option>
            </select>
          </div>
        </div>
        <div className="flex flex-col gap-gutter-xs pt-gutter-xs">
          <span className="font-label text-label-lg text-on-card">Categories</span>
          <div className="flex flex-wrap items-center gap-gutter-xs lg:gap-gutter-sm">
            {categories.map((category) => (
              <span
                key={category.id}
                className="rounded-full bg-surface-container text-on-surface px-gutter-md py-gutter-xs font-label text-label-sm max-w-full truncate"
              >
                {category.name}
              </span>
            ))}
            <button type="button" onClick={() => setOpenModal('categories')} className={SMALL_PILL}>
              Manage categories and limits
            </button>
          </div>
        </div>
      </section>

      <section aria-labelledby="habits-heading" className={`rv-rise rv-stagger-2 ${CARD}`}>
        <h2 id="habits-heading" className="font-headline text-title-lg text-on-card">
          Smart assistance
        </h2>
        <Toggle
          label="Suggestions"
          hint="Show recurring items like “Chai ₹20” on Dashboard"
          on={Boolean(settings?.suggestionsEnabled && settings?.habitsEnabled)}
          disabled={!settings || saving || !settings.habitsEnabled}
          onChange={(suggestionsEnabled) => change({ suggestionsEnabled })}
          divided
        />
        <Toggle
          label="Remember my habits"
          hint="Learn usual amounts and categories from your entries"
          on={Boolean(settings?.habitsEnabled)}
          disabled={!settings || saving}
          onChange={(habitsEnabled) => change({ habitsEnabled })}
        />
      </section>

      <section aria-labelledby="learned-heading" className={`rv-rise rv-stagger-3 ${CARD}`}>
        <div className="flex flex-col gap-gutter-xs">
          <h2 id="learned-heading" className="font-headline text-title-lg text-on-card">
            What it has learned
          </h2>
          <p className="font-body text-body-md text-on-surface-variant">
            Remove any habit anytime if you no longer want ReceiptVault to use it.
          </p>
        </div>
        <LearnedHabits
          habits={habits}
          busyKey={busyKey}
          onForget={(habit) =>
            changeHabit(
              habit,
              { method: 'DELETE' },
              `Forgot ${habit.merchant}. Its expenses are unchanged.`,
            )
          }
          onAllow={(habit) =>
            changeHabit(
              habit,
              { method: 'PATCH', body: JSON.stringify({ neverSuggest: false }) },
              `${habit.merchant} can be suggested again.`,
            )
          }
        />
      </section>

      <section
        className={`rv-rise rv-stagger-3 lg:hidden ${CARD} !flex-row items-center justify-between`}
      >
        <div className="flex flex-col min-w-0">
          <span className="font-title text-title-sm text-on-card truncate">
            {user?.displayName || 'Your account'}
          </span>
          <span className="font-body text-body-md text-on-surface-variant truncate">
            {user?.email}
          </span>
        </div>
        <button
          type="button"
          onClick={async () => {
            await logout();
            navigate('/signin', { replace: true });
          }}
          className={SMALL_PILL}
        >
          Sign out
        </button>
      </section>

      <section
        aria-labelledby="delete-heading"
        className="rv-rise rv-stagger-3 bg-over-budget-container text-on-over-budget-container border border-over-budget rounded-xl p-gutter-lg flex flex-col sm:flex-row sm:items-center sm:justify-between gap-gutter-md"
      >
        <div className="flex flex-col gap-gutter-xs">
          <h2 id="delete-heading" className="font-headline text-title-md">
            Delete my data
          </h2>
          <p className="font-body text-body-md">
            Permanently erase all expenses, receipt photos, budgets, and learned habits. This cannot
            be undone.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setOpenModal('delete')}
          className="inline-flex items-center justify-center rounded-full bg-over-budget text-on-over-budget px-gutter-lg py-gutter-sm font-label text-label-lg shrink-0 hover:opacity-90 min-h-[44px] lg:min-h-0"
        >
          Delete my data
        </button>
      </section>

      {openModal === 'categories' && (
        <CategoriesModal
          month={todayIn(timezone).slice(0, 7)}
          onClose={closeModal}
          onSaved={reloadCategories}
        />
      )}
      {openModal === 'delete' && (
        <DeleteDataModal
          onClose={closeModal}
          onDeleted={() => {
            endSession();
            // A full load leaves nothing of the old account in memory
            window.location.replace('/');
          }}
        />
      )}
    </div>
  );
}
