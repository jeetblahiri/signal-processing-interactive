import { predictionNumber } from './prediction-number.ts';
import { equation } from './equations.ts';
import { featureCoordinates } from './features.ts';
import { paramSpecs } from './generators.ts';
import { compile, indexGraph } from './graph.ts';
import { describeHarmonic } from './harmonics.ts';
import { traceSignal } from './trace.ts';
import type { Domain, Segment, SignalNode, Viewport } from './types.ts';

export type ChainStage = {
  node: SignalNode;
  inputs: SignalNode[];
  label: string;
  localEquation: string;
  sourceEquation?: string;
  explanation: string;
};
export type ChainInputValue = { symbol: string; at: number; value: number; role: string };
export type ChainProbe = {
  at: number;
  value: number;
  inputValues: ChainInputValue[];
  contributions?: { total: number; terms: { weight: number; value: number }[] };
};
type AffineSource = { source: SignalNode; gain: number; offset: number; scale: number; shift: number };

function textNumber(value: number) {
  return String(Object.is(value, -0) ? 0 : value).replace(/-/g, '−');
}
function humanize(value: string) {
  const name = value.replace(/([a-z])([A-Z])/g, '$1 $2');
  return name[0].toUpperCase() + name.slice(1).toLowerCase();
}
function timeUnit(domain: Domain, value: number) {
  return domain === 'ct' ? 's' : Math.abs(value) === 1 ? 'sample' : 'samples';
}
function inputIds(node: SignalNode): string[] {
  const e = node.expression;
  return e.kind === 'source' ? [] : e.kind === 'binary' ? [e.left, e.right] : [e.input];
}
function labelAndReason(node: SignalNode, inputs: SignalNode[]): [string, string] {
  const e = node.expression,
    dt = node.domain === 'dt',
    variable = dt ? 'index' : 'time';
  if (e.kind === 'source') {
    let parameters: string;
    if (e.generator === 'sequence')
      parameters =
        (e.params.values as number[]).length +
        ' samples from n = ' +
        textNumber(e.params.start as number);
    else if (e.generator === 'piecewise')
      parameters = (e.params.segments as Segment[]).length + ' affine segments';
    else {
      const specs = paramSpecs(e.generator, node.domain);
      const primary = specs.filter((s) => !['phase', 'center', 'start'].includes(s.key)).slice(0, 3);
      parameters = primary
        .map(
          (s) =>
            s.label.toLowerCase() +
            ' ' +
            textNumber(e.params[s.key] as number) +
            (s.unit ? ' ' + s.unit : ''),
        )
        .join(', ');
    }
    return [
      humanize(e.generator) + ' source' + (parameters ? ' · ' + parameters : ''),
      dt
        ? 'Evaluate the stored generator at the requested integer index.'
        : 'Evaluate the stored generator at the requested time in seconds.',
    ];
  }
  const a = inputs[0].symbol;
  if (e.kind === 'binary') {
    const b = inputs[1].symbol;
    switch (e.op) {
      case 'add':
        return [
          'Add ' + a + ' and ' + b,
          'At each ' + variable + ', add the two values. Opposite signs can cancel.',
        ];
      case 'subtract':
        return [
          'Subtract ' + b + ' from ' + a,
          'At each ' +
            variable +
            ', subtract the right operand from the left operand in the recorded order.',
        ];
      case 'multiply':
        return [
          'Multiply ' + a + ' by ' + b,
          'Multiply the two input amplitudes at the same ' +
            variable +
            '. A zero in either input makes the product zero.',
        ];
      case 'convolve':
        return [
          'Convolve ' + a + ' with ' + b + ' over [' + e.window!.min + ', ' + e.window!.max + ']',
          dt
            ? 'Reverse and shift the second finite record, then sum all overlapping products.'
            : 'Reverse and shift the second record, then weight the products by the overlap of their midpoint-held cells.',
        ];
    }
  }
  const v = textNumber(e.value),
    unit = timeUnit(node.domain, e.value);
  switch (e.op) {
    case 'gain':
      return [
        'Amplitude scaling by ' + v,
        'Multiply the value of ' + a + ' by ' + v + ' at the same ' + variable + '.',
      ];
    case 'offset':
      return [
        'Amplitude shift by ' + v,
        'Add ' + v + ' to the input amplitude. Its time coordinates stay fixed.',
      ];
    case 'shift':
      return [
        'Time shift by ' + v + ' ' + unit,
        e.value > 0
          ? 'The output reads an earlier input coordinate, so each feature appears later.'
          : e.value < 0
            ? 'The output reads a later input coordinate, so each feature appears earlier.'
            : 'A zero shift uses the original input coordinate.',
      ];
    case 'reverse':
      return [
        'Reverse ' + a + ' about zero',
        'Read the input at the reflected coordinate. Positive and negative ' +
          (dt ? 'indices' : 'times') +
          ' exchange places.',
      ];
    case 'scale':
      return [
        'Time scaling by ' + v,
        'Multiply the output coordinate by ' +
          v +
          ' before reading the input.' +
          (Math.abs(e.value) > 1
            ? ' Features move closer to zero.'
            : Math.abs(e.value) < 1
              ? ' Features move farther from zero.'
              : '') +
          (e.value < 0 ? ' The negative factor also reverses time.' : ''),
      ];
    case 'expand':
      return [
        'Zero-insert expansion by ' + v,
        'Read the original sequence at n/' +
          v +
          ' on multiples of ' +
          v +
          '. Fill all other output indices with zero.',
      ];
    case 'even':
      return [
        'Extract the even part of ' + a,
        'Average the direct and reflected input readings at opposite coordinates.',
      ];
    case 'odd':
      return [
        'Extract the odd part of ' + a,
        'Subtract the reflected input reading from the direct reading, then divide by two.',
      ];
    case 'difference':
      return ['First difference of ' + a, 'Subtract the previous sample from the present sample.'];
    case 'derivative':
      return [
        'Centered derivative with step ' + v + ' s',
        'Subtract the lower probe from the upper probe and divide by twice the step size.',
      ];
    case 'periodize':
      return [
        'Repeat ' + a + ' every ' + v + ' ' + unit,
        'Wrap the requested coordinate into one period starting at ' + textNumber(e.origin ?? 0) + '.',
      ];
    case 'accumulate':
      return [
        'Accumulate ' + a + ' from index ' + v,
        'Take the signed finite sum relative to the prefix just before the anchor. The input is zero outside the saved window.',
      ];
    case 'integral':
      return [
        'Integrate ' + a + ' from ' + v + ' s',
        'Sum the signed areas between the anchor and requested time using the saved midpoint-held input cells.',
      ];
  }
}

