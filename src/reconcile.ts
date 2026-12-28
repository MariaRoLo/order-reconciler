import { InputError } from './errors.ts';
import { formatAmount, type Order, type StoreOrder } from './orders.ts';

export interface Rules {
  /**
   * For each store status, the ERP statuses that agree with it.
   * An empty list means the order should not be in the ERP yet, such as an unpaid one.
   * A null in the list means it may be there or not, such as one cancelled before it was sent.
   */
  statuses: Record<string, (string | null)[]>;
  /** How long the ERP may take to catch up. A recent change is reported as pending, not as an error. */
  graceMinutes: number;
  /** Largest difference in the total that counts as rounding, in currency units. */
  tolerance: number;
}

export type Problem =
  | 'missing_in_erp'
  | 'missing_in_store'
  | 'unexpected_in_erp'
  | 'duplicated'
  | 'total_differs'
  | 'status_differs'
  | 'unknown_status';

export interface Finding {
  orderId: string;
  problem: Problem;
  detail: string;
}

export interface Result {
  checked: number;
  matched: number;
  /** Orders that don't agree yet, but changed within the grace period. */
  pending: string[];
  findings: Finding[];
}

export function parseRules(value: unknown): Rules {
  const rules = value as Partial<Rules> | null;
  const isCount = (n: unknown) => typeof n === 'number' && Number.isFinite(n) && n >= 0;
  const statuses = rules?.statuses;
  if (
    typeof statuses !== 'object' || statuses === null || Array.isArray(statuses) ||
    !Object.values(statuses).every((list) => Array.isArray(list) && list.every((s) => s === null || typeof s === 'string'))
  ) {
    throw new InputError('"statuses" must map each store status to a list of ERP statuses');
  }
  if (!isCount(rules?.graceMinutes)) throw new InputError('"graceMinutes" must be zero or more');
  if (!isCount(rules?.tolerance)) throw new InputError('"tolerance" must be zero or more');
  return rules as Rules;
}

function groupById<T extends Order>(orders: T[]): Map<string, T[]> {
  const groups = new Map<string, T[]>();
  for (const order of orders) {
    const group = groups.get(order.id);
    if (group) group.push(order);
    else groups.set(order.id, [order]);
  }
  return groups;
}

export function reconcile(storeOrders: StoreOrder[], erpOrders: Order[], rules: Rules, asOf: Date): Result {
  const store = groupById(storeOrders);
  const erp = groupById(erpOrders);
  const ids = new Set([...store.keys(), ...erp.keys()]);
  const result: Result = { checked: ids.size, matched: 0, pending: [], findings: [] };

  for (const orderId of [...ids].sort()) {
    const inStore = store.get(orderId) ?? [];
    const inErp = erp.get(orderId) ?? [];

    // With two copies there is no way to know which one to compare, so the duplicate is the finding
    if (inStore.length > 1 || inErp.length > 1) {
      const where = [inStore.length > 1 && `${inStore.length} times in the store`, inErp.length > 1 && `${inErp.length} times in the ERP`];
      result.findings.push({ orderId, problem: 'duplicated', detail: where.filter(Boolean).join(', ') });
      continue;
    }

    const problems = compare(inStore[0], inErp[0], rules);
    if (problems.length === 0) result.matched++;
    else if (inStore[0] && problems.every((p) => canWait(p.problem)) && isRecent(inStore[0], rules, asOf)) {
      result.pending.push(orderId);
    } else result.findings.push(...problems.map((p) => ({ orderId, ...p })));
  }
  return result;
}

/** Only what the next sync could fix on its own. A wrong total won't get better by waiting. */
const canWait = (problem: Problem) => problem === 'missing_in_erp' || problem === 'status_differs';

const isRecent = (order: StoreOrder, rules: Rules, asOf: Date) =>
  asOf.getTime() - order.updatedAt.getTime() < rules.graceMinutes * 60_000;

function compare(store: StoreOrder | undefined, erp: Order | undefined, rules: Rules): Omit<Finding, 'orderId'>[] {
  if (!store) return [{ problem: 'missing_in_store', detail: `the ERP has it as ${erp?.status}` }];

  const expected = Object.hasOwn(rules.statuses, store.status) ? rules.statuses[store.status] : undefined;
  if (!expected) return [{ problem: 'unknown_status', detail: `the rules say nothing about "${store.status}"` }];

  if (!erp) {
    return expected.length === 0 || expected.includes(null) ? [] : [{ problem: 'missing_in_erp', detail: `the store has it as ${store.status}` }];
  }
  if (expected.length === 0) {
    return [{ problem: 'unexpected_in_erp', detail: `the ERP has it as ${erp.status}, but the store still has it as ${store.status}` }];
  }

  const problems: Omit<Finding, 'orderId'>[] = [];
  if (store.currency !== erp.currency || Math.abs(store.total - erp.total) > Math.round(rules.tolerance * 100)) {
    const show = (o: Order) => `${formatAmount(o.total)} ${o.currency}`;
    problems.push({ problem: 'total_differs', detail: `store ${show(store)}, ERP ${show(erp)}` });
  }
  if (!expected.includes(erp.status)) {
    problems.push({ problem: 'status_differs', detail: `store ${store.status}, ERP ${erp.status}` });
  }
  return problems;
}
