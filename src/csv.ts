import { InputError } from './errors.ts';

/** Splits CSV text into rows. Supports quoted fields, doubled quotes and line breaks inside quotes. */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let quoted = false;

  const endRow = () => {
    row.push(field);
    if (row.length > 1 || row[0] !== '') rows.push(row); // skip blank lines
    row = [];
    field = '';
  };

  const input = text.replace(/^\uFEFF/, ''); // Excel adds a BOM
  for (let i = 0; i < input.length; i++) {
    const c = input[i];
    if (quoted) {
      if (c !== '"') field += c;
      else if (input[i + 1] === '"') field += input[++i];
      else quoted = false;
    } else if (c === '"' && field === '') quoted = true;
    else if (c === ',') {
      row.push(field);
      field = '';
    } else if (c === '\n') endRow();
    else if (c !== '\r') field += c;
  }
  if (quoted) throw new InputError('a quoted field is never closed');
  if (field !== '' || row.length > 0) endRow();
  return rows;
}

export interface Line {
  number: number;
  values: Record<string, string>;
}

/** Reads rows by column name, so the order of the columns doesn't matter and extra ones are ignored. */
export function readTable(text: string, columns: string[]): Line[] {
  const [header, ...rows] = parseCsv(text);
  if (!header) throw new InputError('the file is empty');
  const names = header.map((name) => name.trim().toLowerCase());
  const missing = columns.filter((column) => !names.includes(column));
  if (missing.length > 0) throw new InputError(`missing column: ${missing.join(', ')}`);

  return rows.map((row, i) => {
    const number = i + 2; // the header is row 1
    if (row.length !== header.length) {
      throw new InputError(`row ${number} has ${row.length} fields, expected ${header.length}`);
    }
    return { number, values: Object.fromEntries(columns.map((c) => [c, (row[names.indexOf(c)] ?? '').trim()])) };
  });
}
