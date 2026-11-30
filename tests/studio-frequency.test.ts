import test from 'node:test';
import assert from 'node:assert/strict';
import { buildExample } from '../src/lib/workspace/examples.ts';
import type { SignalNode } from '../src/lib/signal-engine/types.ts';
import {
  amplitudeSpectrum,
  defaultFrequencySettings,
  displayAmplitude,
  frequencyRecord,
  heatmapRaster,
  localSpectralPeaks,
  nearestFrame,
  spectrogram,
  spectrumCsv,
  spectrumPlot,
  validateFrequencySettings,
} from '../src/lib/transforms/studio-frequency.ts';
import type { FrequencyRecord } from '../src/lib/transforms/studio-frequency.ts';
const near = (a: number, b: number, tol = 1e-9) => assert.ok(Math.abs(a - b) <= tol, `${a} versus ${b}`);
const ct: SignalNode = {
  id: 'x',
  name: 'tone',
  symbol: 'x',
  domain: 'ct',
  color: '#abc',
  visible: true,
  expression: {
    kind: 'source',
    generator: 'cosine',
    params: { amplitude: 2.5, frequency: 8, phase: 30 },
  },
};
const dt = (samples: number[], start = 0): FrequencyRecord => ({
  samples,
  start,
  rate: 1,
  domain: 'dt',
});

test('active CT viewport sets the actual sample rate, and operation-chain selection changes spectral amplitude', () => {
  const gain: SignalNode = {
    ...ct,
    id: 'g',
    symbol: 'g',
    expression: { kind: 'unary', op: 'gain', input: 'x', value: 2 },
  };
  const record = frequencyRecord([ct, gain], 'g', { xMin: -1, xMax: 1 }, 256);
  near(record.rate, 128);
  near(record.start, -1);
  near(record.samples[0], 5 * Math.cos(Math.PI / 6));
  near(record.samples.at(-1)!, 5 * Math.cos(2 * Math.PI * 8 * (1 - 1 / 128) + Math.PI / 6));
  const s = amplitudeSpectrum(record, 'rectangular', 1);
  assert.equal(s.peakIndex, 16);
  near(s.binSpacing, 0.5);
  near(s.amplitudes[16], 5);
  near(displayAmplitude(5, 'db'), 20 * Math.log10(5));
});

test('coherent scaling keeps DC and Nyquist single-sided and doubles only interior bins', () => {
  const r = dt(
    Array.from(
      { length: 128 },
      (_, n) => 0.4 + 2 * Math.cos((2 * Math.PI * 9 * n) / 128) + 0.7 * (-1) ** n,
    ),
  );
  const s = amplitudeSpectrum(r);
  near(s.amplitudes[0], 0.4);
  near(s.amplitudes[9], 2);
  near(s.amplitudes[64], 0.7);
  const hann = amplitudeSpectrum(r, 'hann');
  near(hann.amplitudes[9], 2, 0.001);
  const padded = amplitudeSpectrum(r, 'rectangular', 4);
  near(padded.amplitudes[9 * 4], 2);
  near(padded.binSpacing, 1 / 512);
  near(padded.nativeSpacing, 1 / 128);
});

test('DT record samples contain every inclusive integer, represent empty windows explicitly, and bound excessive spans', () => {
  const seq: SignalNode = {
    ...ct,
    domain: 'dt',
    expression: { kind: 'source', generator: 'sequence', params: { start: -2, values: [1, 2, 3, 4] } },
  };
  const r = frequencyRecord([seq], 'x', { xMin: -2.1, xMax: 1.1 });
  assert.deepEqual(r.samples, [1, 2, 3, 4]);
  assert.equal(r.start, -2);
  assert.throws(() => frequencyRecord([seq], 'x', { xMin: 0.1, xMax: 0.9 }), /no integer/);
  assert.throws(() => frequencyRecord([seq], 'x', { xMin: 0, xMax: 18000 }), /16,384/);
  const one = amplitudeSpectrum(dt([-3]), 'hann');
  assert.deepEqual(one.amplitudes, [3]);
  assert.equal(one.window, 'rectangular');
  near(amplitudeSpectrum(dt([1, -1]), 'hann').amplitudes[1], 1);
});

