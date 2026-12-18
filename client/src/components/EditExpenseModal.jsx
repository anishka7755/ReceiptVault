import { useState } from 'react';
import { apiFetch, mapClientError } from '../lib/api.js';
import Modal, { FormError } from './Modal.jsx';

const FIELD =
  'w-full rounded-lg border border-outline bg-surface px-gutter-md py-gutter-sm text-base text-on-surface min-h-[44px]';

const TITLES = { LOGGED: 'Change expense', NEEDS_REVIEW: 'Fix expense', DUPLICATE_FLAGGED: 'Keep both' };

function Field({ id, label, children }) {
  return (
    <div className="flex flex-col gap-gutter-xs">
      <label htmlFor={id} className="font-label text-label-lg text-on-card">
        {label}
      </label>
      {children}
    </div>
  );
}

/** Edits a logged entry, or fixes and logs one that is waiting in Review. */
export default function EditExpenseModal({ expense, categories, today, onClose, onSaved, onDuplicate }) {
  const isLogged = expense.status === 'LOGGED';
  const [values, setValues] = useState({
    amount: expense.amount ?? '',
    merchant: expense.merchant ?? '',
    categoryId: expense.category?.id ?? '',
    expenseDate: expense.expenseDate ?? (isLogged ? '' : (today ?? '')),
    note: expense.note ?? '',
  });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const bind = (name) => ({
    id: `edit-${name}`,
    value: values[name],
    onChange: (e) => setValues((prev) => ({ ...prev, [name]: e.target.value })),
  });

  async function handleSubmit(e) {
    e.preventDefault();
    setError('');
    if (!(Number(values.amount) > 0)) {
      setError('Enter a valid amount greater than 0.');
      return;
    }
    if (!values.expenseDate) {
      setError('Choose a date.');
      return;
    }

    const fields = {
      amount: String(values.amount),
      merchant: values.merchant.trim() || null,
      expenseDate: values.expenseDate,
      note: values.note.trim() || null,
    };
    // An untouched category must not be recorded as the user's own choice.
    if (values.categoryId !== (expense.category?.id ?? '')) {
      fields.categoryId = values.categoryId || null;
    }

    setSaving(true);
    try {
      const res = isLogged
        ? await apiFetch(`/expenses/${expense.id}`, {
            method: 'PATCH',
            body: JSON.stringify(fields),
          })
        : await apiFetch(`/expenses/${expense.id}/resolve`, {
            method: 'POST',
            body: JSON.stringify({
              action: expense.status === 'DUPLICATE_FLAGGED' ? 'keep_both' : 'log',
              fields: {
                ...fields,
                ...(expense.reviewReasons?.includes('NOT_A_RECEIPT') && { confirmReceipt: true }),
              },
            }),
          });
      onSaved(res.expense);
    } catch (err) {
      if (err.fields?.duplicateOf && onDuplicate) {
        onDuplicate({
          message: err.message,
          duplicateOf: err.fields.duplicateOf,
          expense: {
            ...expense,
            ...fields,
            status: 'DUPLICATE_FLAGGED',
            reviewReason: 'NEAR_DUPLICATE',
            reviewReasons: ['NEAR_DUPLICATE'],
          },
        });
        return;
      }
      setError(mapClientError(err));
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal title={TITLES[expense.status] ?? 'Fix expense'} onClose={onClose}>
      <FormError>{error}</FormError>
      <form onSubmit={handleSubmit} noValidate className="flex flex-col gap-gutter-md">
        <Field id="edit-amount" label="Amount (INR)">
          <input {...bind('amount')} type="number" inputMode="decimal" step="0.01" min="0.01" className={FIELD} />
        </Field>
        <Field id="edit-merchant" label="Place or merchant">
          <input {...bind('merchant')} type="text" maxLength={120} placeholder="e.g. Tiffin House" className={FIELD} />
        </Field>
        <Field id="edit-categoryId" label="Category">
          <select {...bind('categoryId')} className={FIELD}>
            <option value="">Uncategorized</option>
            {categories.map((cat) => (
              <option key={cat.id} value={cat.id}>
                {cat.name}
              </option>
            ))}
          </select>
        </Field>
        <Field id="edit-expenseDate" label="Date">
          <input {...bind('expenseDate')} type="date" className={FIELD} />
        </Field>
        <Field id="edit-note" label="Note">
          <input {...bind('note')} type="text" maxLength={1000} className={FIELD} />
        </Field>
        <div className="flex flex-wrap justify-end gap-gutter-sm pt-gutter-xs">
          <button
            type="button"
            onClick={onClose}
            className="rounded-full bg-surface-container-lowest text-on-card border border-outline px-gutter-lg py-gutter-sm font-label text-label-lg min-h-[44px] hover:bg-surface-container"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={saving}
            className="rounded-full bg-lime-accent text-on-lime-accent px-gutter-lg py-gutter-sm font-label text-label-lg min-h-[44px] hover:bg-lime-hover disabled:opacity-60"
          >
            {saving ? 'Saving...' : 'Save changes'}
          </button>
        </div>
      </form>
    </Modal>
  );
}
