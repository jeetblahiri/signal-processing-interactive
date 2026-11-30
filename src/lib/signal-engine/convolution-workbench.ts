import { convolutionRecord, convolutionSlice, type ConvolutionRecord } from './advanced.ts';
import { compile } from './graph.ts';
import { predictionNumber } from './prediction-number.ts';
import type { Domain, OperationWindow, Point, SignalNode } from './types.ts';

export type ConvolutionTerm = {
  from: number;
  to: number;
  left: number;
  right: number;
  product: number;
  weight: number;
  contribution: number;
};

export type ConvolutionFrame = {
  input: Point[];
  original: Point[];
  shifted: Point[];
  product: Point[];
  terms: ConvolutionTerm[];
  positive: number;
  negative: number;
  value: number;
};

export type ConvolutionModel = {
  domain: Domain;
  window: OperationWindow;
  spacing: number;
  output: Point[];
  frame(position: number): ConvolutionFrame;
};

type Interval = { from: number; to: number; level: number };

function steps(intervals: Interval[]): Point[] {
  if (!intervals.length) return [];
  const points: Point[] = [{ x: intervals[0].from, y: 0 }];
  let previous = 0;
  for (const { from, level } of intervals) {
    if (!Object.is(level, previous)) {
      points.push({ x: from, y: previous }, { x: from, y: level });
      previous = level;
    }
  }
  const end = intervals[intervals.length - 1].to;
  points.push({ x: end, y: previous }, { x: end, y: 0 });
  return points;
}

function cellEdge(record: ConvolutionRecord, index: number) {
  return index === record.window.cells ? record.window.max : record.window.min + index * record.spacing;
}

function recordPoints(record: ConvolutionRecord, values: number[], shift?: number): Point[] {
  // Read h backwards while moving left-to-right on the integration axis.
  const flipped = shift !== undefined;
  if (record.domain === 'dt') {
    return values.map((_, i) => {
      const j = flipped ? values.length - 1 - i : i;
      const index = record.window.min + j;
      return { x: flipped ? shift - index : index, y: values[j] };
    });
  }
  const intervals = values.map((_, i) => {
    const j = flipped ? values.length - 1 - i : i;
    const from = cellEdge(record, j),
      to = cellEdge(record, j + 1);
    return flipped
      ? { from: shift - to, to: shift - from, level: values[j] }
      : { from, to, level: values[j] };
  });
  return steps(intervals);
}

function overlapTerms(record: ConvolutionRecord, position: number) {
  const {
    window: { min, max, cells },
    spacing,
    domain,
  } = record;
  const terms: ConvolutionTerm[] = [];
  if (position < 2 * min || position > 2 * max) return terms;

  function add(i: number, j: number, from: number, to: number, weight: number) {
    if (j < 0 || j >= cells || weight <= 0) return;
    const left = record.left[i],
      right = record.right[j],
      product = left * right;
    terms.push({ from, to, left, right, product, weight, contribution: product * weight });
  }
  if (domain === 'dt') {
    const diagonal = position - 2 * min;
    for (let i = Math.max(0, diagonal - cells + 1); i <= Math.min(cells - 1, diagonal); i++) {
      add(i, diagonal - i, min + i, min + i, 1);
    }
  } else if (position > 2 * min && position < 2 * max) {
    const { diagonal, fraction } = convolutionSlice(position, min, spacing);
    const earlyWidth = spacing * fraction,
      lateWidth = spacing * (1 - fraction);
    for (let i = Math.max(0, diagonal - cells); i <= Math.min(cells - 1, diagonal); i++) {
      const start = cellEdge(record, i),
        split = start + earlyWidth;
      add(i, diagonal - i, start, split, earlyWidth);
      add(i, diagonal - i - 1, split, cellEdge(record, i + 1), lateWidth);
    }
  }
  return terms;
}

/** Inspect exactly the cropped operands, quadrature cells and graph result stored in a convolution node. */
export function prepareConvolution(nodes: SignalNode[], targetId: string): ConvolutionModel {
  const target = nodes.find((n) => n.id === targetId);
  const e = target?.expression;
  if (!target || e?.kind !== 'binary' || e.op !== 'convolve' || !e.window)
    throw new Error('Choose a windowed convolution from the operation graph.');
  const left = compile(nodes, e.left);
  const right = e.right === e.left ? left : compile(nodes, e.right);
  const record = convolutionRecord(left, right, e.window, target.domain);
  const { domain, window, spacing } = record;

  const input = recordPoints(record, record.left),
    original = recordPoints(record, record.right);
  const outputLength = domain === 'dt' ? 2 * window.cells - 1 : 2 * window.cells + 1;
  const output = Array.from({ length: outputLength }, (_, i) => {
    const x = i === outputLength - 1 ? 2 * window.max : 2 * window.min + i * spacing;
    return { x, y: record.evaluate(x) };
  });

  function frame(position: number): ConvolutionFrame {
    if (!Number.isFinite(position) || (domain === 'dt' && !Number.isSafeInteger(position)))
      throw new Error(
        domain === 'dt' ? 'Choose an integer output index.' : 'Choose a finite output time.',
      );
    const shifted = recordPoints(record, record.right, position);
    const terms = overlapTerms(record, position);
    const product =
      domain === 'dt'
        ? terms.map((t) => ({ x: t.from, y: t.product }))
        : steps(terms.map((t) => ({ from: t.from, to: t.to, level: t.product })));
    const value = record.evaluate(position);
    let positive = 0,
      negative = 0;
    for (const { contribution } of terms) {
      positive += Math.max(0, contribution);
      negative += Math.min(0, contribution);
    }
    if (!Number.isFinite(value)) positive = negative = NaN;
    return { input, original, shifted, product, terms, positive, negative, value };
  }

  return { domain, window, spacing, output, frame };
}

export function convolutionTolerance(frame: ConvolutionFrame): number {
  const roundoff = 16 * Number.EPSILON * frame.positive + 16 * Number.EPSILON * Math.abs(frame.negative);
  return Math.max(1e-9, 0.005 * Math.abs(frame.value), roundoff);
}

export function gradeConvolutionPrediction(answer: string, frame: ConvolutionFrame): boolean {
  const value = predictionNumber(answer);
  const tolerance = convolutionTolerance(frame);
  if (value === undefined || !Number.isFinite(frame.value) || !Number.isFinite(tolerance)) return false;
  return value >= frame.value - tolerance && value <= frame.value + tolerance;
}
