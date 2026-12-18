import { describe, expect, it } from 'vitest';
import { parseSearchQuery } from '../src/rules/searchQuery.js';

const TODAY = '2026-11-26'; // Thursday
const categories = [
  { id: 'cat-food', name: 'Food' },
  { id: 'cat-out', name: 'Eating Out' },
];
const parse = (q, today = TODAY) => parseSearchQuery(q, { today, categories });

describe('C08 search query rules (SEARCH.md table)', () => {
  it('treats unknown words as text', () => {
    expect(parse('tiffin')).toEqual([
      { kind: 'text', text: 'tiffin', value: 'tiffin', quoted: false },
    ]);
    expect(parse('')).toEqual([]);
    expect(parse('   ')).toEqual([]);
  });

  it('recognises category names, including several words', () => {
    expect(parse('food')).toEqual([
      { kind: 'category', label: 'Food', categoryId: 'cat-food', word: 'food', text: 'food' },
    ]);
    expect(parse('Eating  out chai')).toMatchObject([
      { kind: 'category', label: 'Eating Out', text: 'Eating  out' },
      { kind: 'text', value: 'chai' },
    ]);
  });

  it.each([
    ['450', '450', '₹450'],
    ['₹450', '450', '₹450'],
    ['1,250', '1250', '₹1,250'],
    ['1250000.50', '1250000.50', '₹12,50,000.50'],
  ])('reads %s as an exact amount', (typed, value, label) => {
    expect(parse(typed)).toMatchObject([{ kind: 'amount', op: 'eq', value, label }]);
  });

  it('also looks for the digits of an amount with and without commas', () => {
    expect(parse('1,250')[0].digits).toEqual(['1,250', '1250']);
    expect(parse('1250')[0].digits).toEqual(['1250', '1,250']);
  });

  it.each([
    ['over 500', 'gt', 'Over ₹500'],
    ['>500', 'gt', 'Over ₹500'],
    ['> 500', 'gt', 'Over ₹500'],
    ['above ₹500', 'gt', 'Over ₹500'],
    ['under 200', 'lt', 'Under ₹200'],
    ['<200', 'lt', 'Under ₹200'],
    ['below 200', 'lt', 'Under ₹200'],
  ])('reads %s as a limit', (typed, op, label) => {
    expect(parse(typed)).toMatchObject([{ kind: 'amount', op, label, text: typed }]);
  });

  it.each(['100-300', '100 - 300', '₹100-₹300', 'between 100 and 300', '300-100'])(
    'reads %s as an inclusive range',
    (typed) => {
      expect(parse(typed)).toMatchObject([
        { kind: 'amount', op: 'between', min: '100', max: '300', label: '₹100 to ₹300' },
      ]);
    },
  );

  it.each([
    ['today', '2026-11-26', '2026-11-26'],
    ['yesterday', '2026-11-25', '2026-11-25'],
    ['this week', '2026-11-23', '2026-11-29'],
    ['last week', '2026-11-16', '2026-11-22'],
    ['this month', '2026-11-01', '2026-11-30'],
    ['last month', '2026-10-01', '2026-10-31'],
    ['november', '2026-11-01', '2026-11-30'],
    ['december', '2025-12-01', '2025-12-31'],
    ['nov 2026', '2026-11-01', '2026-11-30'],
    ['Feb 2024', '2024-02-01', '2024-02-29'],
    ['26 nov', '2026-11-26', '2026-11-26'],
    ['27 nov', '2025-11-27', '2025-11-27'],
    ['26/11', '2026-11-26', '2026-11-26'],
    ['5/3', '2026-03-05', '2026-03-05'],
    ['26/11/2025', '2025-11-26', '2025-11-26'],
    ['26/11/25', '2025-11-26', '2025-11-26'],
    ['29 feb', '2024-02-29', '2024-02-29'],
  ])('reads %s as dates', (typed, from, to) => {
    expect(parse(typed)).toMatchObject([{ kind: 'date', from, to, text: typed }]);
  });

  it('starts the week on Monday, on Sundays and across a new year', () => {
    expect(parse('this week', '2026-11-29')[0]).toMatchObject({ from: '2026-11-23' });
    expect(parse('last month', '2027-01-03')[0]).toMatchObject({
      from: '2026-12-01',
      to: '2026-12-31',
    });
  });

  it('keeps impossible dates as plain text', () => {
    for (const typed of ['31/02', '26/13', '0/5']) {
      expect(parse(typed)).toMatchObject([{ kind: 'text', value: typed }]);
    }
  });

  it.each([
    ['with receipt', 'proof', true, 'With receipt'],
    ['no receipt', 'proof', false, 'No receipt'],
    ['review', 'status', 'NEEDS_REVIEW', 'Needs review'],
    ['duplicate', 'status', 'DUPLICATE_FLAGGED', 'Duplicate'],
  ])('reads %s', (typed, kind, value, label) => {
    expect(parse(typed)).toEqual([{ kind, value, label, text: typed }]);
  });

  it('keeps quoted text literal, even when the closing quote is missing', () => {
    expect(parse('"last week" food')).toMatchObject([
      { kind: 'text', value: 'last week', quoted: true, text: '"last week"' },
      { kind: 'category' },
    ]);
    expect(parse('"over 500')).toMatchObject([{ kind: 'text', value: 'over 500', quoted: true }]);
    expect(parse('""')).toEqual([]);
  });

  it('combines parts in typed order', () => {
    expect(parse('Food chai over 500 last month with receipt').map((i) => [i.kind, i.text])).toEqual([
      ['category', 'Food'],
      ['text', 'chai'],
      ['amount', 'over 500'],
      ['date', 'last month'],
      ['proof', 'with receipt'],
    ]);
  });

  it('is safe with special characters and object property names', () => {
    for (const typed of ['100%', 'a_b', "o'brien", '\\', 'constructor', '__proto__', '₹', '-']) {
      expect(parse(typed)).toMatchObject([{ kind: 'text', value: typed }]);
    }
  });
});
