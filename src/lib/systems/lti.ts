import type { Domain, Point, SignalNode } from '../signal-engine/types.ts';
import { sampleFunction } from '../signal-engine/numerical.ts';
import { compile } from '../signal-engine/graph.ts';
import { defaultParams, makeGenerator } from '../signal-engine/generators.ts';
import type { Evaluator } from '../signal-engine/generators.ts';
import { compose } from '../signal-engine/composition.ts';
import { transform } from '../signal-engine/transformations.ts';

import {
  discreteConvolution,
  sequenceValue,
  NonFiniteSequenceError,
  type FiniteSequence,
} from './finite.ts';
export { discreteConvolution, sequenceValue, type FiniteSequence } from './finite.ts';
export type System = 'gain' | 'square' | 'delay' | 'advance' | 'average' | 'clock';
export type Property = 'linearity' | 'invariance' | 'causality' | 'memory' | 'stability' | 'inverse';

export const systemNames: Record<System, string> = {
  gain: 'Gain · 2x[n]',
  square: 'Square · x[n]²',
  delay: 'Delay · x[n−1]',
  advance: 'Advance · x[n+1]',
  average: 'Average · (x[n] + x[n−1])/2',
  clock: 'Time multiplier · n x[n]',
};
export const presetLabels: Record<string, string> = {
  rectangle: 'Rectangular pulse',
  triangle: 'Triangular pulse',
  decay: 'Causal exponential',
  sine: 'Sine wave',
  impulse: 'Impulse',
  gaussian: 'Gaussian',
  step: 'Unit step',
};

export function signalInput(nodes: SignalNode[], domain: Domain, key: string): Evaluator {
  if (key.startsWith('signal:')) {
    const node = nodes.find((n) => n.id === key.slice(7) && n.domain === domain);
    if (!node) throw new Error('Choose an available signal in this domain.');
    return compile(nodes, node.id);
  }
  const generator = key === 'decay' ? 'exponential' : key;
  if (
    !['exponential', 'rectangle', 'triangle', 'sine', 'impulse', 'gaussian', 'step'].includes(generator)
  )
    throw new Error('Unknown laboratory input.');
  const g = generator as
    | 'exponential'
    | 'rectangle'
    | 'triangle'
    | 'sine'
    | 'impulse'
    | 'gaussian'
    | 'step';
  const p = defaultParams(g, domain);
  if (g === 'sine') p.frequency = domain === 'dt' ? 0.125 : 0.5;
  if (g === 'rectangle' && domain === 'ct') {
    p.width = 1;
    p.center = 0.5;
  }
  const evaluate = makeGenerator(g, domain, p);
  return key === 'decay' ? (n) => (n < 0 ? 0 : evaluate(n)) : evaluate;
}

export function applySystem(type: System, x: Evaluator): Evaluator {
  switch (type) {
    case 'gain':
      return transform('gain', 2, x);
    case 'square':
      return compose('multiply', x, x);
    case 'delay':
      return transform('shift', 1, x);
    case 'advance':
      return transform('shift', -1, x);
    case 'average':
      return transform('gain', 0.5, compose('add', x, transform('shift', 1, x)));
    case 'clock':
      return (n) => n * x(n);
  }
}

const facts: Record<Property, Record<System, string>> = {
  linearity: {
    gain: 'A fixed gain distributes over sums and scalar multiples.',
    square: 'Squaring a sum creates a cross term. Doubling an input quadruples its squared output.',
    delay: 'A fixed delay commutes with addition and scaling.',
    advance: 'Advancing the sample index commutes with addition and scaling.',
    average: 'The sum of two fixed linear taps is linear.',
    clock: 'At a given index the factor n multiplies both sides of superposition.',
  },
  invariance: {
    gain: 'The gain is independent of the sample index.',
    square: 'The same squaring operation acts at every index.',
    delay: 'Shifting the input and delaying it by one sample commute.',
    advance: 'Shifting the input and advancing it by one sample commute.',
    average: 'The two fixed offsets move with the input.',
    clock:
      'The two paths use n and n−d as their multipliers. A nonzero shift generally changes the output.',
  },
  causality: {
    gain: 'The output uses only the present input.',
    square: 'The output uses only the present input.',
    delay: 'Strictly causal. The output uses only x[n−1].',
    advance: 'Noncausal. The value at n requires x[n+1].',
    average: 'The average uses the present and previous samples.',
    clock: 'The multiplier is known and only the present input is required.',
  },
  memory: {
    gain: 'Memoryless. The present input determines the output.',
    square: 'Memoryless. A single input sample determines its square.',
    delay: 'Has memory. The preceding sample determines the output.',
    advance: 'Has memory. The following sample determines the output.',
    average: 'Has memory. The preceding input contributes half of the output.',
    clock: 'Memoryless. The known index and the present input determine the output.',
  },
  stability: {
    gain: 'BIBO stable. An input bounded by M gives an output bounded by 2M.',
    square: 'BIBO stable. An input bounded by M gives an output bounded by M².',
    delay: 'BIBO stable. A delay preserves the input bound.',
    advance: 'BIBO stable. An advance preserves the input bound.',
    average: 'BIBO stable. Its two impulse-response coefficients have absolute sum 1.',
    clock: 'BIBO unstable. The bounded input x[n] = 1 produces y[n] = n for all integers.',
  },
  inverse: {
    gain: 'Recover x[n] by dividing y[n] by two.',
    square: 'Two distinct inputs x and −x always have the same square.',
    delay: 'Recover x[n] by reading y[n+1] on a two-sided sequence.',
    advance: 'Recover x[n] by reading y[n−1] on a two-sided sequence.',
    average:
      'The alternating sequence (−1)ⁿ lies in the null space. Adding it leaves the averages identical.',
    clock: 'The value of x[0] is lost because its output is multiplied by zero.',
  },
};

