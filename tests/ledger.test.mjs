import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildMonths, balance, addMonths, money, todayTaipei } from '../docs/ledger.js';

const e = (id, kind, amount, date, note = '') => ({ id, kind, amount, date, note });

test('addMonths crosses years', () => {
  assert.equal(addMonths('2026-12', 1), '2027-01');
  assert.equal(addMonths('2027-01', -1), '2026-12');
  assert.equal(addMonths('2026-03', 14), '2027-05');
});

test('no entries: one empty month at zero', () => {
  assert.deepEqual(buildMonths([], '2026-12', '2026-12'),
    [{ month: '2026-12', carried: 0, topups: 0, expenses: 0, left: 0, items: [] }]);
});

test('leftover carries into the next month, empty months included', () => {
  const list = [
    e(1, 'topup', 4000, '2026-12-01'), e(2, 'expense', 1200, '2026-12-15'),
    e(3, 'expense', 800, '2027-02-03'), e(4, 'topup', 4000, '2027-02-20'), e(5, 'expense', 500, '2027-02-21'),
  ];
  const rows = buildMonths(list, '2026-12', '2027-03');
  assert.deepEqual(rows.map((r) => [r.month, r.carried, r.topups, r.expenses, r.left]), [
    ['2026-12', 0, 4000, 1200, 2800],
    ['2027-01', 2800, 0, 0, 2800],
    ['2027-02', 2800, 4000, 1300, 5500],
    ['2027-03', 5500, 0, 0, 5500],
  ]);
  assert.equal(balance(list), 5500);
  assert.equal(rows.at(-1).left, balance(list));
});

test('entries outside the range widen it; items sorted by date then id', () => {
  const list = [e(9, 'expense', 100, '2027-05-02'), e(3, 'expense', 50, '2027-05-02'), e(2, 'topup', 4000, '2026-11-30')];
  const rows = buildMonths(list, '2026-12', '2027-01');
  assert.equal(rows[0].month, '2026-11');
  assert.equal(rows.at(-1).month, '2027-05');
  assert.deepEqual(rows.at(-1).items.map((i) => i.id), [3, 9]);
  assert.equal(rows.at(-1).left, 3850);
});

test('overspending shows a negative balance', () => {
  const rows = buildMonths([e(1, 'expense', 300, '2026-12-05')], '2026-12', '2026-12');
  assert.equal(rows[0].left, -300);
  assert.equal(money(-300), '-NT$300');
  assert.equal(money(12345), 'NT$12,345');
});

test('today is Taiwan time', () => {
  assert.equal(todayTaipei(new Date('2026-12-31T16:30:00Z')), '2027-01-01');
});
