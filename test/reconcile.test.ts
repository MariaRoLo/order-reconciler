import assert from 'node:assert/strict';
import { test } from 'node:test';
import { InputError } from '../src/errors.ts';
import type { Order, StoreOrder } from '../src/orders.ts';
import { parseRules, reconcile, type Rules } from '../src/reconcile.ts';

const NOW = new Date('2026-01-15T12:00:00Z');
const minutesAgo = (n: number) => new Date(NOW.getTime() - n * 60_000);
const rules: Rules = {
  statuses: { pending: [], paid: ['Open', 'Confirmed'], invoiced: ['Invoiced'], cancelled: ['Cancelled', null] },
  graceMinutes: 30,
  tolerance: 1,
};
const store = (o: Partial<StoreOrder> = {}): StoreOrder => ({ id: 'A', status: 'paid', total: 10_000, currency: 'COP', updatedAt: minutesAgo(60), ...o });
const erp = (o: Partial<Order> = {}): Order => ({ id: 'A', status: 'Open', total: 10_000, currency: 'COP', ...o });
const run = (s: StoreOrder[], e: Order[]) => reconcile(s, e, rules, NOW);
const problems = (s: StoreOrder[], e: Order[]) => run(s, e).findings.map((f) => f.problem);

test('orders that agree are matched', () => {
  assert.deepEqual(run([store()], [erp({ status: 'Confirmed' })]), { checked: 1, matched: 1, pending: [], findings: [] });
});

test('an order missing on either side is reported', () => {
  assert.deepEqual(problems([store()], []), ['missing_in_erp']);
  assert.deepEqual(problems([], [erp()]), ['missing_in_store']);
});

test('an order that changed within the grace period is pending, and at the limit it is a problem', () => {
  assert.deepEqual(run([store({ updatedAt: minutesAgo(29) })], []).pending, ['A']);
  assert.deepEqual(problems([store({ updatedAt: minutesAgo(30) })], []), ['missing_in_erp']);
});

test('a wrong total is reported even when the order is recent', () => {
  const recent = store({ status: 'invoiced', updatedAt: minutesAgo(1) });
  assert.deepEqual(problems([recent], [erp({ total: 20_000 })]), ['total_differs', 'status_differs']);
});

test('a difference up to the tolerance is rounding', () => {
  assert.deepEqual(problems([store()], [erp({ total: 10_100 })]), []);
  assert.deepEqual(problems([store()], [erp({ total: 10_101 })]), ['total_differs']);
});

test('the same number in another currency is a different total', () => {
  assert.deepEqual(problems([store()], [erp({ currency: 'USD' })]), ['total_differs']);
});

test('an unpaid order should not be in the ERP', () => {
  assert.equal(run([store({ status: 'pending' })], []).matched, 1);
  assert.deepEqual(problems([store({ status: 'pending' })], [erp()]), ['unexpected_in_erp']);
});

test('an order cancelled before it was sent may be absent from the ERP, but not active in it', () => {
  assert.equal(run([store({ status: 'cancelled' })], []).matched, 1);
  assert.deepEqual(problems([store({ status: 'cancelled' })], [erp()]), ['status_differs']);
});

test('a duplicate is reported once and not compared', () => {
  assert.deepEqual(problems([store()], [erp(), erp({ total: 1 })]), ['duplicated']);
});

test('a status without a rule is reported instead of ignored', () => {
  assert.deepEqual(problems([store({ status: 'new-status' })], [erp()]), ['unknown_status']);
  assert.deepEqual(problems([store({ status: 'constructor' })], [erp()]), ['unknown_status']);
});

test('rules with a wrong shape are rejected', () => {
  for (const bad of [null, {}, { ...rules, statuses: { paid: 'Open' } }, { ...rules, graceMinutes: -1 }, { ...rules, tolerance: '1' }]) {
    assert.throws(() => parseRules(bad), InputError);
  }
});
