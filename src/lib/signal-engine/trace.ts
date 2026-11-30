import { convolutionSlice } from './advanced.ts';
import { compile, indexGraph, validateGraph } from './graph.ts';
import { equation } from './equations.ts';
import { transform } from './transformations.ts';
import { compose } from './composition.ts';
import type { Evaluator } from './generators.ts';
import type { Domain, OperationWindow, Segment, SignalNode } from './types.ts';

export type TraceRead = { id: string; coordinate: number; value: number; role: string };
export type TraceTerm = { factor: number; reads: TraceRead[]; contribution: number };
export type TraceTable = { method: string; count: number; examples: TraceTerm[] };
export type TraceStep = TraceRead & {
  operation: string;
  equation: string;
  reason: string;
  reads: TraceRead[];
  table?: TraceTable;
};
export type ValueTrace = { steps: TraceStep[]; truncated: boolean; value: number; coordinate: number };
type Tap = (id: string, coordinate: number, role: string) => TraceRead;
type ModelTerm = { factor: number; inputs: { id: string; x: number; role: string }[] };
const ROW_LIMIT = 24,
  EXAMPLE_LIMIT = 6;

const names = {
  add: 'Addition',
  subtract: 'Subtraction',
  multiply: 'Multiplication',
  gain: 'Amplitude scaling',
  offset: 'Amplitude shift',
  shift: 'Time shift',
  reverse: 'Time reversal',
  scale: 'Time scaling',
  expand: 'Zero-insert expansion',
  even: 'Even component',
  odd: 'Odd component',
  difference: 'First difference',
  derivative: 'Centered derivative',
  periodize: 'Periodic extension',
  convolve: 'Windowed convolution',
  accumulate: 'Windowed accumulation',
  integral: 'Windowed integral',
};

/** Sample coordinates and signed weights only. The reported result always comes from compile(). */
function tableTerms(node: SignalNode, x: number): { method: string; terms: ModelTerm[] } {
  const e = node.expression;
  if (e.kind === 'source' || !e.window) throw new Error('Expected a bounded numerical operation.');
  const w = e.window,
    dt = node.domain === 'dt',
    dx = dt ? 1 : (w.max - w.min) / w.cells;
  const modelCoordinate = (i: number) => w.min + (dt ? i : i + 0.5) * dx;
  const terms: ModelTerm[] = [];
  if (e.kind === 'binary') {
    // Each possible diagonal in the finite convolution has i+j = k.
    const diagonal = (k: number, factor: number) => {
      if (factor === 0 || k < 0 || k > 2 * w.cells - 2) return;
      const first = Math.max(0, k - w.cells + 1),
        last = Math.min(w.cells - 1, k);
      for (let i = first; i <= last; i++)
        terms.push({
          factor,
          inputs: [
            { id: e.left, x: modelCoordinate(i), role: 'Left input' },
            { id: e.right, x: modelCoordinate(k - i), role: 'Right input' },
          ],
        });
    };
    if (dt) diagonal(x - 2 * w.min, 1);
    else if (x > 2 * w.min && x < 2 * w.max) {
      const { diagonal: k, fraction } = convolutionSlice(x, w.min, dx);
      diagonal(k - 1, dx * (1 - fraction));
      diagonal(k, dx * fraction);
    }
    return {
      terms,
      method: dt
        ? 'Each pair of cropped indices sums to the requested output index.'
        : 'Each pair of midpoint-held cells is weighted by its overlap duration at this time.',
    };
  }
  if (dt) {
    const from = e.value - 1,
      lo = Math.max(w.min, Math.min(from, x) + 1),
      hi = Math.min(w.max, Math.max(from, x));
    for (let k = lo; k <= hi; k++)
      terms.push({
        factor: x >= from ? 1 : -1,
        inputs: [{ id: e.input, x: k, role: 'Sequence sample' }],
      });
    return {
      terms,
      method:
        'Signed contributions to the prefix sum at n minus the prefix sum one index before the anchor.',
    };
  }
  function prefixWeight(i: number, t: number) {
    if (t < w.min) return 0;
    if (t >= w.max) return dx;
    const last = Math.min(w.cells - 1, Math.floor((t - w.min) / dx));
    if (i < last) return dx;
    return i === last ? t - (w.min + last * dx) : 0;
  }
  for (let i = 0; i < w.cells; i++) {
    const factor = prefixWeight(i, x) - prefixWeight(i, e.value);
    if (factor !== 0)
      terms.push({ factor, inputs: [{ id: e.input, x: modelCoordinate(i), role: 'Held midpoint' }] });
  }
  return {
    terms,
    method:
      'Each midpoint sample is weighted by the signed part of its cell between the anchor and the requested time.',
  };
}

