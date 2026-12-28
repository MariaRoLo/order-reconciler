import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { test } from 'node:test';

const run = (...args: string[]) => spawnSync(process.execPath, ['src/cli.ts', ...args], { encoding: 'utf8' });
const files = ['--store', 'examples/store.csv', '--erp', 'examples/erp.csv', '--rules', 'examples/rules.json'];

test('the example finds one of each planted problem and exits with 1', () => {
  const { status, stdout } = run(...files, '--as-of', '2026-01-15T12:00:00Z', '--json');
  const result = JSON.parse(stdout);
  assert.equal(status, 1);
  assert.deepEqual(result.findings.map((f: { orderId: string; problem: string }) => [f.orderId, f.problem]), [
    ['1004', 'missing_in_erp'],
    ['1005', 'total_differs'],
    ['1006', 'status_differs'],
    ['1008', 'duplicated'],
    ['1009', 'missing_in_store'],
  ]);
  assert.deepEqual(result.pending, ['1003']);
  assert.equal(result.matched, 3);
});

test('wrong input exits with 2 and prints no result', () => {
  for (const args of [[], [...files, '--unknown'], ['--store', 'nope.csv', '--erp', 'examples/erp.csv', '--rules', 'examples/rules.json']]) {
    const { status, stdout, stderr } = run(...args);
    assert.equal(status, 2);
    assert.equal(stdout, '');
    assert.notEqual(stderr, '');
  }
});
