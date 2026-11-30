import assert from 'node:assert/strict';
import test from 'node:test';
import { analyze, equation, evaluate, sample, validateGraph } from '../src/lib/signal-engine/index.ts';
import type { Domain, Experiment, Generator, Params } from '../src/lib/signal-engine/types.ts';
import {
  createComplexPair,
  createSource,
  exportJSON,
  initialExperiment,
  parseExperiment,
  updateParams,
} from '../src/lib/workspace/index.ts';

const close = (actual: number, expected: number, tolerance = 1e-11) =>
  assert.ok(Math.abs(actual - expected) < tolerance, `Expected ${actual} ≈ ${expected}`);
function build(generator: Generator, params: Params = {}, domain: Domain = 'ct') {
  const exp = createSource(initialExperiment(), generator, domain);
  return updateParams(exp, exp.selected!, params);
}
const at = (exp: Experiment, x: number) => evaluate(exp.nodes, exp.selected!, x);

test('canonical catalog definitions preserve signum zero, parabolic scale, and the sinc removable singularity', () => {
  const sign = build('signum', { amplitude: 3, center: 0.5 });
  assert.deepEqual(
    [-0.5, 0.5, 1.5].map((x) => at(sign, x)),
    [-3, 0, 3],
  );
  const parabolic = build('parabolic', { amplitude: 2, center: -1 });
  assert.deepEqual(
    [-2, -1, 0, 1].map((x) => at(parabolic, x)),
    [0, 0, 1, 4],
  );
  const sinc = build('sinc', { amplitude: 2, width: 0.5 });
  close(at(sinc, 0), 2);
  close(at(sinc, -0.25), 4 / Math.PI);
  close(at(sinc, 0.5), 0);
  const dc = build('constant', { amplitude: -2 });
  const result = analyze(dc.nodes, dc.selected!, -1, 2);
  close(result.energy, 12);
  assert.match(result.period, /constant/i);
  const dtSinc = build('sinc', { width: 1 }, 'dt');
  close(at(dtSinc, -3), 0);
  assert.equal(analyze(dtSinc.nodes, dtSinc.selected!, -8, 8).causality, 'Causal');
});

test('periodic rectangular train handles negative time, exact edges, duty extremes and discrete grids', () => {
  const ct = build('pulseTrain', { period: 2, duty: 0.25, center: 0.25, amplitude: 3 });
  assert.deepEqual(
    [-1.75, -1.25, 0.24, 0.25, 0.749, 0.75, 2.25].map((t) => at(ct, t)),
    [3, 0, 0, 3, 3, 0, 3],
  );
  const a = analyze(ct.nodes, ct.selected!, -3.75, 4.25);
  close(a.energy, 18);
  assert.match(a.period, /2 s/);
  const dt = build('pulseTrain', { period: 3, duty: 0.5 }, 'dt');
  assert.deepEqual(
    [-3, -2, -1, 0, 1, 2, 3].map((n) => at(dt, n)),
    [1, 1, 0, 1, 1, 0, 1],
  );
  assert.match(analyze(dt.nodes, dt.selected!, -6, 6).period, /3/);
  const allOn = updateParams(dt, dt.selected!, { duty: 0.95 });
  assert.match(analyze(allOn.nodes, allOn.selected!, -6, 6).period, /N = 1/);
  assert.throws(() => build('pulseTrain', { period: 2.1 }, 'dt'));
  assert.throws(() => build('pulseTrain', { period: 0 }));
  assert.throws(() => build('pulseTrain', { duty: 1.1 }));
});

test('seeded noise is reproducible across imports and traversal order, and CT holds each realization', () => {
  for (const kind of ['uniformNoise', 'gaussianNoise'] as const) {
    const exp = build(kind, { seed: 37, hold: 0.25, amplitude: 0.8 });
    const original = sample(exp.nodes, exp.selected!, -1, 1, 33);
    const restored = parseExperiment(exportJSON(exp));
    for (const p of original.toReversed()) close(at(restored, p.x), p.y);
    assert.equal(at(exp, -0.24), at(exp, -0.01));
    assert.notEqual(at(exp, -0.01), at(exp, 0));
    assert.notEqual(at(exp, 0), at(updateParams(exp, exp.selected!, { seed: 38 }), 0));
    assert.match(equation(exp.nodes, exp.selected!), /seed 37/);
    const report = analyze(exp.nodes, exp.selected!, -1, 1);
    assert.match(report.classification, /seeded noise/i);
    assert.match(report.period, /undetermined/i);
    const dt = build(kind, { seed: 37, amplitude: 0.8 }, 'dt');
    for (let i = -10; i < 10; i++) close(at(dt, i), at(exp, (i + 0.3) * 0.25));
    // Verify index reuse and the high word of an index both affect the counter hash.
    assert.notEqual(at(dt, 0), at(dt, 2 ** 32));
    assert.throws(() => build(kind, { seed: 1.5 }));
    assert.throws(() => build(kind, { hold: 0 }));
    assert.throws(() => build(kind, { amplitude: -1 }));
  }
});

test('sample statistics and finite bounds of seeded uniform and Gaussian ensembles', () => {
  for (const kind of ['uniformNoise', 'gaussianNoise'] as const) {
    const exp = build(kind, { seed: 77, amplitude: 1 }, 'dt');
    const points = sample(exp.nodes, exp.selected!, 0, 16383, 1);
    const mean = points.reduce((acc, p) => acc + p.y, 0) / points.length;
    const second = points.reduce((acc, p) => acc + p.y * p.y, 0) / points.length;
    assert.ok(Math.abs(mean) < 0.04);
    assert.ok(Math.abs(second - (kind === 'uniformNoise' ? 1 / 3 : 1)) < 0.05);
    assert.ok(points.every((p) => Math.abs(p.y) < (kind === 'uniformNoise' ? 1 : 6.8)));
  }
});

test('complex exponential pair is reproducible as two real graph projections with a shared envelope', () => {
  for (const domain of ['dt', 'ct'] as const) {
    for (const growth of [0, -0.4]) {
      const graph = createComplexPair(initialExperiment(), growth, 0.21, domain, 1.2, 35);
      const exp = parseExperiment(exportJSON(graph));
      validateGraph(exp.nodes);
      const re = exp.nodes.find((n) => n.name === 'Real projection')!,
        im = exp.nodes.find((n) => n.name === 'Imaginary projection')!;
      const t = domain === 'dt' ? 2 : 0.4;
      const phase = 2 * Math.PI * 0.21 * t + (35 * Math.PI) / 180;
      close(evaluate(exp.nodes, re.id, t), 1.2 * Math.exp(growth * t) * Math.cos(phase));
      close(evaluate(exp.nodes, im.id, t), 1.2 * Math.exp(growth * t) * Math.sin(phase));
    }
  }
});
