const COLUMNS = [
  ['date', (e) => e.expenseDate],
  ['time', (e) => e.expenseTime],
  ['merchant', (e) => e.merchant],
  ['category', (e) => e.category?.name],
  ['amount', (e) => e.amount],
  ['currency', (e) => e.currency],
  ['status', (e) => e.status],
  ['note', (e) => e.note],
  ['has_receipt', (e) => (e.hasProof ? 'yes' : 'no')],
];

/** Spreadsheets run cells that start like a formula, so those get a leading apostrophe. */
function toCell(value) {
  const text = String(value ?? '');
  const safe = /^[=+\-@\t\r]/.test(text) ? `'${text}` : text;
  return /[",\r\n]/.test(safe) ? `"${safe.replaceAll('"', '""')}"` : safe;
}

/** The byte order mark lets Excel read Indian scripts correctly. */
export function buildCsv(expenses) {
  const lines = [
    COLUMNS.map(([name]) => name),
    ...expenses.map((expense) => COLUMNS.map(([, read]) => toCell(read(expense)))),
  ];
  return `\uFEFF${lines.map((cells) => cells.join(',')).join('\r\n')}\r\n`;
}
