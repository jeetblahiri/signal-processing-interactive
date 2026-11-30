import { compile } from './graph.ts';
import { describeHarmonic } from './harmonics.ts';
import { sampleForPlot } from './visualization.ts';
import type { Point, SignalNode, Viewport, UnaryOp, BinaryOp } from './types.ts';

export type ChainChoice = {
  id: string;
  points: Point[];
  correct: boolean;
  description: string;
};

type Variant = { nodes: SignalNode[]; id: string };

/** Each distractor is a real graph evaluation of a nearby operation or its input. */
function variants(nodes: SignalNode[], node: SignalNode): Variant[] {
  const e = node.expression;
  if (e.kind === 'source') return [];
  const result: Variant[] = [{ nodes, id: node.id }];
  const replace = (expression: SignalNode['expression']) =>
    result.push({
      nodes: nodes.map((n) => (n.id === node.id ? { ...n, expression } : n)),
      id: node.id,
    });
  const input = e.kind === 'unary' ? e.input : e.left;
  const unary = (op: UnaryOp, value = 1) => replace({ kind: 'unary', input, op, value });
  const unchanged = () => result.push({ nodes, id: input });
  if (e.kind === 'binary') {
    const binary = (op: BinaryOp) => replace({ ...e, op });
    for (const op of ['add', 'subtract', 'multiply'] as const) if (op !== e.op) binary(op);
    unchanged();
    result.push({ nodes, id: e.right });
    return result;
  }
  const v = e.value;
  switch (e.op) {
    case 'gain':
      unary('gain', -v);
      unchanged();
      if (v !== 0 && Number.isFinite(1 / v)) unary('gain', 1 / v);
      break;
    case 'offset':
      unary('offset', -v);
      unchanged();
      unary('gain', v);
      break;
    case 'shift':
      unary('shift', -v);
      unchanged();
      break;
    case 'reverse':
      unchanged();
      unary('gain', -1);
      break;
    case 'scale':
      if (node.domain === 'dt') unary('expand', Math.abs(v));
      else if (Number.isFinite(1 / v)) unary('scale', 1 / v);
      unchanged();
      unary('scale', -v);
      break;
    case 'expand':
      unary('scale', v);
      unchanged();
      break;
    case 'even':
    case 'odd':
      unary(e.op === 'even' ? 'odd' : 'even');
      unchanged();
      unary('reverse');
      break;
    case 'derivative':
    case 'difference':
    case 'periodize':
    case 'integral':
    case 'accumulate':
      unchanged();
      unary('gain', -1);
      break;
  }
  return result;
}

const format = (x: number) => String(Number(x.toPrecision(5)));
function axesFor(choices: Variant[], domain: SignalNode['domain'], view: Viewport): number[] | null {
  const lo = domain === 'ct' ? view.xMin : Math.ceil(view.xMin);
  const hi = domain === 'ct' ? view.xMax : Math.floor(view.xMax);
  if (domain === 'dt') {
    if (hi < lo || hi - lo + 1 > 100) return null;
    return Array.from({ length: hi - lo + 1 }, (_, i) => lo + i);
  }
  const coords = new Set<number>();
  for (const v of choices) {
    const h = describeHarmonic(v.nodes, v.id);
    if (h && Math.abs(h.frequency) * (hi - lo) > 24) return null;
    // Reuse the monitor's one-sided samples at jumps and features. Dense records use a value question.
    const points = sampleForPlot(v.nodes, v.id, lo, hi, 129);
    if (points.length > 768) return null;
    for (const p of points) coords.add(p.x);
    if (coords.size > 768) return null;
  }
  return [...coords].sort((a, b) => a - b);
}
function magnitude(y: number[]) {
  return Math.max(...y.map(Math.abs));
}
function distinguishable(records: number[][]): boolean {
  const scale = Math.max(...records.map(magnitude));
  if (scale === 0) return false;
  return records.every((a, i) =>
    records
      .slice(i + 1)
      .every((b) => a.some((value, k) => Math.abs(value / scale - b[k] / scale) > 0.07)),
  );
}

/** Pick a few common coordinates that distinguish the curves even in their text descriptions. */
function readingIndices(records: number[][]) {
  const indices = new Set<number>();
  for (let i = 0; i < records.length; i++) {
    for (let j = 0; j < i; j++) {
      let best = 0;
      const scale = Math.max(magnitude(records[i]), magnitude(records[j]));
      const distance = (k: number) => Math.abs(records[i][k] / scale - records[j][k] / scale);
      for (let k = 1; k < records[i].length; k++) if (distance(k) > distance(best)) best = k;
      indices.add(best);
    }
  }
  return [...indices].sort((a, b) => a - b);
}

export function chainChoices(nodes: SignalNode[], stepId: string, view: Viewport): ChainChoice[] {
  const node = nodes.find((n) => n.id === stepId);
  if (!node || node.expression.kind === 'source') return [];
  const options = variants(nodes, node);
  const xs = axesFor(options, node.domain, view);
  if (!xs?.length) return [];
  const records: number[][] = [];
  for (const [index, opt] of options.entries()) {
    const fn = compile(opt.nodes, opt.id),
      ys = xs.map(fn);
    if (!ys.every(Number.isFinite)) {
      if (index === 0) return [];
      continue;
    }
    if (records.length && !distinguishable([...records, ys])) continue;
    records.push(ys);
    if (records.length === 3) break;
  }
  if (records.length < 2) return [];
  const probes = readingIndices(records);
  const cards = records.map((ys, i) => ({
    id: 'choice-' + i,
    correct: i === 0,
    points: xs.map((x, k) => ({ x, y: ys[k] })),
    description: probes
      .map(
        (k) =>
          (node.domain === 'ct' ? 't = ' : 'n = ') +
          format(xs[k]) +
          (node.domain === 'ct' ? ' s' : '') +
          ', amplitude ' +
          format(ys[k]),
      )
      .join('. '),
  }));
  // Stable across renders and saves. The correct position varies from operation to operation.
  let hash = 2166136261;
  for (const ch of stepId + JSON.stringify(node.expression))
    hash = Math.imul(hash ^ ch.charCodeAt(0), 16777619) >>> 0;
  const start = hash % cards.length;
  return [...cards.slice(start), ...cards.slice(0, start)];
}
