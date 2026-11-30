import type { Domain, OperationWindow } from './types.ts';
import type { Evaluator } from './generators.ts';
import { discreteConvolution } from '../systems/finite.ts';

export const advancedNames = {
  derivative: 'Centered derivative',
  difference: 'First difference',
  integral: 'Windowed integral',
  accumulate: 'Windowed accumulation',
  periodize: 'Periodic extension',
  convolve: 'Windowed convolution',
} as const;

export function validateTableWindow(
  w: OperationWindow | undefined,
  domain: Domain,
): asserts w is OperationWindow {
  if (
    !w ||
    typeof w !== 'object' ||
    ![w.min, w.max, w.cells].every(Number.isFinite) ||
    Math.abs(w.min) > 1e12 ||
    Math.abs(w.max) > 1e12
  )
    throw new Error('Enter finite table bounds within ±10¹².');
  if (!Number.isSafeInteger(w.cells) || w.cells < 1 || w.cells > 512)
    throw new Error('Choose 1–512 calculation cells or discrete samples.');
  if (domain === 'dt') {
    if (!Number.isSafeInteger(w.min) || !Number.isSafeInteger(w.max) || w.max - w.min + 1 !== w.cells)
      throw new Error('A discrete table includes every integer from its first index through its last.');
  } else if (
    w.max <= w.min ||
    w.min + (w.max - w.min) / w.cells === w.min ||
    w.max - (w.max - w.min) / w.cells === w.max
  )
    throw new Error('Choose increasing, numerically distinct quadrature coordinates.');
}

export function periodize(input: Evaluator, period: number, origin: number): Evaluator {
  return (x) => {
    const delta = x - origin,
      r = delta % period;
    return input(origin + (r < 0 ? r + period : r));
  };
}

/** First differences and derivatives are separate operators with different units. */
export function centered(input: Evaluator, step: number): Evaluator {
  return (x) => {
    const a = x - step,
      b = x + step;
    return a === x || b === x ? NaN : (input(b) - input(a)) / (b - a);
  };
}

export function cumulative(
  input: Evaluator,
  w: OperationWindow,
  domain: Domain,
  anchor: number,
): Evaluator {
  const discrete = domain === 'dt';
  const dx = discrete ? 1 : (w.max - w.min) / w.cells;
  const samples = Array.from({ length: w.cells }, (_, i) =>
    input(w.min + (discrete ? i : i + 0.5) * dx),
  );
  const prefix = [0];
  for (const y of samples) prefix.push(prefix.at(-1)! + y * dx);
  const primitive = (t: number) => {
    if (t < w.min) return 0;
    if (t >= w.max) return prefix[w.cells];
    const pos = (t - w.min) / dx;
    const i = Math.min(w.cells - 1, Math.floor(pos));
    return discrete ? prefix[i + 1] : prefix[i] + samples[i] * (t - (w.min + i * dx));
  };
  const base = primitive(anchor - (discrete ? 1 : 0));
  return (t) => primitive(t) - base;
}

export type ConvolutionRecord = {
  window: OperationWindow;
  domain: Domain;
  spacing: number;
  left: number[];
  right: number[];
  evaluate: Evaluator;
};

const convolvedTables = new WeakMap<OperationWindow, ConvolutionRecord>();

function equalValues(a: number[], b: number[]) {
  return a.length === b.length && a.every((y, i) => Object.is(y, b[i]));
}

/** CT cells on the two records form intersecting boxes. Their widths on adjacent
 * i+j diagonals are (1−fraction) and fraction in units of one cell. */
export function convolutionSlice(position: number, min: number, spacing: number) {
  const offset = (position - 2 * min) / spacing;
  const diagonal = Math.floor(offset);
  return { diagonal, fraction: offset - diagonal };
}

export function convolutionRecord(
  left: Evaluator,
  right: Evaluator,
  w: OperationWindow,
  domain: Domain,
): ConvolutionRecord {
  validateTableWindow(w, domain);
  const discrete = domain === 'dt';
  const spacing = discrete ? 1 : (w.max - w.min) / w.cells;
  const grid = (f: Evaluator) =>
    Array.from({ length: w.cells }, (_, i) => f(w.min + (discrete ? i : i + 0.5) * spacing));
  const a = grid(left),
    b = grid(right);
  const previous = convolvedTables.get(w);
  if (
    previous?.domain === domain &&
    previous.window.min === w.min &&
    previous.window.max === w.max &&
    previous.window.cells === w.cells &&
    equalValues(a, previous.left) &&
    equalValues(b, previous.right)
  )
    return previous;

  const finite = a.every(Number.isFinite) && b.every(Number.isFinite);
  const sums = finite
    ? discreteConvolution({ start: 0, values: a }, { start: 0, values: b }).values
    : [];
  const { min, max } = w;
  function evaluate(t: number) {
    if (!Number.isFinite(t) || (discrete && !Number.isSafeInteger(t))) return NaN;
    if (t < 2 * min || t > 2 * max) return 0;
    // An undefined upstream record cannot supply a reliable convolution on its support.
    if (!finite) return NaN;
    if (discrete) return sums[t - 2 * min];
    if (t === 2 * min || t === 2 * max) return 0;
    const { diagonal, fraction } = convolutionSlice(t, min, spacing);
    const lower = sums[diagonal - 1] ?? 0;
    if (fraction === 0) return spacing * lower;
    return spacing * (lower * (1 - fraction) + (sums[diagonal] ?? 0) * fraction);
  }
  const record = { domain, window: { ...w }, spacing, left: a, right: b, evaluate };
  convolvedTables.set(w, record);
  return record;
}

export function boundedConvolution(
  left: Evaluator,
  right: Evaluator,
  w: OperationWindow,
  domain: Domain,
): Evaluator {
  return convolutionRecord(left, right, w, domain).evaluate;
}