export function testProperty(
  type: System,
  property: Property,
  x: Evaluator,
  z: Evaluator,
  a = 1,
  b = 1,
  shift = 2,
) {
  const T = (input: Evaluator) => applySystem(type, input);
  let left: Evaluator, right: Evaluator, labels: [string, string], measure: string;
  let summary = facts[property][type];
  switch (property) {
    case 'linearity':
      left = T(compose('add', transform('gain', a, x), transform('gain', b, z)));
      right = compose('add', transform('gain', a, T(x)), transform('gain', b, T(z)));
      labels = ['T{ax + bz}', 'aT{x} + bT{z}'];
      measure = 'Peak tested difference';
      break;
    case 'invariance':
      left = T(transform('shift', shift, x));
      right = transform('shift', shift, T(x));
      labels = ['T{x[n−d]}', 'y[n−d]'];
      measure = 'Peak tested difference';
      break;
    case 'causality':
    case 'memory': {
      const second: Evaluator = (k) => x(k) + ((property === 'memory' ? k !== 0 : k > 0) ? 1 : 0);
      left = T(x);
      right = T(second);
      labels = ['Output for input A', 'Output for input B'];
      measure = 'Output difference at n = 0';
      break;
    }
    case 'stability':
      left = () => 1;
      right = T(left);
      labels = ['Bounded input', 'System output'];
      measure = 'Largest observed |output|';
      break;
    case 'inverse':
      if (type === 'gain' || type === 'delay' || type === 'advance') {
        left = x;
        right =
          type === 'gain'
            ? transform('gain', 0.5, T(x))
            : transform('shift', type === 'delay' ? -1 : 1, T(x));
        labels = ['Original input', 'Recovered input'];
        measure = 'Peak recovery error';
      } else {
        const first: Evaluator = type === 'square' ? () => 1 : x;
        const second: Evaluator =
          type === 'square'
            ? () => -1
            : type === 'average'
              ? (k) => first(k) + (k % 2 === 0 ? 1 : -1)
              : (k) => first(k) + (k === 0 ? 1 : 0);
        left = T(first);
        right = T(second);
        labels = ['Output for input A', 'Output for input B'];
        measure = 'Peak output difference';
        if (type === 'square') summary += ' The displayed inputs are +1 and −1.';
      }
  }
  const indices = Array.from({ length: 25 }, (_, i) => i - 12);
  const first = indices.map((n) => ({ x: n, y: left(n) })),
    second = indices.map((n) => ({ x: n, y: right(n) }));
  const difference =
    property === 'stability'
      ? Math.max(...second.map((p) => Math.abs(p.y)))
      : property === 'causality' || property === 'memory'
        ? Math.abs(left(0) - right(0))
        : Math.max(...first.map((p, i) => Math.abs(p.y - second[i].y)));
  return { first, second, labels, difference, measure, summary };
}

