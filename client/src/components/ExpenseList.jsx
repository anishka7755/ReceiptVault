import { formatFullDate, formatINR, formatShortDate, getCategoryIcon } from '../lib/format.js';

const escapeRegExp = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

function Highlight({ text, words }) {
  if (!words.length) return text;
  const longestFirst = [...words].sort((a, b) => b.length - a.length).map(escapeRegExp);
  // With one capture group, split() puts every match at an odd position.
  return text.split(new RegExp(`(${longestFirst.join('|')})`, 'gi')).map((part, i) =>
    i % 2 === 1 ? (
      <mark key={i} className="bg-lime-accent/60 text-inherit rounded-sm">
        {part}
      </mark>
    ) : (
      part
    ),
  );
}

const BADGES = {
  NEEDS_REVIEW: ['Needs review', 'bg-review-badge text-on-review-badge'],
  DUPLICATE_FLAGGED: ['Duplicate', 'bg-review-badge text-on-review-badge'],
};

function StatusBadge({ expense }) {
  const [label, colors] = BADGES[expense.status] ?? [
    'Logged',
    expense.hasProof
      ? 'bg-success-container text-on-success-container'
      : 'bg-surface-container text-on-surface-variant',
  ];
  return (
    <span
      className={`inline-flex items-center rounded-full ${colors} px-gutter-sm py-gutter-xs font-label text-label-sm whitespace-nowrap`}
    >
      {label}
    </span>
  );
}

/** The year is shown only when it is not the current one. */
function displayDate(isoDate, today) {
  if (!isoDate) return 'No date';
  return isoDate.slice(0, 4) === today.slice(0, 4)
    ? formatShortDate(isoDate)
    : formatFullDate(isoDate);
}

function displayFields(expense, today, { words, amounts }) {
  const name = expense.merchant || 'No shop name';
  const category = expense.category?.name || 'Uncategorized';
  const note = expense.note || '';
  const contains = (text) => words.some((w) => text.toLowerCase().includes(w.toLowerCase()));
  const amount = expense.amount ? formatINR(expense.amount) : '—';
  return {
    name: expense.merchant ? <Highlight text={name} words={words} /> : name,
    category: expense.category ? <Highlight text={category} words={words} /> : category,
    date: displayDate(expense.expenseDate, today),
    // Show why an entry was found when the match is only in its note.
    note:
      contains(note) &&
      !contains(expense.merchant || '') &&
      !contains(expense.category?.name || '') ? (
        <Highlight text={note} words={words} />
      ) : null,
    amount: amounts.includes(expense.amount) ? (
      <mark className="bg-lime-accent/60 text-inherit rounded-sm">{amount}</mark>
    ) : (
      amount
    ),
  };
}

function MobileCard({ expense, fields, onOpen }) {
  return (
    <li className="relative p-gutter-md flex gap-[12px]">
      <span className="inline-flex items-center justify-center w-10 h-10 rounded-full bg-surface-container text-primary shrink-0">
        <span className="material-symbols-outlined text-[20px]" aria-hidden="true">
          {getCategoryIcon(expense.category?.name ?? 'Uncategorized')}
        </span>
      </span>
      <div className="flex-1 min-w-0 flex flex-col">
        <div className="flex items-center justify-between gap-gutter-sm">
          <span className="font-title text-title-sm text-on-card min-w-0 [overflow-wrap:anywhere]">
            {fields.name}
          </span>
          {/* The whole card opens the entry; View proof below sits on top of it */}
          <button
            type="button"
            aria-label={`Open ${expense.merchant || 'expense'}`}
            onClick={() => onOpen(expense)}
            className="no-press absolute inset-0 w-full"
          />
          <span className="font-title text-title-sm text-on-card tabular-nums shrink-0">
            {fields.amount}
          </span>
        </div>
        {fields.note && (
          <span className="font-body text-[13px] leading-[18px] text-on-surface-variant [overflow-wrap:anywhere]">
            {fields.note}
          </span>
        )}
        <div className="flex flex-wrap items-center justify-between gap-x-gutter-sm">
          <span className="font-body text-[13px] leading-[18px] text-on-surface-variant min-w-0 [overflow-wrap:anywhere]">
            {fields.category} &middot; {fields.date}
          </span>
          <div className="flex items-center gap-gutter-sm ml-auto">
            <StatusBadge expense={expense} />
            {expense.hasProof && (
              <button
                type="button"
                onClick={() => onOpen(expense)}
                className="relative rv-open-proof font-label text-label-sm text-primary underline underline-offset-4 min-h-[44px]"
              >
                View proof
              </button>
            )}
          </div>
        </div>
      </div>
    </li>
  );
}

