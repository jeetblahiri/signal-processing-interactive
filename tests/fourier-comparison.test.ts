import test from 'node:test';
import assert from 'node:assert/strict';
import {
  continuousSpectrumExperiment,
  discreteSpectrumExperiment,
} from '../src/lib/transforms/spectral-experiments.ts';
import { phaseFloor, spectralPhase, spectralView } from '../src/lib/transforms/spectral.ts';
const near = (v: number, w: number, t = 1e-11) => assert.ok(Math.abs(v - w) < t, v + ' vs ' + w);
test('a pinned CT probe evaluates at the chosen physical frequency after the plotted band changes', () => {
  const setup = { source: 'Gaussian', width: 0.2, shift: 0, half: 3, band: 25 };
  const baseline = continuousSpectrumExperiment([], setup),
    delay = 0.5,
    omega = 2.37;
  const changed = continuousSpectrumExperiment([], { ...setup, shift: delay, band: 12 });
  const before = baseline.coefficientAt(omega),
    after = changed.coefficientAt(omega);
  near(Math.hypot(before.re, before.im), Math.hypot(after.re, after.im));
  near(Math.atan2(after.im, after.re) - Math.atan2(before.im, before.re), -omega * delay);
  assert.deepEqual(changed.coefficientAt(changed.bins[30].x), changed.bins[30]);
});
test('two-tap cancellation, sample delay and periodic probe readings respect signed index and phase', () => {
  const setup = { source: 'Manual sequence', values: [1, 1], start: 0, length: 2 };
  const base = discreteSpectrumExperiment([], setup),
    diff = discreteSpectrumExperiment([], { ...setup, values: [1, -1] });
  near(base.coefficientAt(Math.PI).re, 0);
  assert.ok(Number.isNaN(spectralPhase(base.coefficientAt(Math.PI), phaseFloor(base.bins))));
  near(diff.coefficientAt(Math.PI).re, 2);
  const delayed = discreteSpectrumExperiment([], { ...setup, start: 1 });
  near(delayed.coefficientAt(Math.PI / 2).re, -1);
  near(delayed.coefficientAt(Math.PI / 2).im, -1);
  near(delayed.coefficientAt((-3 * Math.PI) / 2).re, -1);
  const plotted = spectralView(delayed.bins, 'Phase');
  delayed.bins.forEach((c, i) => assert.equal(spectralPhase(c, phaseFloor(delayed.bins)), plotted[i].y));
});
