import type { Problem, Result } from './reconcile.ts';

const TITLES: Record<Problem, string> = {
  missing_in_erp: 'Missing in the ERP',
  missing_in_store: 'Missing in the store',
  unexpected_in_erp: 'In the ERP too early',
  duplicated: 'Duplicated',
  total_differs: 'Different total',
  status_differs: 'Different status',
  unknown_status: 'Unknown status',
};

export function toText(result: Result): string {
  const lines = [`${result.checked} orders checked: ${result.matched} match, ${result.pending.length} pending, ${result.findings.length} problems`];
  const width = Math.max(0, ...result.findings.map((f) => f.orderId.length));

  for (const [problem, title] of Object.entries(TITLES)) {
    const group = result.findings.filter((f) => f.problem === problem);
    if (group.length === 0) continue;
    lines.push('', `${title} (${group.length})`, ...group.map((f) => `  ${f.orderId.padEnd(width)}  ${f.detail}`));
  }
  if (result.pending.length > 0) lines.push('', `Pending, changed recently: ${result.pending.join(', ')}`);
  return lines.join('\n');
}
