import test from 'node:test';
import assert from 'node:assert/strict';
import {
  blockNetwork,
  checkConvolutionLaw,
  continuousImpulse,
  continuousMagnitude,
  continuousResponse,
  ctConvolver,
  discreteConvolution,
  discreteFrame,
  discreteMagnitude,
  discreteResponse,
  sequenceValue,
  signalInput,
  systemNames,
  testProperty,
} from '../src/lib/systems/lti.ts';
import type { ConvolutionLaw, System } from '../src/lib/systems/lti.ts';
function close(actual: number, expected: number, tolerance = 1e-9) {
  assert.ok(Math.abs(actual - expected) <= tolerance, actual + ' differs from ' + expected);
}
const x = { start: -1, values: [1, 2, 1] },
  h = { start: 0, values: [0.5, 0.5] };
test('Finite DT convolution preserves signed start indices and the output at each slide equals the full sum', () => {
  assert.deepEqual(discreteConvolution(x, h), { start: -1, values: [0.5, 1.5, 1.5, 0.5] });
  const output = sequenceValue(discreteConvolution(x, h));
  for (let n = -4; n <= 5; n++) {
    const f = discreteFrame(x, h, n);
    close(f.value, output(n));
    close(
      f.value,
      f.product.reduce((sum, p) => sum + p.y, 0),
    );
  }
  assert.throws(() => discreteFrame(x, h, 1.2));
  assert.throws(() => discreteConvolution({ start: 0, values: [] }, h));
});
test('Finite convolution identities compare both origins and values', () => {
  const laws: ConvolutionLaw[] = ['commutative', 'associative', 'distributive', 'identity', 'shift'];
  for (const law of laws) {
    close(checkConvolutionLaw(x, h, law).error, 0);
  }
});
test('Rectangular CT convolution gives overlap area and is invariant under exchanging x and h', () => {
  const rect = signalInput([], 'ct', 'rectangle'),
    shifted = (t: number) => rect(t - 0.5);
  const conv = ctConvolver(rect, shifted, -3, 3, 240);
  for (const t of [-1, 0.5, 0.75, 1, 1.5, 1.75, 2, 2.5, 3]) {
    const exact = Math.max(0, 1 - Math.abs(t - 1.5));
    close(conv.at(t), exact);
    close(conv.frame(t).value, exact);
    close(ctConvolver(shifted, rect, -3, 3, 240).at(t), exact);
  }
});
test('CT exponential convolution approaches t exp(−t) with explicit finite integration bounds', () => {
  const x = signalInput([], 'ct', 'decay'),
    c = ctConvolver(x, x, -1, 4, 1000);
  for (const t of [0, 0.5, 1, 2, 3]) close(c.at(t), t * Math.exp(-t), 2e-12);
  assert.throws(() => ctConvolver(x, x, 2, -2, 10));
  assert.throws(() => ctConvolver(x, x, -2, 2, 1));
});
test('Property probes find nonlinear, time-varying, memory and advance counterexamples', () => {
  const one = () => 1,
    triangle = signalInput([], 'dt', 'triangle');
  assert.ok(testProperty('square', 'linearity', one, one).difference > 1.9);
  for (const k of Object.keys(systemNames) as System[]) {
    if (k !== 'square') close(testProperty(k, 'linearity', one, triangle, 2, 0.5).difference, 0);
    if (k !== 'clock') close(testProperty(k, 'invariance', triangle, one).difference, 0);
    if (k !== 'advance') close(testProperty(k, 'causality', triangle, one).difference, 0);
    close(testProperty(k, 'inverse', triangle, one).difference, 0);
  }
  close(testProperty('clock', 'invariance', one, one, 1, 1, 2).difference, 2);
  close(testProperty('advance', 'causality', one, one).difference, 1);
  close(testProperty('average', 'memory', one, one).difference, 0.5);
  close(testProperty('clock', 'stability', one, one).difference, 12);
});
test('First-order RK4 matches zero-state and nonzero-state exponential responses', () => {
  const m = { order: 1 as const, tau: 0.75 },
    grid = continuousResponse(m, () => 1, 4, 400, 0.2);
  for (const p of grid) close(p.y, 1 - 0.8 * Math.exp(-p.x / 0.75), 1e-9);
  close(continuousImpulse(m)(0.75), Math.exp(-1) / 0.75);
  close(continuousMagnitude(m, 1 / (2 * Math.PI * 0.75)), 1 / Math.sqrt(2));
  assert.throws(() => continuousResponse({ order: 1, tau: 0 }, () => 0, 1, 10));
});
test('Second-order step, causal impulse, resonant magnitude and all damping branches', () => {
  const m = { order: 2 as const, omega: 2, zeta: 1 },
    response = continuousResponse(m, () => 1, 3, 600);
  for (const p of response) close(p.y, 1 - (1 + 2 * p.x) * Math.exp(-2 * p.x), 1e-9);
  for (const zeta of [0, 0.4, 1, 1.7]) {
    const model = { ...m, zeta };
    const impulse = continuousImpulse(model);
    close(impulse(-1), 0);
    const homogeneous = continuousResponse(model, () => 0, 2, 500, 0, 4);
    for (const p of homogeneous) close(p.y, impulse(p.x), 1.8e-8);
  }
  assert.equal(continuousMagnitude({ ...m, zeta: 0 }, 2 / (2 * Math.PI)), Infinity);
});
test('Causal recurrence agrees with pole powers, initial state and frequency response', () => {
  const delta = signalInput([], 'dt', 'impulse');
  for (const p of discreteResponse(0.5, 0, delta, 10)) close(p.y, 0.5 ** p.x);
  const result = discreteResponse(0.5, 0.25, delta, 12);
  for (const p of result) close(p.y, (0.5 ** (p.x + 1) - 0.25 ** (p.x + 1)) / 0.25);
  close(discreteResponse(0.5, 0.25, () => 0, 1, 2, 1)[0].y, 1.375);
  close(discreteMagnitude(0.5, 0.25, 0), 1 / (0.5 * 0.75));
  close(discreteMagnitude(0.5, 0, 0.5), 1 / 1.5);
});
test('Block topology, finite differences and trapezoidal integration use explicit initial state', () => {
  const input = [1, 2, 3].map((y, x) => ({ x, y }));
  const run = (
    ...args: Parameters<typeof blockNetwork> extends [unknown, ...infer Rest] ? Rest : never
  ) => blockNetwork(input, ...args).map((p) => p.y);
  assert.deepEqual(run('gain', 'delay', 'cascade', 2, 1), [0, 2, 4]);
  assert.deepEqual(run('gain', 'delay', 'parallel', 2, 1), [2, 5, 8]);
  assert.deepEqual(run('gain', 'gain', 'feedback', 0.5, 1), [0.5, 0.875, 1.28125]);
  assert.deepEqual(run('integrate', 'gain', 'cascade', 1, 0.5), [0, 0.75, 2]);
  assert.deepEqual(run('differentiate', 'gain', 'cascade', 1, 0.5), [0, 2, 2]);
  assert.deepEqual(run('difference', 'accumulate', 'cascade', 1, 1), [1, 2, 3]);
});

