import test from 'node:test';
import assert from 'node:assert/strict';
import {
  analyze,
  defaultParams,
  equation,
  evaluate,
  paramSpecs,
  sampleForPlot,
  validateGraph,
} from '../src/lib/signal-engine/index.ts';
import type { Domain, Generator, Params, SignalNode } from '../src/lib/signal-engine/types.ts';
import { initialExperiment, createSource, updateParams } from '../src/lib/workspace/model.ts';
import { exportJSON, parseExperiment } from '../src/lib/workspace/persistence.ts';
import { periodicPreset, windowRecord } from '../src/lib/transforms/spectral.ts';

const close = (value: number, reference: number, tolerance = 1e-11) =>
  assert.ok(
    Math.abs(value - reference) <= tolerance,
    `Expected ${value} within ${tolerance} of ${reference}`,
  );
function source(g: Generator, d: Domain, p: Params = {}): SignalNode {
  const n: SignalNode = {
    id: 'x',
    symbol: 'x',
    name: g,
    color: '#a990ff',
    visible: true,
    domain: d,
    expression: { kind: 'source', generator: g, params: { ...defaultParams(g, d), ...p } },
  };
  validateGraph([n]);
  return n;
}
const y = (s: SignalNode, t: number) => evaluate([s], s.id, t);
const report = (s: SignalNode, lo = -2, hi = 2) => analyze([s], s.id, lo, hi);

test('periodic bipolar sources wrap in both time directions with exact one-sided edge conventions', () => {
  for (const d of ['ct', 'dt'] as const) {
    const square = source('squareWave', d, { amplitude: 2, period: 4, center: 1, duty: 0.25 });
    assert.deepEqual(
      [-3, -2, 0, 1, 2, 5].map((x) => y(square, x)),
      [2, -2, -2, 2, -2, 2],
    );
    const saw = source('sawtooth', d, { amplitude: 2, period: 4, center: 1 });
    assert.deepEqual(
      [-3, -2, -1, 0, 1, 2, 3, 4, 5].map((x) => y(saw, x)),
      [-2, -1, 0, 1, -2, -1, 0, 1, -2],
    );
    const tri = source('triangleWave', d, { amplitude: 2, period: 4, center: 1 });
    assert.deepEqual(
      [-3, -2, -1, 0, 1, 2, 3, 4, 5].map((x) => y(tri, x)),
      [-2, 0, 2, 0, -2, 0, 2, 0, -2],
    );
    for (const s of [square, saw, tri]) assert.match(report(s).period, /4/);
  }
  const sharp = source('squareWave', 'ct', { period: 2, center: 0.1234567, duty: 0.0001, amplitude: 2 });
  const points = sampleForPlot([sharp], sharp.id, -1, 1, 513);
  assert.ok(points.some((p) => p.y === 2));
  close(report(sharp, -1, 1).energy, 8);
  const constant = source('squareWave', 'ct', { duty: 0 });
  assert.match(report(constant).period, /Constant/);
  close(y(constant, 0.5), -1);
  for (const g of ['squareWave', 'sawtooth', 'triangleWave'] as const)
    assert.match(report(source(g, 'dt', { period: 1 })).period, /N = 1/);
  assert.throws(() => source('squareWave', 'dt', { period: 1.5 }));
  assert.throws(() => source('sawtooth', 'ct', { period: 0 }));
});

