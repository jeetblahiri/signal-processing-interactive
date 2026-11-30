import test from 'node:test';
import assert from 'node:assert/strict';
import {
  butterflyExperiment,
  continuousSpectrumExperiment,
  discreteSpectrumExperiment,
  dftExperiment,
  modulationExperiment,
  responseExperiment,
  samplingExperiment,
  seriesExperiment,
} from '../src/lib/transforms/spectral-experiments.ts';
import { dft } from '../src/lib/transforms/spectral.ts';
import type { SignalNode } from '../src/lib/signal-engine/types.ts';

const near = (actual: number, expected: number, tolerance = 1e-8) =>
  assert.ok(Math.abs(actual - expected) < tolerance, `${actual} vs ${expected}`);
const studio: SignalNode = {
  id: 'sin',
  name: 'Custom',
  symbol: 'x',
  domain: 'ct',
  color: '#9872cc',
  visible: true,
  expression: { kind: 'source', generator: 'cosine', params: { frequency: 2, amplitude: 3, phase: 0 } },
};

test('series and spectrum scenarios reproduce their numerical readouts without React', () => {
  const series = seriesExperiment([studio], {
    domain: 'ct',
    source: 'studio/sin',
    order: 4,
    size: 16,
    period: 1,
    selected: 2,
  });
  near(series.ck.re, 1.5);
  near(series.ck.im, 0);
  near(series.spacing, 1);
  series.sum.forEach((p, i) => near(p.y, series.original[i].y));
  const cont = continuousSpectrumExperiment([], {
    source: 'Gaussian',
    width: 0.4,
    shift: 0,
    half: 3,
    band: 25,
  });
  near(cont.dc, 0.4 * Math.sqrt(2 * Math.PI));
  near(cont.timeStep, 6 / 768);
  near(cont.omegaStep, 50 / 320);
  near(cont.inverse[150].y, 1);
  const discrete = discreteSpectrumExperiment([], {
    source: 'Manual sequence',
    values: [1, 2, -1],
    start: -2,
    length: 16,
  });
  near(discrete.dc, 2);
  near(discrete.error, 0);
  assert.deepEqual(
    discrete.original.map((p) => p.x),
    [-2, -1, 0],
  );
});

test('DFT and response scenarios use window lengths and physical frequency coordinates', () => {
  const selected = dftExperiment([], {
    source: 'Test tone',
    values: [],
    cycles: 3,
    length: 16,
    padding: 2,
    win: 'rectangular',
    method: 'Direct DFT',
  });
  assert.equal(selected.n, 32);
  near(selected.spacing, Math.PI / 16);
  near(selected.bins[6].re, 8);
  near(selected.error, 0);
  const filter = responseExperiment([], {
    source: 'Test tone',
    kind: 'lowpass',
    length: 31,
    cutoff: 0.16,
    freq: 0.1,
  });
  near(filter.groupDelay, 15);
  near(filter.at.x, 0.2 * Math.PI);
  filter.filtered.forEach((p) => near(p.y, filter.gain * Math.cos(filter.at.x * p.x + filter.phase!)));
});

test('sampling and modulated Studio scenarios expose alias, Nyquist, and sideband readouts', () => {
  const sample = samplingExperiment([], {
    source: 'Test sine',
    frequency: 7,
    phase: 30,
    rate: 10,
    radius: 8,
    duration: 1,
  });
  near(sample.folded, 3);
  near(sample.nyquist, 5);
  near(sample.samplePeriod, 0.1);
  sample.stems.forEach((p, i) => near(p.y, sample.reconstructed[i * 40].y));
  const mod = modulationExperiment([studio], {
    source: 'studio/sin',
    mode: 'Suppressed carrier',
    freq: 2,
    carrier: 8,
    amplitude: 1,
    depth: 0.5,
  });
  near(mod.original[230].y, 3);
  near(mod.modulated[230].y, 3);
  near(mod.lower, 6);
  near(mod.upper, 10);
  near(mod.outputSpectrum.find((p) => p.x === 6)!.y, 1.5);
  near(mod.outputSpectrum.find((p) => p.x === 10)!.y, 1.5);
});

test('a final FFT butterfly uses the actual intermediate pair and produces its direct DFT bins', () => {
  const values = [2, 0, -1, 3, 1, -2, 0, 1],
    expected = dft(values);
  for (let pair = 0; pair < 4; pair++) {
    const b = butterflyExperiment(values, 3, pair),
      wr = b.twiddle.re,
      wi = b.twiddle.im;
    const re = wr * b.inputB.re - wi * b.inputB.im,
      im = wr * b.inputB.im + wi * b.inputB.re;
    near(b.outputA.re, b.inputA.re + re);
    near(b.outputA.im, b.inputA.im + im);
    near(b.outputB.re, b.inputA.re - re);
    near(b.outputB.im, b.inputA.im - im);
    near(b.outputA.re, expected[b.first].re);
    near(b.outputB.im, expected[b.second].im);
  }
});