export function sequencePoints(s: FiniteSequence): Point[] {
  return s.values.map((y, i) => ({ x: s.start + i, y }));
}
export function discreteFrame(x: FiniteSequence, h: FiniteSequence, n: number) {
  if (!Number.isSafeInteger(n)) throw new Error('Choose an integer output index.');
  const xf = sequenceValue(x),
    hf = sequenceValue(h);
  const lo =
    Math.min(x.start, h.start, -h.start - h.values.length + 1, n - h.start - h.values.length + 1) - 1;
  const hi =
    Math.max(x.start + x.values.length - 1, h.start + h.values.length - 1, -h.start, n - h.start) + 1;
  if (hi - lo > 8192) throw new Error('Choose closer sequence origins for this view.');
  return overlapFrame(
    xf,
    hf,
    Array.from({ length: hi - lo + 1 }, (_, i) => i + lo),
    n,
    1,
  );
}
function overlapFrame(x: Evaluator, h: Evaluator, grid: number[], time: number, weight: number) {
  const input: Point[] = [],
    original: Point[] = [],
    reversed: Point[] = [],
    shifted: Point[] = [],
    product: Point[] = [];
  let sum = 0;
  for (const k of grid) {
    const v = x(k),
      w = h(time - k),
      p = v * w;
    input.push({ x: k, y: v });
    original.push({ x: k, y: h(k) });
    reversed.push({ x: k, y: h(-k) });
    shifted.push({ x: k, y: w });
    product.push({ x: k, y: p });
    sum += p;
  }
  return { input, original, reversed, shifted, product, value: sum * weight };
}

export function ctConvolver(x: Evaluator, h: Evaluator, min: number, max: number, cells: number) {
  if (
    !Number.isFinite(min) ||
    !Number.isFinite(max) ||
    !(max > min) ||
    !Number.isFinite(max - min) ||
    !Number.isSafeInteger(cells) ||
    cells < 2 ||
    cells > 16384
  )
    throw new Error('Choose a finite integration window and 2–16,384 cells.');
  const spacing = (max - min) / cells;
  const grid = Array.from({ length: cells }, (_, i) => min + (i + 0.5) * spacing);
  const samples = grid.map(x);
  return {
    spacing,
    frame: (t: number) => overlapFrame(x, h, grid, t, spacing),
    at: (t: number) => {
      let total = 0;
      for (let i = 0; i < cells; i++) total += samples[i] * h(t - grid[i]);
      return total * spacing;
    },
  };
}

export type ContinuousModel = { order: 1; tau: number } | { order: 2; omega: number; zeta: number };
function validateContinuous(m: ContinuousModel) {
  if (
    m.order === 1
      ? !Number.isFinite(m.tau) || m.tau <= 0
      : !Number.isFinite(m.omega) || m.omega <= 0 || !Number.isFinite(m.zeta) || m.zeta < 0
  )
    throw new Error('Choose positive time/frequency constants and nonnegative damping.');
}
/** Fixed-step RK4 for the state [y,y′] or scalar y. The model starts at time zero. */
export function continuousResponse(
  m: ContinuousModel,
  x: Evaluator,
  end: number,
  steps: number,
  y0 = 0,
  v0 = 0,
): Point[] {
  validateContinuous(m);
  if (
    !Number.isFinite(end) ||
    end <= 0 ||
    !Number.isInteger(steps) ||
    steps < 1 ||
    steps > 32768 ||
    ![y0, v0].every(Number.isFinite)
  )
    throw new Error('Invalid solver grid or initial condition.');
  const dt = end / steps,
    states: Point[] = [{ x: 0, y: y0 }];
  let y = y0,
    v = v0;
  const derivative = (t: number, state: number, velocity: number): [number, number] =>
    m.order === 1
      ? [(x(t) - state) / m.tau, 0]
      : [velocity, m.omega ** 2 * (x(t) - state) - 2 * m.zeta * m.omega * velocity];
  for (let i = 0; i < steps; i++) {
    const t = i * dt,
      [k1, u1] = derivative(t, y, v);
    const [k2, u2] = derivative(t + dt / 2, y + (k1 * dt) / 2, v + (u1 * dt) / 2);
    const [k3, u3] = derivative(t + dt / 2, y + (k2 * dt) / 2, v + (u2 * dt) / 2);
    const [k4, u4] = derivative(t + dt, y + k3 * dt, v + u3 * dt);
    y += (dt * (k1 + 2 * k2 + 2 * k3 + k4)) / 6;
    v += (dt * (u1 + 2 * u2 + 2 * u3 + u4)) / 6;
    states.push({ x: (i + 1) * dt, y });
  }
  return states;
}
export function continuousImpulse(m: ContinuousModel): Evaluator {
  validateContinuous(m);
  if (m.order === 1) return (t) => (t < 0 ? 0 : Math.exp(-t / m.tau) / m.tau);
  const { omega: w, zeta: z } = m;
  if (z === 1) return (t) => (t < 0 ? 0 : w * w * t * Math.exp(-w * t));
  if (z < 1) {
    const wd = w * Math.sqrt(1 - z * z);
    return (t) => (t < 0 ? 0 : ((w * w) / wd) * Math.exp(-z * w * t) * Math.sin(wd * t));
  }
  const d = Math.sqrt(z * z - 1),
    p = -w / (z + d),
    q = -w * (z + d);
  return (t) => (t < 0 ? 0 : (w * w * Math.exp(p * t) * -Math.expm1((q - p) * t)) / (p - q));
}
export function continuousMagnitude(m: ContinuousModel, frequencyHz: number): number {
  validateContinuous(m);
  const w = 2 * Math.PI * frequencyHz;
  return m.order === 1
    ? 1 / Math.hypot(1, w * m.tau)
    : 1 / Math.hypot(1 - (w / m.omega) ** 2, (2 * m.zeta * w) / m.omega);
}

