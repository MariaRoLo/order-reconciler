import assert from 'node:assert/strict';
import { test } from 'node:test';
import { parseCsv } from '../src/csv.ts';
import { formatAmount, parseAmount, parseTimestamp, readErpOrders, readStoreOrders } from '../src/orders.ts';

test('CSV: quotes, commas, line breaks, BOM and Windows line endings', () => {
  assert.deepEqual(parseCsv('\uFEFFa,b\r\n"x, ""y""","1\n2"\r\n\r\n'), [['a', 'b'], ['x, "y"', '1\n2']]);
  assert.throws(() => parseCsv('a\n"open'), /never closed/);
});

test('columns are found by name and extra ones are ignored', () => {
  const [order] = readErpOrders('Total,Notes,Currency,Order_ID,Status\n10.5,hi,cop,A,Open\n');
  assert.deepEqual(order, { id: 'A', status: 'Open', total: 1050, currency: 'COP' });
});

test('errors say which row to fix', () => {
  const header = 'order_id,status,total,currency\n';
  assert.throws(() => readErpOrders('order_id,status\n'), /missing column: total, currency/);
  assert.throws(() => readErpOrders(`${header}A,Open,10,COP\nB,Open,"1.000,5",COP`), /row 3: "1\.000,5" is not an amount/);
  assert.throws(() => readErpOrders(`${header}A,Open,10`), /row 2 has 3 fields/);
  assert.throws(() => readErpOrders(`${header},Open,10,COP`), /row 2 has no order_id/);
  assert.throws(() => readStoreOrders('order_id,status,total,currency,updated_at\nA,paid,10,COP,2026-01-15 10:00'), /row 2: .* time zone/);
});

test('amounts are exact', () => {
  assert.equal(parseAmount('0.1') + parseAmount('0.2'), parseAmount('0.3'));
  assert.equal(formatAmount(parseAmount('189900.5')), '189900.50');
  for (const bad of ['', '-1', '1,5', '1.234', '1e3', '99999999999999999']) assert.throws(() => parseAmount(bad));
});

test('timestamps need a time zone', () => {
  assert.equal(parseTimestamp('2026-01-15T07:00:00-05:00').toISOString(), '2026-01-15T12:00:00.000Z');
  assert.throws(() => parseTimestamp('2026-01-15T07:00:00'));
});
