import assert from 'node:assert/strict';
import test from 'node:test';
import {
  activeHarmonics,
  mixerAudioCycle,
  mixerCoefficients,
  mixerExperiment,
  mixerTraces,
  presetHarmonics,
  type MixerPreset,
} from '../src/lib/transforms/harmonic-mixer.ts';
import { compile } from '../src/lib/signal-engine/graph.ts';
import { exportJSON, parseExperiment } from '../src/lib/workspace/persistence.ts';
import { ctSeries, seriesAt } from '../src/lib/transforms/spectral.ts';

const near = (a: number, b: number, eps = 2e-12) =>
  assert.ok(Math.abs(a - b) < eps, a + ' differs from ' + b);

test('square and triangle partials have the expected odd sine phases and relative amplitudes', () => {
  const square = presetHarmonics('square'),
    triangle = presetHarmonics('triangle');
  assert.deepEqual(
    activeHarmonics(square, null).map((h) => h.order),
    [1, 3, 5, 7],
  );
  near(square[0].amplitude, 4 / Math.PI);
  near(square[2].amplitude / square[0].amplitude, 1 / 3);
  near(triangle[2].amplitude / triangle[0].amplitude, 1 / 9);
  assert.equal(triangle[2].phase, 90);
  const osc = mixerCoefficients(activeHarmonics(square, null));
  near(seriesAt(osc, 0, 1), 0);
  near(seriesAt(osc, 0.25, 1), (4 / Math.PI) * (1 - 1 / 3 + 1 / 5 - 1 / 7));
});

test('displayed cosine coefficients match direct quadrature in both frequency directions', () => {
  const partials = presetHarmonics('pair');
  partials[1].phase = 73;
  const expected = mixerCoefficients(activeHarmonics(partials, null));
  const input = (t: number) =>
    Math.cos(2 * Math.PI * t) + 0.5 * Math.cos(4 * Math.PI * t + (73 * Math.PI) / 180);
  const measured = ctSeries(input, 1, 2);
  for (const c of expected) {
    const actual = measured.find((h) => h.x === c.x)!;
    near(actual.re, c.re);
    near(actual.im, c.im);
  }
  const traces = mixerTraces(
    expected.filter((c) => Math.abs(c.x) === 2),
    expected,
    1,
  );
  near(traces.mix[130].y, input(traces.mix[130].x));
  near(traces.component[130].y, input(traces.mix[130].x) - Math.cos(2 * Math.PI * traces.mix[130].x));
});

test('editable Studio handoff reproduces each audible mix, including solo, mute and silence', () => {
  for (const p of ['square', 'triangle', 'pure', 'pair'] as MixerPreset[]) {
    const partials = presetHarmonics(p);
    partials[0].phase = -42;
    partials[2].muted = true;
    for (const solo of [null, 1, 2, 3]) {
      const live = activeHarmonics(partials, solo);
      const exp = mixerExperiment(partials, 2, solo);
      assert.deepEqual(parseExperiment(exportJSON(exp)), exp);
      const fn = compile(exp.nodes, exp.selected!);
      for (const t of [-0.125, 0, 0.17, 0.25, 1.61])
        near(fn(t), seriesAt(mixerCoefficients(live), t, 0.5));
      assert.equal(
        exp.nodes.filter((n) => n.expression.kind === 'binary').length,
        Math.max(0, live.length - 1),
      );
      assert.deepEqual(
        exp.nodes.filter((n) => n.visible).map((n) => n.id),
        [exp.selected],
      );
    }
  }
});

test('audio uses a bounded, phase-aligned cycle and a common comparison gain', () => {
  const partials = presetHarmonics('pair');
  const live = activeHarmonics(partials, null);
  const mix = mixerAudioCycle(live, partials),
    reference = mixerAudioCycle([partials[0]], partials);
  near(mix[0], 0.2, 2e-8);
  near(reference[0], 0.2 / 1.5, 2e-8);
  near(mix[mix.length / 4], (-0.5 * 0.2) / 1.5, 2e-8);
  assert.ok(mix.every((a) => Math.abs(a) <= 0.200001));
  assert.ok(mixerAudioCycle([], partials).every((a) => a === 0));
});