test('Lesson observation grids, graph records and stable-system probes share the tested solvers', async () => {
  const { continuousConvolutionExperiment, equationProbe, lessonRecord, observeEquation } = await import(
    '../src/lib/systems/lti.ts'
  );
  const { createSource, initialExperiment } = await import('../src/lib/workspace/model.ts');
  const rect = signalInput([], 'ct', 'rectangle'),
    demo = continuousConvolutionExperiment(rect, rect, 3, 240);
  for (const p of demo.curve) close(p.y, Math.max(0, 1 - Math.abs(p.x - 1)));
  const exp = createSource(initialExperiment(), 'sequence', 'dt');
  const rec = lessonRecord(exp.nodes, 'signal:' + exp.selected);
  assert.equal(rec.start, -6);
  assert.equal(rec.values.length, 13);
  close(rec.values[6], 1);
  const model = { domain: 'ct' as const, model: { order: 1 as const, tau: 1 } };
  const observed = observeEquation(() => 1, model, 1, 0);
  close(observed.spacing, 0.0125);
  for (const p of observed.response) close(p.y, 1);
  close(observed.impulse.at(-1)!.y, Math.exp(-8));
  close(equationProbe(model, 0)!, 1);
  assert.equal(equationProbe({ domain: 'dt', order: 2, a: 1, b: 0 }, 0.1), null);
  assert.equal(equationProbe({ domain: 'ct', model: { order: 2, omega: 1, zeta: 0 } }, 0.1), null);
});

test('Finite input records exceeding floating-point range in an identity return an undefined comparison', () => {
  const enormous = { start: 0, values: [1e308] };
  for (const law of ['associative', 'distributive', 'commutative'] as const) {
    const checked = checkConvolutionLaw(enormous, enormous, law);
    assert.ok(Number.isNaN(checked.error));
  }
});
