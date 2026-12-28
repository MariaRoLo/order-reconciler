import { readTable } from './csv.ts';
import { InputError } from './errors.ts';

export interface Order {
  id: string;
  status: string;
  /** In hundredths. Integers, because 0.1 + 0.2 is not 0.3 with floating point numbers. */
  total: number;
  currency: string;
}

export interface StoreOrder extends Order {
  updatedAt: Date;
}

/** "189900", "189900.5" and "189900.50" are accepted. "189.900,50" is not: guessing would hide real errors. */
export function parseAmount(text: string): number {
  const match = /^(\d+)(?:\.(\d{1,2}))?$/.exec(text);
  const amount = match ? Number(match[1]) * 100 + Number((match[2] ?? '').padEnd(2, '0')) : NaN;
  if (!Number.isSafeInteger(amount)) throw new InputError(`"${text}" is not an amount like 189900.50`);
  return amount;
}

export function formatAmount(amount: number): string {
  return `${Math.floor(amount / 100)}.${String(amount % 100).padStart(2, '0')}`;
}

export function parseTimestamp(text: string): Date {
  // The time zone is required: without it, the same file would give different results on another computer
  const date = /^\d{4}-\d\d-\d\dT\d\d:\d\d(:\d\d(\.\d+)?)?(Z|[+-]\d\d:\d\d)$/.test(text) ? new Date(text) : undefined;
  if (!date || Number.isNaN(date.getTime())) {
    throw new InputError(`"${text}" is not a date with time zone, like 2026-01-15T10:00:00Z`);
  }
  return date;
}

const COLUMNS = ['order_id', 'status', 'total', 'currency'];

function read<T>(text: string, columns: string[], toOrder: (values: Record<string, string>) => T): T[] {
  return readTable(text, columns).map(({ number, values }) => {
    const empty = columns.filter((column) => !values[column]);
    if (empty.length > 0) throw new InputError(`row ${number} has no ${empty.join(', ')}`);
    try {
      return toOrder(values);
    } catch (error) {
      throw error instanceof InputError ? new InputError(`row ${number}: ${error.message}`) : error;
    }
  });
}

const toOrder = (v: Record<string, string>): Order => ({
  id: v.order_id!,
  status: v.status!,
  total: parseAmount(v.total!),
  currency: v.currency!.toUpperCase(),
});

export const readErpOrders = (text: string): Order[] => read(text, COLUMNS, toOrder);

export const readStoreOrders = (text: string): StoreOrder[] =>
  read(text, [...COLUMNS, 'updated_at'], (v) => ({ ...toOrder(v), updatedAt: parseTimestamp(v.updated_at!) }));
