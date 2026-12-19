import { useCallback, useEffect, useState } from 'react';
import { apiFetch, mapClientError } from '../lib/api.js';
import { formatMonthLabel } from '../lib/format.js';
import Modal, { FormError } from './Modal.jsx';

const FIELD =
  'min-w-0 rounded-lg border border-outline bg-surface px-gutter-sm py-gutter-xs text-base text-on-surface min-h-[44px]';

/** "7000.00" is shown as "7000", so an untouched field compares equal to what was loaded. */
const toInput = (limit) => (limit ? limit.replace(/\.00$/, '') : '');

async function loadRows(month) {
  const [cats, budgets] = await Promise.all([
    apiFetch('/categories'),
    apiFetch(`/budgets?month=${month}`),
  ]);
  return cats.categories.map((category) => {
    const budget = budgets.budgets.find((b) => b.categoryId === category.id);
    const limit = toInput(budget?.limit);
    return {
      id: category.id,
      budgetId: budget?.id,
      name: category.name,
      limit,
      saved: { name: category.name, limit },
    };
  });
}

async function saveRow(row, month) {
  const name = row.name.trim();
  if (name !== row.saved.name) {
    await apiFetch(`/categories/${row.id}`, { method: 'PATCH', body: JSON.stringify({ name }) });
  }
  if (row.limit === row.saved.limit) return;
  if (row.limit) {
    await apiFetch('/budgets', {
      method: 'PUT',
      body: JSON.stringify({ categoryId: row.id, month, limit: row.limit }),
    });
  } else {
    await apiFetch(`/budgets/${row.budgetId}`, { method: 'DELETE' });
  }
}

function CategoryRow({ row, onChange, onDelete, busy }) {
  const [asking, setAsking] = useState(false);
  if (asking) {
    return (
      <li className="py-gutter-sm flex flex-wrap items-center gap-gutter-sm">
        <span className="font-body text-body-md text-on-card">
          Delete {row.saved.name}? Its expenses stay and become Uncategorized.
        </span>
        <button
          type="button"
          disabled={busy}
          onClick={() => onDelete(row)}
          className="rounded-full bg-over-budget text-on-over-budget px-gutter-md py-gutter-xs font-label text-label-lg min-h-[44px] hover:opacity-90 disabled:opacity-60"
        >
          Yes, delete
        </button>
        <button
          type="button"
          onClick={() => setAsking(false)}
          className="rounded-full border border-outline px-gutter-md py-gutter-xs font-label text-label-lg min-h-[44px] hover:bg-surface-container"
        >
          Keep it
        </button>
      </li>
    );
  }
  return (
    <li className="py-gutter-sm flex items-center gap-gutter-sm">
      <input
        type="text"
        aria-label={`Name of ${row.saved.name}`}
        value={row.name}
        maxLength={50}
        onChange={(e) => onChange(row.id, { name: e.target.value })}
        className={`${FIELD} flex-1`}
      />
      <input
        type="number"
        inputMode="decimal"
        min="0.01"
        step="0.01"
        aria-label={`Monthly limit for ${row.saved.name}`}
        placeholder="No limit"
        value={row.limit}
        onChange={(e) => onChange(row.id, { limit: e.target.value })}
        className={`${FIELD} w-28`}
      />
      <button
        type="button"
        aria-label={`Delete ${row.saved.name}`}
        onClick={() => setAsking(true)}
        className="inline-flex items-center justify-center rounded-full border border-outline-variant w-11 h-11 shrink-0 hover:bg-surface-container"
      >
        <span className="material-symbols-outlined text-title-sm" aria-hidden="true">
          delete
        </span>
      </button>
    </li>
  );
}

/** Category names and their limits for one month. */
export default function CategoriesModal({ month, onClose, onSaved }) {
  const [rows, setRows] = useState(null);
  const [newName, setNewName] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    try {
      setRows(await loadRows(month));
    } catch (err) {
      setError(mapClientError(err));
    }
  }, [month]);

  useEffect(() => {
    load();
  }, [load]);

  /** Runs one change, then reports back. `rows` keep unsaved edits when something fails. */
  async function run(work) {
    setBusy(true);
    setError('');
    try {
      await work();
    } catch (err) {
      setError(mapClientError(err));
    } finally {
      setBusy(false);
    }
  }

  const handleAdd = () =>
    run(async () => {
      const { category } = await apiFetch('/categories', {
        method: 'POST',
        body: JSON.stringify({ name: newName.trim() }),
      });
      setRows((prev) => [
        ...prev,
        {
          id: category.id,
          name: category.name,
          limit: '',
          saved: { name: category.name, limit: '' },
        },
      ]);
      setNewName('');
      onSaved();
    });

  const handleDelete = (row) =>
    run(async () => {
      await apiFetch(`/categories/${row.id}`, { method: 'DELETE' });
      setRows((prev) => prev.filter((other) => other.id !== row.id));
      onSaved();
    });

  function handleSubmit(e) {
    e.preventDefault();
    if (rows.some((row) => !row.name.trim())) {
      setError('Every category needs a name.');
      return;
    }
    if (rows.some((row) => row.limit && !(Number(row.limit) > 0))) {
      setError('A limit must be above zero. Leave it empty for no limit.');
      return;
    }
    run(async () => {
      for (const row of rows) await saveRow(row, month);
      onSaved();
      onClose();
    });
  }

  return (
    <Modal
      title="Categories and limits"
      subtitle={`Limits are for ${formatMonthLabel(month)}, in rupees.`}
      size="max-w-lg"
      onClose={onClose}
    >
      <FormError>{error}</FormError>
      {!rows && !error && (
        <div role="status" aria-busy="true" aria-label="Loading categories" className="flex flex-col gap-gutter-sm">
          {[1, 2, 3].map((n) => (
            <div key={n} className="h-11 rounded-lg bg-surface-container animate-pulse" />
          ))}
        </div>
      )}
      {rows && (
        <form onSubmit={handleSubmit} noValidate className="flex flex-col gap-gutter-md">
          <ul className="flex flex-col divide-y divide-outline-variant">
            {rows.map((row) => (
              <CategoryRow
                key={row.id}
                row={row}
                busy={busy}
                onDelete={handleDelete}
                onChange={(id, changes) =>
                  setRows((prev) => prev.map((r) => (r.id === id ? { ...r, ...changes } : r)))
                }
              />
            ))}
          </ul>
          <div className="flex items-center gap-gutter-sm">
            <input
              type="text"
              aria-label="New category name"
              placeholder="New category"
              value={newName}
              maxLength={50}
              onChange={(e) => setNewName(e.target.value)}
              onKeyDown={(e) => {
                if (e.key !== 'Enter') return;
                e.preventDefault();
                if (newName.trim()) handleAdd();
              }}
              className={`${FIELD} flex-1`}
            />
            <button
              type="button"
              disabled={busy || !newName.trim()}
              onClick={handleAdd}
              className="rounded-full border border-outline px-gutter-md py-gutter-xs font-label text-label-lg min-h-[44px] hover:bg-surface-container disabled:opacity-60"
            >
              Add
            </button>
          </div>
          <div className="flex justify-end">
            <button
              type="submit"
              disabled={busy}
              className="rounded-full bg-lime-accent text-on-lime-accent px-gutter-lg py-gutter-sm font-label text-label-lg min-h-[44px] hover:bg-lime-hover disabled:opacity-60"
            >
              {busy ? 'Saving...' : 'Save changes'}
            </button>
          </div>
        </form>
      )}
    </Modal>
  );
}