function SortHeader({ label, column, sort, onSort, alignRight = false }) {
  const [activeColumn, order] = sort.split('-');
  const active = activeColumn === column;
  const nextOrder = active && order === 'desc' ? 'asc' : 'desc';
  return (
    <th
      scope="col"
      aria-sort={active ? (order === 'desc' ? 'descending' : 'ascending') : 'none'}
      className={`px-gutter-sm xl:px-gutter-lg py-gutter-md font-label text-label-lg text-on-surface ${alignRight ? 'text-right' : ''}`}
    >
      <button
        type="button"
        onClick={() => onSort(`${column}-${nextOrder}`)}
        title={`Sort by ${label.toLowerCase()}`}
        className="inline-flex items-center gap-gutter-xs hover:underline underline-offset-4"
      >
        {label}
        {active && (
          <span className="material-symbols-outlined text-title-sm" aria-hidden="true">
            {order === 'desc' ? 'arrow_downward' : 'arrow_upward'}
          </span>
        )}
      </button>
    </th>
  );
}

const CELL = 'px-gutter-sm xl:px-gutter-lg py-gutter-md';
const CELL_TEXT = `${CELL} font-body text-body-md text-on-surface-variant`;

/** Cards below the lg breakpoint, table from lg up. */
export default function ExpenseList({ items, today, highlights, sort, onSort, onOpen }) {
  const rows = items.map((expense) => ({
    expense,
    fields: displayFields(expense, today, highlights),
  }));

  return (
    <>
      <ul className="lg:hidden divide-y divide-outline-variant">
        {rows.map(({ expense, fields }) => (
          <MobileCard key={expense.id} expense={expense} fields={fields} onOpen={onOpen} />
        ))}
      </ul>
      <div className="hidden lg:block overflow-x-auto">
        <table className="w-full text-left border-collapse">
          <thead>
            <tr className="border-b border-outline-variant bg-surface-container">
              <SortHeader label="Date" column="date" sort={sort} onSort={onSort} />
              {['Merchant', 'Category', 'Status', 'Receipt'].map((label) => (
                <th
                  key={label}
                  scope="col"
                  className="px-gutter-sm xl:px-gutter-lg py-gutter-md font-label text-label-lg text-on-surface"
                >
                  {label}
                </th>
              ))}
              <SortHeader label="Amount" column="amount" sort={sort} onSort={onSort} alignRight />
            </tr>
          </thead>
          <tbody className="divide-y divide-outline-variant">
            {rows.map(({ expense, fields }) => (
              <tr key={expense.id} className="hover:bg-surface-container">
                <td className={`${CELL_TEXT} tabular-nums whitespace-nowrap`}>{fields.date}</td>
                <td
                  className={`${CELL} font-title text-title-sm text-on-card [overflow-wrap:anywhere]`}
                >
                  <button
                    type="button"
                    title="Open this expense"
                    onClick={() => onOpen(expense)}
                    className="text-left hover:underline underline-offset-4"
                  >
                    {fields.name}
                  </button>
                  {fields.note && (
                    <span className="block font-body text-[13px] leading-[18px] text-on-surface-variant">
                      {fields.note}
                    </span>
                  )}
                </td>
                <td className={CELL_TEXT}>{fields.category}</td>
                <td className={CELL}>
                  <StatusBadge expense={expense} />
                </td>
                {expense.hasProof ? (
                  <td className={CELL}>
                    <button
                      type="button"
                      onClick={() => onOpen(expense)}
                      className="rv-open-proof font-label text-label-lg text-primary underline underline-offset-4 whitespace-nowrap"
                    >
                      View proof
                    </button>
                  </td>
                ) : (
                  <td className={CELL_TEXT}>None</td>
                )}
                <td
                  className={`${CELL} font-title text-title-sm text-on-card text-right tabular-nums whitespace-nowrap`}
                >
                  {fields.amount}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
