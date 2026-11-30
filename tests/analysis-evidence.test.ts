import test from 'node:test';
import assert from 'node:assert/strict';
import { analyze, analyzeWithEvidence } from '../src/lib/signal-engine/analysis.ts';
import {
  applyUnary,
  createSource,
  initialExperiment,
  updateParams,
} from '../src/lib/workspace/model.ts';
import { compile } from '../src/lib/signal-engine/graph.ts';
import type { Experiment, Domain, Generator, Params } from '../src/lib/signal-engine/types.ts';

function source(g: Generator, domain: Domain = 'ct', params: Params = {}): Experiment {
  const base = initialExperiment(),
    e = createSource({ ...base, nodes: [], selected: null }, g, domain);
  return updateParams(e, e.selected!, params);
}
function inspect(e: Experiment, min: number, max: number) {
  return analyzeWithEvidence(e.nodes, e.selected!, min, max);
}
function close(a: number, b: number, tol = 1e-11) {
  assert.ok(Math.abs(a - b) <= tol, a + ' differs from ' + b);
}

test('All CT energy routes report their actual estimator, evaluations and duration', () => {
  const cases: [Experiment, string][] = [
    [source('sine'), 'tone'],
    [source('twoTone'), 'twoTone'],
    [source('dampedSine'), 'dampedSine'],
    [source('step'), 'gauss'],
    [source('sine', 'ct', { frequency: 0.0001 }), 'trapezoid'],
  ];
  for (const [e, method] of cases) {
    const { analysis, evidence } = inspect(e, -1, 1);
    assert.equal(evidence.method, method);
    assert.equal(evidence.denominator, 2);
    assert.equal(evidence.baseCount, 4097);
    assert.equal(
      evidence.energyEvaluations,
      method === 'trapezoid' ? 4097 : method === 'gauss' ? 4096 : 0,
    );
    assert.deepEqual(analysis, analyze(e.nodes, e.selected!, -1, 1));
    close(analysis.power, analysis.energy / 2);
    close(analysis.rms, Math.sqrt(analysis.power));
  }
  close(inspect(source('step'), -1, 1).analysis.energy, 1);
});

test('Discrete energy divides by the number of included samples, including the zero-count case', () => {
  const e = source('sequence', 'dt', { start: -1, values: [2, 0, -3] });
  const { analysis: a, evidence: v } = inspect(e, -1.4, 1.25);
  assert.equal(v.method, 'sum');
  assert.equal(v.denominator, 3);
  assert.equal(v.energyEvaluations, 3);
  assert.equal(a.energy, 13);
  close(a.rms, Math.sqrt(13 / 3));
  const empty = inspect(e, 0.1, 0.9);
  assert.equal(empty.analysis.energy, 0);
  assert.equal(empty.evidence.denominator, 0);
  assert.ok(Number.isNaN(empty.analysis.power) && Number.isNaN(empty.analysis.rms));
  assert.equal(empty.evidence.pairs.tested, 0);
  assert.equal(empty.evidence.pairs.negativeWitness, null);
});

test('Worst parity pairs use actual opposite-coordinate values and distinguish finite matches from guaranteed decomposition', () => {
  const e = source('sequence', 'dt', { start: -1, values: [4, 0, 2] });
  const fn = compile(e.nodes, e.selected!),
    r = inspect(e, 0, 2),
    p = r.evidence.pairs;
  for (const pair of [p.even!, p.odd!]) {
    close(pair.positive, fn(pair.at));
    close(pair.negative, fn(-pair.at));
  }
  assert.equal(p.evenResidual, 2);
  assert.equal(p.oddResidual, 6);
  assert.equal(r.analysis.symmetry, 'Neither even nor odd');
  assert.equal(p.negativeWitness?.x, -1);
  assert.equal(p.negativeWitness?.y, 4);
  const d = inspect(applyUnary(e, 'even', 1), 0, 2);
  assert.equal(d.evidence.parityConstruction, 'even');
  const sampled = inspect(source('sine'), 0.1, 0.9);
  assert.equal(sampled.evidence.parityConstruction, null);
  assert.match(sampled.analysis.symmetry, /sampled pairs/);
  assert.ok(sampled.evidence.pairs.oddResidual <= sampled.evidence.pairs.tolerance);
});

test('Reflected CT feature positions expose a negative narrow-pulse witness missed by the visible uniform grid', () => {
  let e = source('rectangle', 'ct', { center: -1.135682, width: 1e-7 });
  e = applyUnary(e, 'gain', 2);
  const r = inspect(e, 1, 1.5);
  assert.equal(r.analysis.energy, 0);
  assert.equal(r.evidence.energyFeatures, 0);
  assert.match(r.analysis.causality, /Noncausal/);
  assert.equal(r.analysis.symmetry, 'Neither even nor odd');
  close(r.evidence.pairs.negativeWitness!.x, -1.135682, 5.1e-8);
  close(r.evidence.pairs.negativeWitness!.y, 2);
});

test('A finite negative witness survives unrelated overflow, and an empty test cannot establish global causality', () => {
  let e = source('piecewise', 'ct', {
    segments: [
      { start: -2, end: 0, slope: 0, intercept: 1 },
      { start: 0, end: 2, slope: 0, intercept: 1e308 },
    ],
  });
  e = applyUnary(e, 'gain', 2);
  const finite = inspect(e, -1, 1);
  assert.equal(finite.evidence.pairs.negativeWitness!.y, 2);
  assert.ok(finite.evidence.pairs.finite < finite.evidence.pairs.tested);
  assert.match(finite.analysis.causality, /sampled witness/);
  const outside = applyUnary(source('sequence', 'dt', { start: -5, values: [3] }), 'gain', 2);
  const r = inspect(outside, 0, 1);
  assert.match(r.analysis.causality, /Unverified/);
  assert.equal(r.evidence.sourceSupportRule, null);
  assert.equal(r.evidence.pairs.negativeWitness, null);
  const causal = inspect(source('step'), 1, 2);
  assert.equal(causal.evidence.sourceSupportRule, 'Causal');
});
