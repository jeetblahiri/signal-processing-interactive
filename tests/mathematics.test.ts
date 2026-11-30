import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  analyze,
  defaultParams,
  equation,
  evaluate,
  sample,
  sampleForPlot,
  validateGraph,
} from '../src/lib/signal-engine/index.ts';
import type { Domain, Generator, Params, SignalNode, UnaryOp } from '../src/lib/signal-engine/types.ts';

function close(actual: number, expected: number, tolerance = 1e-12) {
  assert.ok(
    Math.abs(actual - expected) <= tolerance,
    'Expected ' + actual + ' within ' + tolerance + ' of ' + expected,
  );
}
function source(generator: Generator, domain: Domain = 'ct', params: Params = {}, id = 'a'): SignalNode {
  return {
    id,
    name: generator,
    symbol: id,
    color: '#333333',
    visible: true,
    domain,
    expression: {
      kind: 'source',
      generator,
      params: { ...defaultParams(generator, domain), ...params },
    },
  };
}
function unary(parent: SignalNode, op: UnaryOp, value: number, id = 'b'): SignalNode {
  return { ...parent, id, symbol: id, expression: { kind: 'unary', input: parent.id, op, value } };
}
function y(node: SignalNode, x: number) {
  return evaluate([node], node.id, x);
}

test('source definitions and units agree with analytic values', () => {
  const checks: Array<[SignalNode, number, number]> = [
    [source('sine', 'ct', { amplitude: 2, frequency: 1.5, phase: 90 }), 0, 2],
    [source('cosine', 'dt', { frequency: 1 / 3 }), 2, -0.5],
    [source('exponential', 'ct', { rate: -2 }), 0.5, 1 / Math.E],
    [source('impulse', 'dt', { amplitude: 2, center: -1 }), -1, 2],
    [source('impulse', 'dt', { amplitude: 2, center: -1 }), 0, 0],
    [source('impulse', 'ct', { amplitude: 2, width: 0.5 }), 0, 4],
    [source('step', 'ct', { center: 0.4 }), 0.39, 0],
    [source('step', 'ct', { center: 0.4 }), 0.4, 1],
    [source('ramp', 'ct', { amplitude: -2, center: -1 }), 1, -4],
    [source('rectangle', 'ct', { width: 2 }), 0.99, 1],
    [source('rectangle', 'ct', { width: 2 }), 1.01, 0],
    [source('triangle', 'ct', { center: -2, width: 4 }), -1.5, 0.75],
    [source('gaussian', 'ct', { amplitude: 2, center: -1, sigma: 2 }), 1, 2 * Math.exp(-0.5)],
    [
      source('chirp', 'ct', { frequency: 0.5, rate: 2, amplitude: 3, phase: 90 }),
      0.25,
      3 * Math.cos(2 * Math.PI * (0.125 + 0.0625)),
    ],
    [source('sequence', 'dt', { start: -2, values: [4, 5, 6] }), -1, 5],
    [source('sequence', 'dt', { start: -2, values: [4, 5, 6] }), 1, 0],
  ];
  for (const [node, coordinate, expected] of checks) close(y(node, coordinate), expected);
});

test('piecewise segments use half-open intervals, include gaps, and reject overlap', () => {
  const segments = [
    { start: -2, end: -1, slope: 2, intercept: 1 },
    { start: 0, end: 2, slope: 0, intercept: -3 },
  ];
  const signal = source('piecewise', 'ct', { segments });
  for (const [x, expected] of [
    [-3, 0],
    [-2, -3],
    [-1.5, -2],
    [-1, 0],
    [0, -3],
    [2, 0],
  ])
    close(y(signal, x), expected);
  assert.throws(() =>
    validateGraph([source('piecewise', 'ct', { segments: [...segments, segments[0]] })]),
  );
});

test('negatively scaled and shifted continuous signals preserve transformation order', () => {
  const ramp = source('ramp', 'ct', { amplitude: 3, center: -1 });
  const shift = unary(ramp, 'shift', 0.5);
  const scale = unary(shift, 'scale', -2, 'c');
  const gain = unary(scale, 'gain', 2, 'd');
  const offset = unary(gain, 'offset', -4, 'e');
  const graph = [ramp, shift, scale, gain, offset];
  for (const t of [-1, 0, 0.25, 1]) close(evaluate(graph, 'e', t), 6 * Math.max(0, -2 * t + 0.5) - 4);
  assert.ok(equation(graph, 'e').length > 4);
});