function followAffine(node: SignalNode, parent?: AffineSource): AffineSource | undefined {
  const e = node.expression;
  if (e.kind === 'source') return { source: node, gain: 1, offset: 0, scale: 1, shift: 0 };
  if (e.kind !== 'unary' || !parent) return;
  const a = { ...parent };
  switch (e.op) {
    case 'gain':
      a.gain *= e.value;
      a.offset *= e.value;
      break;
    case 'offset':
      a.offset += e.value;
      break;
    case 'shift':
      a.shift -= a.scale * e.value;
      break;
    case 'reverse':
      a.scale = -a.scale;
      break;
    case 'scale':
      a.scale *= e.value;
      break;
    default:
      return;
  }
  if (![a.gain, a.offset, a.scale, a.shift].every(Number.isFinite) || a.scale === 0) return;
  if (node.domain === 'dt' && (!Number.isSafeInteger(a.scale) || !Number.isSafeInteger(a.shift))) return;
  return a;
}
function signed(x: number) {
  return x === 0 ? '' : (x < 0 ? ' − ' : ' + ') + textNumber(Math.abs(x));
}
function factor(x: number, v: string) {
  return x === 1 ? v : x === -1 ? '−' + v : textNumber(x) + ' · ' + v;
}
function expanded(node: SignalNode, a: AffineSource) {
  const dt = node.domain === 'dt',
    v = dt ? 'n' : 't';
  const call = (symbol: string, arg: string) => symbol + (dt ? '[' : '(') + arg + (dt ? ']' : ')');
  const argument = factor(a.scale, v) + signed(a.shift);
  return (
    call(node.symbol, v) +
    ' = ' +
    (a.gain === 0
      ? textNumber(a.offset)
      : factor(a.gain, call(a.source.symbol, argument)) + signed(a.offset))
  );
}

