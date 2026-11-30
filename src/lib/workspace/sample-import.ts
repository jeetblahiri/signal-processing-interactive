import type { Experiment } from '../signal-engine/types.ts';
import { createSource, updateParams } from './model.ts';
import { validateExperiment } from './persistence.ts';

export const MAX_SAMPLE_ROWS = 16384;
export const MAX_SAMPLE_FILE_BYTES = 64 * 1024 * 1024;
const axisLimit = 1e12;
const numericField = /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i;
const numericLike = (text: string) => numericField.test(text) || /^(?:[+-]?infinity|nan)$/i.test(text);

export type SampleTable = {
  labels: string[];
  columns: number[][];
  firstIndex: number | null;
  count: number;
};

/** Emit complete RFC-style CSV records one at a time so a large file needs no second matrix of strings. */
function visitRecords(text: string, read: (fields: string[], rowNumber: number) => void): void {
  let row: string[] = [],
    field = '',
    quoted = false,
    closed = false,
    number = 0;
  let pendingBlank = false,
    hasField = false;
  const finishField = () => {
    row.push(field.trim());
    field = '';
    closed = false;
  };
  const finishRow = () => {
    finishField();
    number++;
    if (row.length === 1 && row[0] === '' && !hasField) {
      pendingBlank = true;
    } else {
      if (pendingBlank && number > 1)
        throw new Error(
          'A blank record occurs before row ' + number + '. Remove blank rows from the CSV.',
        );
      read(row, number);
      pendingBlank = false;
    }
    row = [];
    hasField = false;
  };
  for (let i = text.charCodeAt(0) === 0xfeff ? 1 : 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c !== '"') field += c;
      else if (text[i + 1] === '"') {
        field += '"';
        i++;
      } else {
        quoted = false;
        closed = true;
      }
      continue;
    }
    if (c === ',') {
      finishField();
      continue;
    }
    if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++;
      finishRow();
      continue;
    }
    if (closed) {
      if (c !== ' ' && c !== '\t')
        throw new Error('Unexpected text after a closing quote on CSV row ' + (number + 1) + '.');
      continue;
    }
    if (c === '"') {
      if (field.length)
        throw new Error('A quoted field must begin with a quote on CSV row ' + (number + 1) + '.');
      quoted = true;
      hasField = true;
    } else field += c;
  }
  if (quoted) throw new Error('The CSV ends inside a quoted field.');
  if (field.length || row.length || closed) finishRow();
}

function numeric(text: string, row: number, column: number): number {
  if (!text) throw new Error('Missing value on row ' + row + ', column ' + column + '.');
  const value = Number(text);
  if (!numericField.test(text) || !Number.isFinite(value))
    throw new Error('Enter a finite decimal number on row ' + row + ', column ' + column + '.');
  return value;
}

function headerKey(label: string): string {
  return label.trim().toLowerCase().replace(/[_-]+/g, ' ').replace(/\s+/g, ' ');
}
const indexLabels = new Set([
  'n',
  'index',
  'sample index',
  'sample n',
  'index n',
  'sample index n',
  'index (n)',
  'sample index (n)',
]);
const timeLabels = new Set([
  't',
  't (s)',
  'time',
  'time (s)',
  'time (seconds)',
  'time in seconds',
  'seconds',
]);