test('right-sided damped sine honors its boundary, units, energy classification and DT degeneracies', () => {
  const s = source('dampedSine', 'ct', {
    amplitude: 2,
    decay: 1.2,
    frequency: 2,
    phase: 0,
    center: 0.5,
  });
  close(y(s, 0.49), 0);
  close(y(s, 0.5), 0);
  close(y(s, 0.625), 2 * Math.exp(-1.2 * 0.125));
  const w = 4 * Math.PI;
  const r = report(s, 0.5, 25.5);
  close(r.energy, (4 * w * w) / (4 * 1.2 * (1.2 ** 2 + w * w)), 1e-8);
  assert.match(r.classification, /energy signal/i);
  assert.equal(r.causality, 'Causal');
  const discrete = source('dampedSine', 'dt', { frequency: 0.25, decay: 0.2, center: -1, phase: 0 });
  assert.equal(report(discrete).causality, 'Causal');
  close(y(discrete, 0), Math.exp(-0.2));
  assert.match(report(source('dampedSine', 'dt', { frequency: 0.5 })).classification, /zero/i);
  assert.match(report(source('dampedSine', 'ct', { decay: 0, phase: 90 })).classification, /power/i);
  assert.throws(() => source('dampedSine', 'ct', { decay: -1 }));
});

test('two-tone beating, DC, exact cancellation, aliases and incommensurate periods', () => {
  const beat = source('twoTone', 'ct', {
    amplitude: 1,
    amplitude2: 1,
    frequency: 4,
    frequency2: 5,
    phase: 0,
    phase2: 0,
  });
  for (const t of [-0.38, 0, 0.13, 0.5, 0.77])
    close(y(beat, t), 2 * Math.cos(Math.PI * t) * Math.sin(9 * Math.PI * t));
  close(report(beat, 0, 1).energy, 1);
  assert.match(report(beat).period, /1 s/);
  const dense = source('twoTone', 'ct', {
    amplitude: 1,
    amplitude2: 1,
    frequency: 4096,
    frequency2: 8192,
    phase: 0,
    phase2: 0,
  });
  close(report(dense, 0, 1).energy, 1);
  const dcPlus = source('twoTone', 'ct', {
    frequency: 0,
    amplitude: 2,
    phase: 90,
    frequency2: 2,
    amplitude2: 1,
    phase2: 0,
  });
  close(report(dcPlus, 0, 1).energy, 4.5);
  close(y(dcPlus, 0.125), 3);
  const secondOnly = source('twoTone', 'ct', { amplitude: 0, amplitude2: 1, frequency2: 2, phase2: 90 });
  close(y(secondOnly, 0), 1);
  assert.match(report(secondOnly).classification, /power/i);
  const irrational = source('twoTone', 'ct', { frequency: 1, frequency2: Math.SQRT2 });
  assert.match(report(irrational).period, /undetermined/i);
  const both = source('twoTone', 'dt', { frequency: 0.25, frequency2: 0.1 });
  assert.match(report(both).period, /20/);
  const alias = source('twoTone', 'dt', {
    amplitude: 1,
    amplitude2: 1,
    frequency: 0.2,
    frequency2: 0.8,
    phase: 0,
    phase2: 0,
  });
  assert.match(report(alias).classification, /zero/i);
  close(y(alias, 9), 0);
  const quadrature = source('twoTone', 'ct', {
    amplitude: 1,
    amplitude2: 1,
    frequency: 1.2,
    frequency2: 1.2,
    phase: 23,
    phase2: 203,
  });
  assert.match(report(quadrature).classification, /zero/i);
});

test('Gaussian-enveloped cosine has the specified center, carrier phase and finite energy', () => {
  const s = source('wavePacket', 'ct', {
    amplitude: 2,
    frequency: 1,
    phase: 0,
    center: -0.3,
    sigma: 0.5,
  });
  close(y(s, -0.3), 2);
  close(y(s, -0.55), 0);
  close(
    report(s, -5.3, 4.7).energy,
    ((4 * Math.sqrt(Math.PI) * 0.5) / 2) * (1 + Math.exp(-(Math.PI ** 2))),
    1e-9,
  );
  assert.match(report(s).classification, /energy/i);
  assert.equal(report(s).causality, 'Noncausal');
  const zero = source('wavePacket', 'dt', { frequency: 0.5, phase: 90 });
  assert.match(report(zero).classification, /zero/i);
  assert.throws(() => source('wavePacket', 'ct', { sigma: 0 }));
});

