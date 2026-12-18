import { useState } from 'react';
import { ApiError, apiFetch, mapClientError } from '../lib/api.js';
import Modal, { FormError } from './Modal.jsx';

const FIELD =
  'w-full rounded-lg border border-outline bg-surface px-gutter-md py-gutter-sm text-base text-on-surface min-h-[44px]';

export default function DeleteDataModal({ onClose, onDeleted }) {
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');

  async function handleSubmit(e) {
    e.preventDefault();
    setPending(true);
    setError('');
    try {
      await apiFetch('/me', { method: 'DELETE', body: JSON.stringify({ password, confirm }) });
      onDeleted();
    } catch (err) {
      // 502 here means photos could not be deleted, and the server explains it
      setError(err instanceof ApiError && err.status === 502 ? err.message : mapClientError(err));
      setPending(false);
    }
  }

  return (
    <Modal title="Delete my data" onClose={onClose}>
      <p className="font-body text-body-md text-on-surface-variant">
        This erases every expense, receipt photo, budget and learned habit, and closes your account.
        It cannot be undone. You can download a CSV from All expenses first.
      </p>
      <FormError>{error}</FormError>
      <form onSubmit={handleSubmit} className="flex flex-col gap-gutter-md">
        <div className="flex flex-col gap-gutter-xs">
          <label htmlFor="delete-password" className="font-label text-label-lg text-on-card">
            Your password
          </label>
          <input
            id="delete-password"
            type="password"
            autoComplete="current-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            className={FIELD}
          />
        </div>
        <div className="flex flex-col gap-gutter-xs">
          <label htmlFor="delete-confirm" className="font-label text-label-lg text-on-card">
            Type DELETE to confirm
          </label>
          <input
            id="delete-confirm"
            type="text"
            autoComplete="off"
            autoCapitalize="characters"
            value={confirm}
            onChange={(e) => setConfirm(e.target.value)}
            className={FIELD}
          />
        </div>
        <div className="flex flex-wrap justify-end gap-gutter-sm">
          <button
            type="button"
            onClick={onClose}
            className="rounded-full bg-surface-container-lowest text-on-card border border-outline px-gutter-lg py-gutter-sm font-label text-label-lg min-h-[44px] hover:bg-surface-container"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={pending || !password || confirm !== 'DELETE'}
            className="rounded-full bg-over-budget text-on-over-budget px-gutter-lg py-gutter-sm font-label text-label-lg min-h-[44px] hover:opacity-90 disabled:opacity-60"
          >
            {pending ? 'Deleting...' : 'Delete everything'}
          </button>
        </div>
      </form>
    </Modal>
  );
}