/** Visit each reachable node once in dependency-first, left-before-right order. */
export function chainStages(nodes: SignalNode[], targetId: string): ChainStage[] {
  const byId = indexGraph(nodes),
    stages: ChainStage[] = [],
    done = new Set<string>(),
    active = new Set<string>();
  const affine = new Map<string, AffineSource>();
  function visit(id: string): SignalNode {
    const node = byId.get(id);
    if (!node) throw new Error('A signal in this operation chain is missing.');
    if (done.has(id)) return node;
    if (active.has(id)) throw new Error('Operation chains cannot contain cycles.');
    active.add(id);
    const inputs = inputIds(node).map(visit);
    if (inputs.some((n) => n.domain !== node.domain))
      throw new Error('Chain inputs must share a time domain.');
    const model = followAffine(node, inputs.length === 1 ? affine.get(inputs[0].id) : undefined);
    const localEquation = equation(nodes, id),
      [label, explanation] = labelAndReason(node, inputs);
    const stage: ChainStage = { node, inputs, label, localEquation, explanation };
    if (model) {
      affine.set(id, model);
      stage.sourceEquation = node.expression.kind === 'source' ? localEquation : expanded(node, model);
    }
    stages.push(stage);
    active.delete(id);
    done.add(id);
    return node;
  }
  visit(targetId);
  return stages;
}

function candidateCoordinates(nodes: SignalNode[], node: SignalNode, lo: number, hi: number) {
  const dt = node.domain === 'dt',
    points = new Set<number>();
  const add = (q: number) => {
    const x = dt ? Math.round(q) : q;
    if (Number.isFinite(x) && x >= lo && x <= hi) points.add(x);
  };
  // Favor readable interior coordinates and phases before scanning for narrow support.
  for (const x of [0, 1, -1, 0.5, -0.5, 0.25, -0.25]) add(x);
  const width = hi - lo;
  for (const f of [0.5, 0.25, 0.75, 0.125, 0.375, 0.625, 0.875, 0.3819660112501051, 0, 1])
    add(lo + f * width);
  if (!dt) {
    const h = describeHarmonic(nodes, node.id);
    if (h && h.frequency !== 0) {
      for (const target of [0.25, 0.75, 0.125]) {
        const delta = target - (((h.frequency * lo) % 1) + (h.phase % 1));
        const turn = h.frequency > 0 ? delta - Math.floor(delta) : delta - Math.ceil(delta);
        add(lo + turn / h.frequency);
      }
    }
    const f = featureCoordinates(nodes, node.id, lo, hi);
    const stride = Math.max(1, Math.ceil(f.length / 64));
    for (let i = 0; i < f.length; i += stride) {
      add(f[i]);
      add((f[i] + (f[i + 1] ?? hi)) / 2);
    }
  } else if (node.expression.kind === 'source') {
    const p = node.expression.params;
    if (typeof p.center === 'number') {
      add(p.center);
      add(p.center + 1);
    }
    if (typeof p.start === 'number') {
      add(p.start);
      if (Array.isArray(p.values)) {
        const values = p.values as number[];
        const nonzero = values.findIndex((y) => y !== 0);
        if (nonzero >= 0) add(p.start + nonzero);
      }
    }
  }
  for (let i = 0; i <= 96; i++) add(lo + (i / 96) * width);
  if (dt && hi - lo <= 512) for (let n = lo; n <= hi; n++) add(n);
  return points;
}