test('discrete-time decimation, zero insertion, reversal and exact integer shifting', () => {
  const node = source('sequence', 'dt', { start: -1, values: [7, 4, 2, 5, 3] });
  const decimate = unary(node, 'scale', 2);
  const expand = unary(node, 'expand', 3);
  const reverse = unary(node, 'reverse', 1);
  const shift = unary(node, 'shift', -1);
  assert.deepEqual(
    [0, 1, 2].map((n) => evaluate([node, decimate], 'b', n)),
    [4, 5, 0],
  );
  assert.deepEqual(
    [-3, -2, 0, 2, 3].map((n) => evaluate([node, expand], 'b', n)),
    [7, 0, 4, 0, 2],
  );
  close(evaluate([node, reverse], 'b', 1), 7);
  close(evaluate([node, shift], 'b', 0), 2);
  for (const invalid of [
    unary(node, 'shift', 0.5),
    unary(node, 'scale', 1.5),
    unary(node, 'scale', 0),
    unary(node, 'expand', -1),
  ])
    assert.throws(() => validateGraph([node, invalid]));
});

test('even and odd branches reconstruct asymmetric signals and satisfy reflection identities', () => {
  for (const node of [source('step'), source('sequence', 'dt', { start: -1, values: [2, -3, 7] })]) {
    const even = unary(node, 'even', 0, 'e'),
      odd = unary(node, 'odd', 0, 'o');
    const graph = [node, even, odd];
    for (const t of [-3, -1, 0, 1, 3]) {
      const pe = evaluate(graph, 'e', t),
        po = evaluate(graph, 'o', t);
      close(pe + po, evaluate(graph, node.id, t));
      close(pe, evaluate(graph, 'e', -t));
      close(po, -evaluate(graph, 'o', -t));
    }
  }
});

test('addition, signed subtraction, and multiplication distinguish operand ordering', () => {
  const a = source('step', 'ct', { amplitude: 3 }, 'a'),
    b = source('ramp', 'ct', { amplitude: 2 }, 'b');
  for (const [op, expected] of [
    ['add', 7],
    ['subtract', -1],
    ['multiply', 12],
  ] as const) {
    const result: SignalNode = {
      ...a,
      id: 'r',
      symbol: 'r',
      expression: { kind: 'binary', left: 'a', right: 'b', op },
    };
    close(evaluate([a, b, result], 'r', 2), expected);
  }
});

test('unit-energy and power reference cases distinguish CT integration and DT summation', () => {
  const sine = source('sine', 'ct', { amplitude: 2, frequency: 1 });
  const ct = analyze([sine], sine.id, -1, 1);
  close(ct.energy, 4, 1e-6);
  close(ct.power, 2, 1e-6);
  close(ct.rms, Math.SQRT2, 1e-6);
  close(ct.peak, 2, 1e-5);
  const sequence = source('sequence', 'dt', { start: -1, values: [2, -3, 7] });
  const dt = analyze([sequence], sequence.id, -1.4, 1.9);
  close(dt.energy, 62);
  close(dt.power, 62 / 3);
  close(dt.rms, Math.sqrt(62 / 3));
  close(dt.peak, 7);
  const longer = analyze([sequence], sequence.id, -3, 3);
  close(longer.energy, 62);
  close(longer.power, 62 / 7);
});

test('continuous approximation of the impulse has area equal to its specified weight', () => {
  const unitArea = source('impulse', 'ct', { amplitude: 1.5, width: 0.5 });
  const points = sample([unitArea], 'a', -1, 1, 1025);
  const integral = points
    .slice(1)
    .reduce((sum, p, i) => sum + ((p.x - points[i].x) * (p.y + points[i].y)) / 2, 0);
  close(integral, 1.5);
});

test('period estimates agree with sinusoidal recurrence and integer index restrictions', () => {
  const cases: Array<[SignalNode, number]> = [
    [source('cosine', 'ct', { frequency: 2 }), 0.5],
    [source('sine', 'dt', { frequency: 3 / 8 }), 8],
    [source('cosine', 'dt', { frequency: 2 / 5 }), 5],
  ];
  for (const [signal, period] of cases) {
    assert.ok(
      analyze([signal], signal.id, -8, 8).period.includes(String(period)),
      'Period label should contain ' + period,
    );
    for (const x of [-2, 0, 2]) close(y(signal, x), y(signal, x + period));
  }
});

test('plot sampling includes both CT endpoints and only integer DT indices', () => {
  const node = source('sine');
  const ct = sample([node], node.id, 1, 2, 3);
  assert.deepEqual(
    ct.map((p) => p.x),
    [1, 1.5, 2],
  );
  const dtNode = source('ramp', 'dt');
  assert.deepEqual(
    sample([dtNode], dtNode.id, -1.9, 2.1, 63).map((p) => p.x),
    [-1, 0, 1, 2],
  );
});

