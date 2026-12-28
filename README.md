# Order Reconciler

When a store and an ERP are connected, some orders get lost on the way. This command compares an export from each side and lists the orders that need attention.

```
9 orders checked: 3 match, 1 pending, 5 problems

Missing in the ERP (1)
  1004  the store has it as payment-approved

Missing in the store (1)
  1009  the ERP has it as Confirmed

Duplicated (1)
  1008  2 times in the ERP

Different total (1)
  1005  store 235800.00 COP, ERP 225800.00 COP

Different status (1)
  1006  store canceled, ERP Invoiced

Pending, changed recently: 1003
```

All the data in this repository is made up.

## Run it

Needs Node 22.18 or later. Node runs the TypeScript directly, so there is no build step and nothing to install for the example.

```bash
npm run example
```

With your own files:

```bash
node src/cli.ts --store store.csv --erp erp.csv --rules rules.json
```

`--json` prints the result for another program to read. The exit code is `0` when everything agrees, `1` when there are problems and `2` when the input is wrong, so a scheduled job can tell a bad order from a bad file.

## Input

Both files are CSV with `order_id`, `status`, `total` and `currency`. The store file also needs `updated_at`, with time zone. Other columns are ignored.

The two systems use different words for the same thing, so the rules say which ones agree:

```json
{
  "statuses": {
    "payment-pending": [],
    "payment-approved": ["Open", "Confirmed"],
    "canceled": ["Cancelled", null]
  },
  "graceMinutes": 30,
  "tolerance": 1
}
```

- An empty list means the order should not be in the ERP yet.
- `null` means it may be missing, such as an order cancelled before it was sent.

## Decisions

**A recent order is pending, not missing.** The ERP takes a while to receive an order. Reporting those would fill the list with false alarms and people would stop reading it. A wrong total is always reported, because waiting won't fix it.

**A duplicate is not compared.** With two copies there is no way to know which one is right, so the duplicate itself is the problem.

**A bad row stops the run.** Skipping it could hide a missing order. The error says which row to fix.

**Money is stored as whole hundredths.** With floating point, `0.1 + 0.2` is not `0.3`, and some orders would differ by nothing.

## Tests

```bash
npm ci
npm run typecheck
npm test
```

## Limits

- It loads both files in memory, which is fine for a daily export but not for years of history.
- It compares the total of each order, not its lines.
- It reports problems and doesn't fix them.