export function parseSampleCSV(text: string): SampleTable {
  if (
    text.length > MAX_SAMPLE_FILE_BYTES ||
    (text.length * 3 > MAX_SAMPLE_FILE_BYTES &&
      new TextEncoder().encode(text).length > MAX_SAMPLE_FILE_BYTES)
  )
    throw new Error('Choose a CSV file under 64 MiB.');
  const table: SampleTable = { labels: [], columns: [], firstIndex: null, count: 0 };
  let width = 0,
    indexColumn = -1;
  visitRecords(text, (fields, row) => {
    if (!width) {
      width = fields.length;
      const named = fields.some((s) => s !== '' && !numericLike(s));
      let labels: string[];
      if (named) {
        if (fields.some((s) => s === '')) throw new Error('Each CSV column needs a name.');
        const keys = fields.map(headerKey);
        if (keys.some((s) => timeLabels.has(s)))
          throw new Error(
            'This CSV uses continuous time. Export discrete-time samples with an integer n or index column.',
          );
        const indices = keys.flatMap((key, i) => (indexLabels.has(key) ? [i] : []));
        if (indices.length > 1) throw new Error('Use one integer n or index column.');
        indexColumn = indices[0] ?? -1;
        if (width > 1 && indexColumn < 0)
          throw new Error(
            'A CSV with named amplitude columns needs an explicit integer n or index column.',
          );
        labels = fields;
      } else {
        indexColumn = width === 1 ? -1 : 0;
        labels = fields.map((_, i) => (width === 1 ? 'Amplitude' : 'Amplitude ' + i));
      }
      table.labels = labels.filter((_, i) => i !== indexColumn);
      if (!table.labels.length)
        throw new Error('Include at least one amplitude column alongside the sample index.');
      table.columns = table.labels.map(() => []);
      if (named) return;
    }
    if (table.count >= MAX_SAMPLE_ROWS) throw new Error('Import at most 16,384 sample rows.');
    if (fields.length !== width)
      throw new Error('CSV row ' + row + ' has ' + fields.length + ' fields. Expected ' + width + '.');
    let targetColumn = 0;
    fields.forEach((field, i) => {
      const value = numeric(field, row, i + 1);
      if (i === indexColumn) {
        if (!Number.isSafeInteger(value))
          throw new Error('Sample indices must be exact integers. Check row ' + row + '.');
        if (table.firstIndex === null) table.firstIndex = value;
        if (value !== table.firstIndex + table.count)
          throw new Error(
            'Indices must increase by one on every row. Check row ' +
              row +
              ' for a gap, duplicate, or out-of-order index.',
          );
      } else table.columns[targetColumn++].push(value);
    });
    table.count++;
  });
  if (!table.count) throw new Error('The CSV needs at least one row of sample values.');
  return table;
}

export function sampleColumnName(table: SampleTable, column: number): string {
  const label = table.labels[column] ?? '';
  return (
    label
      .replace(/^x[₀₁₂₃₄₅₆₇₈₉]+\s+/u, '')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 80) || 'Imported samples'
  );
}

export function importSampleColumn(
  exp: Experiment,
  table: SampleTable,
  column: number,
  start: number,
  name: string,
): Experiment {
  const values = table.columns[column];
  if (
    !Number.isInteger(column) ||
    !values ||
    !table.count ||
    values.length !== table.count ||
    table.count > MAX_SAMPLE_ROWS
  )
    throw new Error('Select a populated amplitude column with up to 16,384 samples.');
  const first = table.firstIndex ?? start;
  if (!Number.isSafeInteger(first)) throw new Error('Start index must be an exact integer.');
  const last = first + values.length - 1;
  if (!Number.isSafeInteger(last) || Math.abs(first) > axisLimit || Math.abs(last) > axisLimit)
    throw new Error('Sample indices must fit within the Studio axis limit of ±10¹².');
  let lo = 0,
    hi = 0;
  for (const v of values) {
    if (!Number.isFinite(v)) throw new Error('Every sample must be a finite number.');
    if (Math.abs(v) > axisLimit)
      throw new Error(
        'This amplitude column exceeds the plot limit of ±10¹². Rescale its samples or choose another column.',
      );
    lo = Math.min(lo, v);
    hi = Math.max(hi, v);
  }
  const title = name.trim();
  if (!title) throw new Error('Enter a signal name.');
  const margin = lo === hi ? 0.1 : Math.max(Number.MIN_VALUE, (hi - lo) * 0.08);
  const pad = Math.min(0.5, (MAX_SAMPLE_ROWS - values.length) / 2);
  const next = createSource(exp, 'sequence', 'dt');
  const selected = next.selected!;
  const sampled = updateParams(next, selected, { start: first, values });
  const result: Experiment = {
    ...sampled,
    instruments: { ...sampled.instruments, monitor: 'time' },
    nodes: sampled.nodes.map((n) => (n.id === selected ? { ...n, name: title } : n)),
    view: {
      ...sampled.view,
      xMin: Math.max(-axisLimit, first - pad),
      xMax: Math.min(axisLimit, last + pad),
      yMin: Math.max(-axisLimit, lo - margin),
      yMax: Math.min(axisLimit, hi + margin),
    },
  };
  validateExperiment(result);
  return result;
}