test('parity and causality distinguish mathematical support from finite evidence', () => {
  const sine = source('sine'),
    cosine = source('cosine'),
    step = source('step');
  assert.match(analyze([sine], 'a', -1, 1).symmetry, /odd/i);
  assert.match(analyze([cosine], 'a', -1, 1).symmetry, /even/i);
  assert.match(analyze([step], 'a', 1, 2).causality, /^causal$/i);
  const delayedEvidence = source('sequence', 'dt', { start: -100, values: [1, 0] });
  assert.match(analyze([delayedEvidence], 'a', -1, 1).causality, /noncausal/i);
  const earlyRamp = source('ramp', 'dt', { center: -1 });
  // At n = -1 the ramp equals zero; its first nonzero sample lies at n = 0.
  assert.match(analyze([earlyRamp], 'a', -1, 1).causality, /^causal$/i);
  assert.match(analyze([sine], 'a', -1, 1).classification, /power/i);
  assert.match(analyze([delayedEvidence], 'a', -1, 1).classification, /energy/i);
  const zero = source('sine', 'dt', { frequency: 0.5 });
  assert.match(analyze([zero], 'a', -1, 1).classification, /zero/i);
  const even = unary(step, 'even', 0);
  assert.match(analyze([step, even], 'b', 1, 2).period, /undetermined/i);
  assert.match(analyze([step, even], 'b', 1, 2).symmetry, /even/i);
});

test('Gaussian integral and off-grid ramp reproduce independent continuous energy estimates', () => {
  const gaussian = source('gaussian', 'ct', { amplitude: 1.2, sigma: 0.4 });
  const full = analyze([gaussian], 'a', -4, 4);
  close(full.energy, 1.2 ** 2 * 0.4 * Math.sqrt(Math.PI), 1e-12);
  const ramp = source('ramp', 'ct', { amplitude: 2, center: 0.1 });
  // Integrand 4(t−0.1)² starts inside the interval.
  close(analyze([ramp], 'a', -0.5, 1.3).energy, (4 * 1.2 ** 3) / 3, 2e-7);
});

test('period inference for compositions provides a common period, including sampled decimation', () => {
  const a = source('sine', 'ct', { frequency: 1.5 }, 'a');
  const b = source('cosine', 'ct', { frequency: 1 }, 'b');
  const c: SignalNode = {
    ...a,
    id: 'c',
    symbol: 'c',
    expression: { kind: 'binary', op: 'add', left: 'a', right: 'b' },
  };
  assert.match(analyze([a, b, c], 'c', -1, 1).period, /2 s/);
  const slow = source('cosine', 'dt', { frequency: 3 / 8 });
  const fast = unary(slow, 'scale', 2);
  assert.match(analyze([slow, fast], 'b', -12, 12).period, /4/);
  const noSmallPeriod = source('sine', 'dt', { frequency: Math.SQRT2 / 3 });
  assert.match(analyze([noSmallPeriod], 'a', -5, 5).period, /undetermined/i);
});

test('narrow off-grid impulses survive temporal transforms in both the plot and energy estimate', () => {
  const pulse = source('impulse', 'ct', { amplitude: 1, center: 0.12345678, width: 0.00011 });
  const shift = unary(pulse, 'shift', -0.3);
  const scale = unary(shift, 'scale', -2, 'c');
  const graph = [pulse, shift, scale];
  const measured = analyze(graph, 'c', -1, 1);
  close(measured.energy, 1 / (2 * 0.00011), 1e-7);
  close(measured.peak, 1 / 0.00011, 1e-7);
  const drawing = sampleForPlot(graph, 'c', -1, 1, 513);
  assert.ok(drawing.some((point) => Math.abs(point.y - 1 / 0.00011) < 1e-7));
  assert.ok(drawing.every((point, i) => !i || drawing[i - 1].x < point.x));
});

test('a single interval endpoint can affect peak while having zero continuous energy', () => {
  const step = source('step');
  close(analyze([step], 'a', -1, 0).energy, 0);
  close(analyze([step], 'a', -1, 0).peak, 1);
  const rectangle = source('rectangle', 'ct', { width: 2, center: 1 });
  close(analyze([rectangle], 'a', 2, 3).energy, 0);
  close(analyze([rectangle], 'a', 2, 3).peak, 0.5);
});

test('analytic harmonic estimates avoid aliasing on the numerical analysis grid', () => {
  const tone = source('sine', 'ct', { frequency: 4096, amplitude: 2 });
  const offset = unary(tone, 'offset', 3);
  const reverse = unary(offset, 'reverse', 1, 'c');
  const graph = [tone, offset, reverse];
  const result = analyze(graph, 'c', 0, 1);
  // x(t) = 3 − 2 sin(2π × 4096t). The mean square over an exact number of periods is 9 + 4/2.
  close(result.energy, 11, 1e-9);
  close(result.power, 11, 1e-9);
  close(result.peak, 5);
});