test('spectrogram frame centers, final alignment and changing local frequencies match two DT tone bursts', () => {
  const r = dt(
    Array.from({ length: 259 }, (_, n) => Math.cos(2 * Math.PI * (n < 128 ? 0.125 : 0.3125) * n)),
    -30,
  );
  const map = spectrogram(r, 'rectangular', 32);
  assert.equal(map.frames[0].center, -14.5);
  assert.equal(map.frames.at(-1)!.start, 197);
  assert.equal(map.frames[0].peakIndex, 4);
  assert.equal(map.frames.at(-1)!.peakIndex, 10);
  assert.equal(map.hop, 8);
  near(map.binSpacing, 1 / 32);
  assert.equal(nearestFrame(map.frames, map.frames[3].center), 3);
  const single = spectrogram(dt([1, 2, 3]), 'hann', 256);
  assert.equal(single.frames.length, 1);
  assert.equal(single.frameLength, 3);
  assert.equal(single.fftSize, 4);
});

test('zero spectra have an undefined peak, an exact minus-infinity export, finite display pixels, and bounded paths', () => {
  const r = dt(Array<number>(1024).fill(0)),
    s = amplitudeSpectrum(r);
  assert.equal(s.peakIndex, null);
  assert.equal(displayAmplitude(0, 'db'), -Infinity);
  assert.equal(displayAmplitude(0, 'db', true), -120);
  assert.match(
    spectrumCsv(r, s),
    /^bin,frequency_cycles_per_sample,one_sided_amplitude,dB_re_1_amplitude_unit/,
  );
  assert.match(spectrumCsv(r, s), /\r\n0,0,0,-Infinity,rectangular,1024,1024,1,0/);
  const heat = heatmapRaster(spectrogram(r, 'hann', 32), 'db');
  assert.equal(heat.pixels.length, 4 * heat.width * heat.height);
  assert.ok(heat.high > heat.low);
  assert.ok(spectrumPlot(s, 'db', 25).length <= 50);
  assert.ok(spectrumPlot(s, 'db', 25).every((p) => Number.isFinite(p.y)));
});

test('nonfinite input records report a correction, and saved settings reject unsupported modes or numeric strings', () => {
  const bad: SignalNode = {
    ...ct,
    expression: { kind: 'source', generator: 'exponential', params: { amplitude: 1, rate: 10000 } },
  };
  assert.throws(() => frequencyRecord([bad], 'x', { xMin: 3, xMax: 4 }, 256), /nonfinite/);
  assert.equal(validateFrequencySettings(defaultFrequencySettings), true);
  for (const value of [
    { ...defaultFrequencySettings, ctCount: '512' },
    { ...defaultFrequencySettings, frameLength: 2 },
    { ...defaultFrequencySettings, scale: 'log10' },
    { ...defaultFrequencySettings, unexpected: true },
    null,
    {},
  ])
    assert.equal(validateFrequencySettings(value), false);
});

test('the saved beating-tones experiment identifies the two calibrated 5 Hz and 6 Hz peaks', () => {
  const example = buildExample('beats'),
    settings = example.instruments!.frequency!;
  const record = frequencyRecord(example.nodes, example.selected!, example.view, settings.ctCount);
  const peaks = localSpectralPeaks(amplitudeSpectrum(record, settings.window, settings.padding));
  assert.deepEqual(
    peaks.map((p) => p.frequency),
    [5, 6],
  );
  assert.deepEqual(
    peaks.map((p) => p.bin),
    [20, 24],
  );
  peaks.forEach((p) => near(p.amplitude, 0.5));
});

test('local peaks group equal neighbors, admit DC and Nyquist, and survive an arbitrarily quiet record', () => {
  const shape = (amplitudes: number[]) => ({
    ...amplitudeSpectrum(dt([0])),
    amplitudes,
    peakIndex: amplitudes.indexOf(Math.max(...amplitudes)),
    binSpacing: 0.25,
  });
  const peaks = localSpectralPeaks(shape([3, 1, 4, 4, 4, 1, 2]));
  assert.deepEqual(
    peaks.map((p) => [p.bin, p.first, p.last, p.frequency, p.amplitude]),
    [
      [3, 2, 4, 0.75, 4],
      [0, 0, 0, 0, 3],
      [6, 6, 6, 1.5, 2],
    ],
  );
  assert.deepEqual(
    localSpectralPeaks(shape([1e-250, 1e-254, 2e-250])).map((p) => p.bin),
    [2, 0],
  );
  assert.deepEqual(localSpectralPeaks(shape([1, 1, 1])), []);
  assert.deepEqual(localSpectralPeaks(amplitudeSpectrum(dt([0, 0, 0, 0]))), []);
  assert.deepEqual(
    localSpectralPeaks(shape([0, 1, 0, 1e-15, 0])).map((p) => p.bin),
    [1],
  );
});