/** y[n] = x[n] + (a+b)y[n−1] − ab y[n−2], b = 0 gives first order. */
export function discreteResponse(
  a: number,
  b: number,
  x: Evaluator,
  count: number,
  yMinus1 = 0,
  yMinus2 = 0,
): Point[] {
  if (
    ![a, b, yMinus1, yMinus2].every(Number.isFinite) ||
    !Number.isInteger(count) ||
    count < 1 ||
    count > 8192
  )
    throw new Error('Invalid recurrence or record length.');
  let previous = yMinus1,
    older = yMinus2;
  return Array.from({ length: count }, (_, n) => {
    const y = x(n) + (a + b) * previous - a * b * older;
    older = previous;
    previous = y;
    return { x: n, y };
  });
}
export function discreteMagnitude(a: number, b: number, cyclesPerSample: number) {
  const u = 2 * Math.PI * cyclesPerSample,
    c = Math.cos(u),
    s = Math.sin(u);
  return 1 / (Math.hypot(1 - a * c, a * s) * Math.hypot(1 - b * c, b * s));
}

export type Block = 'gain' | 'delay' | 'difference' | 'accumulate' | 'integrate' | 'differentiate';
export type Topology = 'cascade' | 'parallel' | 'feedback';
/** Samples on a uniform grid with zero history; feedback adds an explicit one-step delay. */
export function blockNetwork(
  input: Point[],
  one: Block,
  two: Block,
  topology: Topology,
  gain: number,
  dt: number,
): Point[] {
  if (!Number.isFinite(gain) || !Number.isFinite(dt) || dt <= 0)
    throw new Error('Use a finite gain and positive step.');
  const block = (kind: Block) => {
    let prior = 0,
      total = 0,
      index = 0;
    return (x: number) => {
      let y: number;
      switch (kind) {
        case 'gain':
          y = gain * x;
          break;
        case 'delay':
          y = prior;
          break;
        case 'difference':
          y = x - prior;
          break;
        case 'accumulate':
          total += x;
          y = total;
          break;
        case 'differentiate':
          y = index === 0 ? 0 : (x - prior) / dt;
          break;
        case 'integrate':
          if (index > 0) total += ((prior + x) * dt) / 2;
          y = total;
          break;
      }
      prior = x;
      index++;
      return y;
    };
  };
  const A = block(one),
    B = block(two);
  let feedback = 0;
  return input.map((p) => {
    const value =
      topology === 'cascade' ? B(A(p.y)) : topology === 'parallel' ? A(p.y) + B(p.y) : A(p.y - feedback);
    if (topology === 'feedback') feedback = B(value);
    return { x: p.x, y: value };
  });
}

export type ConvolutionLaw = 'commutative' | 'associative' | 'distributive' | 'identity' | 'shift';
function addSequences(a: FiniteSequence, b: FiniteSequence): FiniteSequence {
  const start = Math.min(a.start, b.start),
    end = Math.max(a.start + a.values.length - 1, b.start + b.values.length - 1);
  const af = sequenceValue(a),
    bf = sequenceValue(b);
  if (end - start > 4095) throw new Error('Choose closer origins for the finite sum.');
  return {
    start,
    values: Array.from({ length: end - start + 1 }, (_, i) => af(start + i) + bf(start + i)),
  };
}
function computeConvolutionLaw(x: FiniteSequence, h: FiniteSequence, law: ConvolutionLaw) {
  const g = { start: -1, values: [1, 0.5] },
    conv = discreteConvolution;
  let first: FiniteSequence, second: FiniteSequence, labels: [string, string];
  switch (law) {
    case 'commutative':
      first = conv(x, h);
      second = conv(h, x);
      labels = ['x ∗ h', 'h ∗ x'];
      break;
    case 'associative':
      first = conv(conv(x, h), g);
      second = conv(x, conv(h, g));
      labels = ['(x ∗ h) ∗ g', 'x ∗ (h ∗ g)'];
      break;
    case 'distributive':
      first = conv(x, addSequences(h, g));
      second = addSequences(conv(x, h), conv(x, g));
      labels = ['x ∗ (h + g)', 'x ∗ h + x ∗ g'];
      break;
    case 'identity':
      first = conv(x, { start: 0, values: [1] });
      second = x;
      labels = ['x ∗ δ', 'x'];
      break;
    case 'shift':
      first = conv({ ...x, start: x.start + 2 }, h);
      second = conv(x, h);
      second = { ...second, start: second.start + 2 };
      labels = ['x[n−2] ∗ h[n]', '(x ∗ h)[n−2]'];
      break;
  }
  const a = sequenceValue(first),
    b = sequenceValue(second);
  const lo = Math.min(first.start, second.start),
    hi = Math.max(first.start + first.values.length - 1, second.start + second.values.length - 1);
  let error = 0;
  for (let i = lo; i <= hi; i++) error = Math.max(error, Math.abs(a(i) - b(i)));
  return { first: sequencePoints(first), second: sequencePoints(second), error, labels };
}