function tableSummary(node: SignalNode, x: number, tap: Tap): TraceTable {
  const { terms, method } = tableTerms(node, x),
    size = Math.min(terms.length, EXAMPLE_LIMIT);
  const examples = Array.from({ length: size }, (_, i) => {
    const index = size < 2 ? 0 : Math.round((i * (terms.length - 1)) / (size - 1));
    const term = terms[index],
      reads = term.inputs.map((input) => tap(input.id, input.x, input.role));
    const product = reads.reduce((value, read) => value * read.value, 1);
    return { factor: term.factor, reads, contribution: term.factor * product };
  });
  return { method, count: terms.length, examples };
}
function windowText(w: OperationWindow, domain: Domain) {
  return (
    '[' +
    w.min +
    ', ' +
    w.max +
    ']' +
    (domain === 'ct'
      ? ' s, ' + w.cells + ' midpoint-held cells'
      : ' with ' + w.cells + ' integer samples')
  );
}

function sourceReason(node: SignalNode, x: number): string {
  const e = node.expression;
  if (e.kind !== 'source') return '';
  if (e.generator === 'sequence') {
    const idx = x - Number(e.params.start),
      values = e.params.values as number[];
    return idx >= 0 && idx < values.length
      ? 'Read stored sample ' +
          (idx + 1) +
          ' of ' +
          values.length +
          ' from the record beginning at n = ' +
          e.params.start +
          '.'
      : 'The coordinate lies outside the stored sequence, which uses zero extension.';
  }
  if (e.generator === 'piecewise') {
    const active = (e.params.segments as Segment[]).find((s) => x >= s.start && x < s.end);
    return active
      ? 'The active segment is [' +
          active.start +
          ', ' +
          active.end +
          '). Evaluate its affine rule here.'
      : 'No defined segment contains this coordinate. The generator returns zero.';
  }
  if (e.generator === 'impulse' && node.domain === 'ct')
    return 'Evaluate the finite-width, area-normalized rectangular impulse model.';
  return (
    'Evaluate the stored ' +
    e.generator.replace(/([A-Z])/g, ' $1').toLowerCase() +
    ' generator at this coordinate.'
  );
}

