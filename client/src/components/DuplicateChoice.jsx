import { useState } from 'react';
import { formatFullDate, formatINR, formatMoment } from '../lib/format.js';

function Comparison({ expense, earlier, timezone }) {
  const added = (entry) => (entry.loggedAt ? formatMoment(entry.loggedAt, timezone) : 'Just now');
  const rows = [
    ['Amount', (e) => (e.amount ? formatINR(e.amount) : 'Not given')],
    ['Place', (e) => e.merchant || 'Not given'],
    ['Date', (e) => (e.expenseDate ? formatFullDate(e.expenseDate) : 'Not given')],
    ['Receipt', (e) => (e.hasProof ? 'Yes' : 'No')],
    ['Added', added],
  ];
  return (
    <table className="w-full table-fixed text-left border-collapse font-body text-body-md">
      <thead>
        <tr className="font-label text-label-lg text-on-card">
          <td className="w-[74px]" />
          <th scope="col" className="py-gutter-xs pr-gutter-sm">
            Earlier one
          </th>
          <th scope="col" className="py-gutter-xs">
            This new one
          </th>
        </tr>
      </thead>
      <tbody className="divide-y divide-outline-variant border-t border-outline-variant">
        {rows.map(([label, read]) => (
          <tr key={label} className="align-top">
            <th
              scope="row"
              className="py-gutter-xs pr-gutter-sm font-normal text-on-surface-variant"
            >
              {label}
            </th>
            {[earlier, expense].map((entry, i) => (
              <td
                key={i}
                className="py-gutter-xs pr-gutter-sm text-on-card tabular-nums [overflow-wrap:anywhere]"
              >
                {read(entry)}
              </td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function Option({ icon, title, detail, disabled, onClick }) {
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onClick}
      className="flex items-center gap-[12px] w-full text-left rounded-lg border border-outline bg-surface-container-lowest text-on-card px-[12px] py-[10px] min-h-[56px] hover:border-primary hover:bg-surface disabled:opacity-60"
    >
      <span
        className="material-symbols-outlined text-[22px] text-primary shrink-0"
        aria-hidden="true"
      >
        {icon}
      </span>
      <span className="flex flex-col min-w-0">
        <span className="font-label text-label-lg">{title}</span>
        <span className="font-body text-body-md text-on-surface-variant">{detail}</span>
      </span>
    </button>
  );
}

function Confirm({ question, yes, busy, onYes, onNo }) {
  return (
    <div className="flex flex-col gap-gutter-sm">
      <p className="font-body text-body-lg text-on-card">{question}</p>
      <div className="flex flex-wrap gap-gutter-sm">
        <button
          type="button"
          disabled={busy}
          onClick={onYes}
          className="inline-flex items-center justify-center rounded-full bg-over-budget text-on-over-budget px-gutter-lg py-gutter-sm font-label text-label-lg hover:opacity-90 disabled:opacity-60 min-h-[44px]"
        >
          {yes}
        </button>
        <button
          type="button"
          disabled={busy}
          onClick={onNo}
          className="inline-flex items-center justify-center rounded-full border border-outline px-gutter-lg py-gutter-sm font-label text-label-lg hover:bg-surface-container min-h-[44px]"
        >
          Go back
        </button>
      </div>
    </div>
  );
}

/**
 * Everything the user can do about a suspected duplicate, with both entries side by side.
 * onChoose receives 'keep_both', 'discard' (keep the earlier one) or 'keep_new'.
 */
export default function DuplicateChoice({
  expense,
  earlier,
  timezone,
  busy,
  onChoose,
  onViewEarlier,
}) {
  const [asking, setAsking] = useState(null); // null | 'discard' | 'keep_new'

  if (asking) {
    const isNew = asking === 'discard';
    const entry = isNew ? expense : earlier;
    const name = [entry.amount && formatINR(entry.amount), entry.merchant && `at ${entry.merchant}`]
      .filter(Boolean)
      .join(' ');
    return (
      <Confirm
        question={`Remove the ${isNew ? 'new' : 'earlier'} entry${name ? `, ${name}` : ''}?`}
        yes={isNew ? 'Yes, remove the new one' : 'Yes, remove the earlier one'}
        busy={busy}
        onYes={() => onChoose(asking)}
        onNo={() => setAsking(null)}
      />
    );
  }

  if (!earlier) {
    return (
      <div className="w-full max-w-xl flex flex-col gap-gutter-sm">
        <Option
          icon="check"
          title="Keep it"
          detail="The earlier entry is gone, so this is the only one."
          disabled={busy}
          onClick={() => onChoose('keep_both')}
        />
        <Option
          icon="delete"
          title="Remove it"
          detail="It was never a real payment."
          disabled={busy}
          onClick={() => setAsking('discard')}
        />
      </div>
    );
  }

  const canReplace = Boolean(expense.amount && expense.expenseDate);
  return (
    <div className="w-full max-w-xl flex flex-col gap-gutter-md">
      <Comparison expense={expense} earlier={earlier} timezone={timezone} />
      <button
        type="button"
        onClick={onViewEarlier}
        className="self-start inline-flex items-center font-label text-label-lg text-primary underline underline-offset-4 min-h-[44px] -my-gutter-sm"
      >
        View the earlier entry
      </button>
      <div role="group" aria-label="Did you pay twice?" className="flex flex-col gap-gutter-sm">
        <p className="font-title text-title-sm text-on-card">Did you pay twice?</p>
        <Option
          icon="content_copy"
          title="Yes, I paid again"
          detail="Keep both entries."
          disabled={busy}
          onClick={() => onChoose('keep_both')}
        />
        <Option
          icon="undo"
          title="No, keep the earlier one"
          detail="Remove this new entry."
          disabled={busy}
          onClick={() => setAsking('discard')}
        />
        {canReplace && (
          <Option
            icon="check"
            title="No, keep this new one"
            detail={
              earlier.hasProof && !expense.hasProof
                ? 'Remove the earlier entry. Its receipt moves here.'
                : 'Remove the earlier entry.'
            }
            disabled={busy}
            onClick={() => setAsking('keep_new')}
          />
        )}
      </div>
      <p className="font-body text-body-md text-on-surface-variant">
        Until you choose, only the earlier one counts in your totals.
      </p>
    </div>
  );
}
