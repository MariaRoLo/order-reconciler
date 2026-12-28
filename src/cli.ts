#!/usr/bin/env node
import { readFileSync } from 'node:fs';
import { parseArgs } from 'node:util';
import { InputError } from './errors.ts';
import { parseTimestamp, readErpOrders, readStoreOrders } from './orders.ts';
import { parseRules, reconcile } from './reconcile.ts';
import { toText } from './report.ts';

const USAGE = `Usage: order-reconciler --store <csv> --erp <csv> --rules <json> [--as-of <date>] [--json]

  --as-of  Moment to compare against, like 2026-01-15T12:00:00Z. Default: now
  --json   Print JSON instead of text

Exit code: 0 no problems, 1 problems found, 2 the input is wrong`;

function load<T>(path: string, read: (text: string) => T): T {
  try {
    return read(readFileSync(path, 'utf8'));
  } catch (error) {
    throw new InputError(`${path}: ${(error as Error).message}`);
  }
}

function main(): number {
  const { values } = parseArgs({
    options: {
      store: { type: 'string' },
      erp: { type: 'string' },
      rules: { type: 'string' },
      'as-of': { type: 'string' },
      json: { type: 'boolean', default: false },
      help: { type: 'boolean', short: 'h', default: false },
    },
  });
  if (values.help) {
    console.log(USAGE);
    return 0;
  }
  if (!values.store || !values.erp || !values.rules) throw new InputError(`--store, --erp and --rules are required\n\n${USAGE}`);

  const asOf = values['as-of'] ? parseTimestamp(values['as-of']) : new Date();
  const rules = load(values.rules, (text) => parseRules(JSON.parse(text)));
  const result = reconcile(load(values.store, readStoreOrders), load(values.erp, readErpOrders), rules, asOf);

  console.log(values.json ? JSON.stringify(result, null, 2) : toText(result));
  return result.findings.length > 0 ? 1 : 0;
}

try {
  process.exitCode = main();
} catch (error) {
  console.error((error as Error).message);
  process.exitCode = 2;
}