/** The value and the immediate operand coordinates are taken from the actual engine trace. */
export function chainProbe(nodes: SignalNode[], stepId: string, view: Viewport): ChainProbe | null {
  const byId = indexGraph(nodes),
    node = byId.get(stepId);
  if (!node || !Number.isFinite(view.xMin) || !Number.isFinite(view.xMax) || view.xMin > view.xMax)
    return null;
  const dt = node.domain === 'dt',
    lo = Math.max(-1e12, dt ? Math.ceil(view.xMin) : view.xMin),
    hi = Math.min(1e12, dt ? Math.floor(view.xMax) : view.xMax);
  if (lo > hi) return null;
  const evaluate = compile(nodes, stepId),
    parents = inputIds(node).map((id) => compile(nodes, id));
  let best: number | undefined,
    score = -Infinity,
    foundNonzero = false;
  function consider(t: number) {
    const value = evaluate(t);
    if (!Number.isFinite(value)) return;
    if (value !== 0) foundNonzero = true;
    const compared = parents.map((f) => f(t));
    const active = compared.filter((v) => Number.isFinite(v) && v !== 0).length;
    const differs = compared.some(
      (v) => Number.isFinite(v) && Math.abs(v - value) > 1e-9 * Math.max(Math.abs(v), Math.abs(value)),
    );
    const rank =
      (value !== 0 ? 8 : 0) +
      (differs ? 4 : 0) +
      (parents.length ? (2 * active) / parents.length : 0) +
      (t > lo && t < hi ? 0.5 : 0);
    if (rank > score) {
      score = rank;
      best = t;
    }
  }
  for (const t of candidateCoordinates(nodes, node, lo, hi)) consider(t);
  // A narrow, transformed DT event may have no representative on a sparse candidate grid.
  if (dt && hi - lo < 16384 && !foundNonzero) {
    for (let t = lo; t <= hi && !foundNonzero; t++) consider(t);
  }
  return best === undefined ? null : chainProbeAt(nodes, stepId, best);
}

/** Read the exact stage at a chosen coordinate; table examples retain their signed, weighted contributions. */
export function chainProbeAt(nodes: SignalNode[], stepId: string, at: number): ChainProbe | null {
  const byId = indexGraph(nodes),
    node = byId.get(stepId);
  if (
    !node ||
    !Number.isFinite(at) ||
    Math.abs(at) > 1e12 ||
    (node.domain === 'dt' && !Number.isSafeInteger(at))
  )
    return null;
  const result = traceSignal(nodes, stepId, at),
    head = result.steps[0];
  if (!head || !Number.isFinite(result.value)) return null;
  const reads = head.table
    ? head.table.examples.flatMap((term, i) =>
        term.reads.map((read) => ({ ...read, role: 'Contribution ' + (i + 1) + ' · ' + read.role })),
      )
    : head.reads;
  if (reads.some((r) => !Number.isFinite(r.coordinate) || !Number.isFinite(r.value))) return null;
  const probe: ChainProbe = {
    at,
    value: result.value,
    inputValues: reads.map((r) => ({
      symbol: byId.get(r.id)!.symbol,
      at: r.coordinate,
      value: r.value,
      role: r.role,
    })),
  };
  if (head.table)
    probe.contributions = {
      total: head.table.count,
      terms: head.table.examples.map((t) => ({ weight: t.factor, value: t.contribution })),
    };
  return probe;
}

/** Accept half a percent of a nonzero expected value, or absolute error up to 1e-12 for exact zero. */
export function chainValueTolerance(expected: number) {
  return expected === 0 ? 1e-12 : Math.abs(expected) * 0.005;
}
export function gradeChainValue(answer: string, expected: number): boolean {
  const value = predictionNumber(answer);
  if (!Number.isFinite(expected) || value === undefined) return false;
  const tolerance = chainValueTolerance(expected);
  return value >= expected - tolerance && value <= expected + tolerance;
}