test('continuous Hann and Hamming tapers have finite support and analytic window energies', () => {
  for (const [g, alpha, beta] of [
    ['hann', 0.5, 0.5],
    ['hamming', 0.54, 0.46],
  ] as const) {
    const s = source(g, 'ct', { amplitude: 2, width: 2, center: 1 });
    close(y(s, -0.01), 0);
    close(y(s, 0), 2 * (alpha - beta));
    close(y(s, 0.5), 2 * alpha);
    close(y(s, 1), 2);
    close(y(s, 2), 2 * (alpha - beta));
    close(y(s, 2.01), 0);
    close(report(s, -1, 3).energy, 8 * (alpha * alpha + (beta * beta) / 2), 1e-9);
    assert.match(report(s).period, /aperiodic/i);
    assert.equal(report(s).causality, 'Causal');
  }
});

test('symmetric DT windows include N samples, use N−1 spacing and match the shared spectral windows', () => {
  for (const [g, alpha, beta] of [
    ['hann', 0.5, 0.5],
    ['hamming', 0.54, 0.46],
  ] as const) {
    for (const N of [1, 2, 3, 4, 8, 11]) {
      const s = source(g, 'dt', { start: -2, length: N });
      const ref = Array.from({ length: N }, (_, k) =>
        N === 1 ? 1 : alpha - beta * Math.cos((2 * Math.PI * k) / (N - 1)),
      );
      ref.forEach((v, i) => close(y(s, -2 + i), v));
      close(y(s, -3), 0);
      close(y(s, -2 + N), 0);
      windowRecord(Array(N).fill(1), g).forEach((v, i) => close(v, ref[i]));
      close(
        report(s, -3, 12).energy,
        ref.reduce((sum, v) => sum + v * v, 0),
      );
    }
    assert.throws(() => source(g, 'dt', { length: 0 }));
    assert.throws(() => source(g, 'dt', { length: 3.2 }));
    assert.throws(() => source(g, 'dt', { start: 0.5 }));
  }
  assert.match(report(source('hann', 'dt', { length: 2 })).classification, /zero/i);
  assert.equal(report(source('hann', 'dt', { start: -1, length: 3 })).causality, 'Causal');
  assert.equal(report(source('hamming', 'dt', { start: -1, length: 3 })).causality, 'Noncausal');
});

test('every added generator exposes controls, equations, both time domains, and reproducible v1 graphs', () => {
  const ids: Generator[] = [
    'squareWave',
    'sawtooth',
    'triangleWave',
    'dampedSine',
    'twoTone',
    'wavePacket',
    'hann',
    'hamming',
  ];
  const legacy = initialExperiment();
  assert.deepEqual(parseExperiment(exportJSON(legacy)).nodes, legacy.nodes);
  for (const domain of ['ct', 'dt'] as const)
    for (const generator of ids) {
      const base = createSource(legacy, generator, domain);
      const exp = updateParams(base, base.selected!, { amplitude: 1.73 });
      const round = parseExperiment(exportJSON(exp));
      assert.deepEqual(round.nodes, exp.nodes);
      const node = round.nodes.at(-1)!;
      assert.equal(equation(round.nodes, node.id).includes('NaN'), false);
      assert.match(equation(round.nodes, node.id), /1.73/);
      assert.deepEqual(
        paramSpecs(generator, domain)
          .map((s) => s.key)
          .sort(),
        Object.keys(defaultParams(generator, domain)).sort(),
      );
      assert.ok([-2, -1, 0, 1, 2].every((x) => Number.isFinite(evaluate(round.nodes, node.id, x))));
    }
  for (const [name, g] of [
    ['Square', 'squareWave'],
    ['Sawtooth', 'sawtooth'],
    ['Triangle', 'triangleWave'],
  ] as const) {
    const preset = periodicPreset(name, 2),
      s = source(g, 'ct', { period: 2 });
    for (const t of [-2.3, -1, 0, 0.57, 1, 2]) close(preset(t), y(s, t));
  }
});
