import { useState } from 'react';
import { formatINR } from '../lib/format.js';

const CHIP =
  'inline-flex items-center justify-center rounded-full px-gutter-md py-gutter-xs font-label text-label-lg min-h-[44px] disabled:opacity-60';
const OUTLINE = `${CHIP} bg-surface-container-lowest text-on-card border border-outline hover:bg-surface-container`;

/** One date question for several expenses from the same message. */
export default function SharedDateQuestion({ question, expenses, resolvedState, busy, onAnswer, onLater }) {
  const [date, setDate] = useState('');
  return (
    <div className="rv-msg self-start max-w-[min(28rem,100%)] bg-surface text-on-surface border border-outline-variant rounded-xl p-gutter-md flex flex-col gap-gutter-sm">
      <p className="font-title text-title-sm text-on-surface">{question.message}</p>
      <ul className="font-body text-body-md text-on-surface-variant [overflow-wrap:anywhere]">
        {expenses.map((expense) => (
          <li key={expense.id}>
            {[expense.amount && formatINR(expense.amount), expense.merchant, expense.category?.name]
              .filter(Boolean)
              .join(' · ')}
          </li>
        ))}
      </ul>
      {resolvedState ? (
        <p className="font-body text-body-md text-on-surface-variant">
          {resolvedState === 'later' ? 'Saved in Review for later.' : 'Answered.'}
        </p>
      ) : (
        <>
          <div className="flex flex-wrap items-center gap-gutter-sm">
            {question.chips
              .filter((chip) => chip.value !== 'later')
              .map((chip, index) => (
                <button
                  key={chip.value}
                  type="button"
                  disabled={busy}
                  onClick={() => onAnswer(chip.value)}
                  className={
                    index === 0 ? `${CHIP} bg-lime-accent text-on-lime-accent hover:bg-lime-hover` : OUTLINE
                  }
                >
                  {chip.label}
                </button>
              ))}
            <button type="button" disabled={busy} onClick={onLater} className={OUTLINE}>
              Decide later
            </button>
          </div>
          <div className="flex items-center gap-gutter-xs pt-gutter-xs">
            <input
              type="date"
              aria-label="Enter date for all"
              value={date}
              onChange={(e) => setDate(e.target.value)}
              className="flex-1 min-w-0 w-full rounded-full border border-outline bg-surface px-gutter-md py-gutter-xs text-base text-on-surface min-h-[44px]"
            />
            <button
              type="button"
              disabled={busy || !date}
              onClick={() => onAnswer(date)}
              className={`${CHIP} bg-sidebar text-on-sidebar hover:opacity-90`}
            >
              Reply
            </button>
          </div>
        </>
      )}
    </div>
  );
}