function explain(
  node: SignalNode,
  point: number,
  tap: Tap,
): Pick<TraceStep, 'operation' | 'reason' | 'reads' | 'table'> {
  const e = node.expression,
    reads: TraceRead[] = [];
  if (e.kind === 'source') return { operation: 'Source', reason: sourceReason(node, point), reads };
  const operation = names[e.op];
  if (e.op === 'convolve' || e.op === 'integral' || e.op === 'accumulate') {
    const table = tableSummary(node, point, tap);
    const reason =
      (e.op === 'convolve' ? 'Both input records use ' : 'The input record uses ') +
      windowText(e.window!, node.domain) +
      (e.kind === 'unary' ? ', anchored at ' + e.value : '') +
      '. Values outside the input window are zero.';
    return { operation, reason, reads, table };
  }
  function read(id: string, role: string, x: number) {
    const reading = tap(id, x, role);
    reads.push(reading);
    return reading.value;
  }
  if (e.kind === 'binary') {
    // Instrument the actual operator, retaining its input evaluation order.
    compose(
      e.op,
      (t) => read(e.left, 'Left input', t),
      (t) => read(e.right, 'Right input', t),
    )(point);
    const reason =
      e.op === 'add'
        ? 'Add the two input values at this coordinate.'
        : e.op === 'subtract'
          ? 'Subtract the right value from the left at this coordinate.'
          : 'Multiply the two input values at this coordinate.';
    return { operation, reason, reads };
  }
  const roles =
    e.op === 'even' || e.op === 'odd'
      ? ['Direct value', 'Reflected value']
      : e.op === 'difference'
        ? ['Present sample', 'Previous sample']
        : e.op === 'derivative'
          ? ['Upper probe', 'Lower probe']
          : ['Input'];
  transform(
    e.op,
    e.value,
    (t) => read(e.input, roles[reads.length] ?? 'Input', t),
    node.domain,
    e,
  )(point);
  let reason: string;
  switch (e.op) {
    case 'gain':
      reason =
        e.value === 0 ? 'A zero gain supplies zero directly.' : 'Multiply the input by ' + e.value + '.';
      break;
    case 'offset':
      reason = 'Add the offset ' + e.value + ' to the input value.';
      break;
    case 'shift':
      reason = 'Read the input at the output coordinate minus ' + e.value + '.';
      break;
    case 'reverse':
      reason = 'Reflect the coordinate across zero before reading the input.';
      break;
    case 'scale':
      reason = 'Multiply the coordinate by ' + e.value + ' before reading the input.';
      break;
    case 'expand':
      reason = reads.length
        ? 'The index is divisible by ' + e.value + '. Read the corresponding input sample.'
        : 'This index falls between retained samples. Expansion inserts zero here.';
      break;
    case 'even':
      reason = 'Average the direct and reflected input values.';
      break;
    case 'odd':
      reason = 'Take half of the direct value minus half of its reflection.';
      break;
    case 'derivative':
      reason = reads.length
        ? 'Subtract the lower probe from the upper and divide by their coordinate separation.'
        : 'The half-step is too small to distinguish the two probes at this coordinate.';
      break;
    case 'difference':
      reason = 'Subtract the preceding sample from the present sample.';
      break;
    case 'periodize':
      reason =
        'Wrap the coordinate into the half-open base interval beginning at ' +
        (e.origin ?? 0) +
        ' with period ' +
        e.value +
        '.';
      break;
    default:
      throw new Error('Unknown trace operation.');
  }
  return { operation, reason, reads };
}

/** Expand unique (node, coordinate) evaluations once, with a fixed display and example budget. */
export function traceSignal(nodes: SignalNode[], id: string, coordinate: number): ValueTrace {
  validateGraph(nodes);
  const byId = indexGraph(nodes),
    root = byId.get(id);
  if (!root) throw new Error('Select a signal in the current experiment.');
  if (!Number.isFinite(coordinate)) throw new Error('Enter a finite inspection coordinate.');
  if (Math.abs(coordinate) > 1e12) throw new Error('Use an inspection coordinate within ±10¹².');
  if (root.domain === 'dt' && !Number.isSafeInteger(coordinate))
    throw new Error('Enter an integer sample index within the exact range.');
  const evaluators = new Map<string, Evaluator>(),
    seen = new Map<string, Set<number>>();
  const tap: Tap = (key, x, role) => {
    let fn = evaluators.get(key);
    if (!fn) {
      fn = compile(nodes, key);
      evaluators.set(key, fn);
    }
    return { id: key, coordinate: x, value: fn(x), role };
  };
  const initial = tap(id, coordinate, 'Selected result'),
    pending = [initial],
    steps: TraceStep[] = [];
  let truncated = false;
  while (pending.length) {
    const current = pending.shift()!;
    let coordinates = seen.get(current.id);
    if (!coordinates) {
      coordinates = new Set();
      seen.set(current.id, coordinates);
    }
    if (coordinates.has(current.coordinate)) continue;
    coordinates.add(current.coordinate);
    if (steps.length >= ROW_LIMIT) {
      truncated = true;
      break;
    }
    const node = byId.get(current.id)!;
    if (
      !Number.isFinite(current.coordinate) ||
      (node.domain === 'dt' && !Number.isSafeInteger(current.coordinate))
    ) {
      steps.push({
        ...current,
        equation: equation(nodes, node.id),
        operation: 'Input',
        reason: 'The transformed coordinate exceeds the representable domain.',
        reads: [],
      });
      continue;
    }
    const info = explain(node, current.coordinate, tap);
    steps.push({ ...current, ...info, equation: equation(nodes, node.id) });
    pending.push(...info.reads);
  }
  return { coordinate, value: initial.value, steps, truncated };
}