export function checkConvolutionLaw(x: FiniteSequence, h: FiniteSequence, law: ConvolutionLaw) {
  try {
    return computeConvolutionLaw(x, h, law);
  } catch (error) {
    if (!(error instanceof NonFiniteSequenceError)) throw error;
    return {
      first: [] as Point[],
      second: [] as Point[],
      labels: ['First path', 'Second path'] as [string, string],
      error: NaN,
    };
  }
}

export function continuousConvolutionExperiment(
  x: Evaluator,
  h: Evaluator,
  halfWindow: number,
  cells: number,
) {
  const evaluator = ctConvolver(x, h, -halfWindow, halfWindow, cells);
  return { ...evaluator, curve: sampleFunction(evaluator.at, 'ct', -2, 2, 81) };
}

export function lessonRecord(nodes: SignalNode[], key: string): FiniteSequence {
  if (key.startsWith('signal:')) {
    const fn = signalInput(nodes, 'dt', key);
    const points = sampleFunction(fn, 'dt', -6, 6, 13);
    if (!points.every((p) => Number.isFinite(p.y)))
      throw new Error('The selected record contains an out-of-range sample.');
    return { start: -6, values: points.map((p) => p.y) };
  }
  switch (key) {
    case 'impulse':
      return { start: 0, values: [1] };
    case 'box':
      return { start: 0, values: [1, 1, 1] };
    case 'average':
      return { start: 0, values: [1 / 3, 1 / 3, 1 / 3] };
    case 'vary':
      return { start: -2, values: [0, 1, 2, 1, -1] };
    default:
      throw new Error('Choose an available finite record.');
  }
}

export type EquationModel =
  | { domain: 'ct'; model: ContinuousModel }
  | { domain: 'dt'; order: 1 | 2; a: number; b: number };
export function observeEquation(x: Evaluator, system: EquationModel, y0: number, v0: number) {
  if (system.domain === 'dt') {
    const { a, b, order } = system,
      pole2 = order === 2 ? b : 0,
      count = 33;
    return {
      response: discreteResponse(a, pole2, x, count, y0, v0),
      input: sampleFunction(x, 'dt', 0, count - 1, count),
      impulse: discreteResponse(a, pole2, signalInput([], 'dt', 'impulse'), count),
      spacing: 1,
      formula: order === 1 ? 'y[n] = x[n] + a y[n−1]' : 'y[n] = x[n] + (a+b)y[n−1] − ab y[n−2]',
    };
  }
  const { model } = system,
    end = 8,
    steps = 640;
  return {
    response: continuousResponse(model, x, end, steps, y0, v0),
    input: sampleFunction(x, 'ct', 0, end, steps + 1),
    impulse: sampleFunction(continuousImpulse(model), 'ct', 0, end, steps + 1),
    spacing: end / steps,
    formula: model.order === 1 ? 'τ y′(t) + y(t) = x(t)' : 'y″(t) + 2ζω₀ y′(t) + ω₀² y(t) = ω₀² x(t)',
  };
}

/** Steady-state gain is defined here only for BIBO-stable examples. */
export function equationProbe(system: EquationModel, frequency: number): number | null {
  if (system.domain === 'dt') {
    const b = system.order === 2 ? system.b : 0;
    return Math.abs(system.a) < 1 && Math.abs(b) < 1 ? discreteMagnitude(system.a, b, frequency) : null;
  }
  return system.model.order === 1 || system.model.zeta > 0
    ? continuousMagnitude(system.model, frequency)
    : null;
}
