import test from 'node:test';
import assert from 'node:assert/strict';
import {
  hopFor,
  resolution,
  stft,
  windowFunction,
  windowMetrics,
  windowSpectrumPlot,
  type StftWindow,
} from '../src/lib/transforms/stft.ts';
import {
  defaultFrequencySettings,
  heatmapBins,
  heatmapRaster,
  spectrogram,
  validateFrequencySettings,
} from '../src/lib/transforms/studio-frequency.ts';

const near = (a: number, b: number, tol: number, what = '') =>
  assert.ok(Math.abs(a - b) <= tol, `${what} expected ${b} ± ${tol}, got ${a}`);
const tone = (count: number, rate: number, f: number, a = 1) =>
  Array.from({ length: count }, (_, n) => a * Math.cos((2 * Math.PI * f * n) / rate));

test('windows are symmetric generalized cosines with the textbook end values', () => {
  for (const name of ['hann', 'hamming', 'blackman'] as StftWindow[]) {
    const w = windowFunction(name, 33);
    for (let n = 0; n < 33; n++) near(w[n], w[32 - n], 1e-15, name + ' symmetry');
    near(w[16], 1, 1e-12, name + ' centre');
  }
  near(windowFunction('hann', 33)[0], 0, 1e-15);
  near(windowFunction('hamming', 33)[0], 0.08, 1e-15);
  near(windowFunction('blackman', 33)[0], 0, 1e-15);
  assert.ok(windowFunction('blackman', 33).every((v) => v >= 0));
  assert.deepEqual(windowFunction('blackman', 2), [1, 1], 'short windows fall back to rectangular');
  assert.throws(() => windowFunction('hann', 0));
});

test('measured window metrics match the published main-lobe and side-lobe figures', () => {
  const expected: Record<StftWindow, { enbw: number; null: number; side: number }> = {
    rectangular: { enbw: 1, null: 1, side: -13.26 },
    hann: { enbw: 1.5, null: 2, side: -31.47 },
    hamming: { enbw: 1.36, null: 2, side: -42.7 },
    blackman: { enbw: 1.73, null: 3, side: -58.1 },
  };
  for (const [name, e] of Object.entries(expected) as [StftWindow, (typeof expected)['hann']][]) {
    const m = windowMetrics(name, 256);
    near(m.enbw, e.enbw, 0.02, name + ' ENBW');
    near(m.firstNull, e.null, 0.03, name + ' first null');
    near(m.sidelobe, e.side, 0.6, name + ' highest side lobe');
  }
  const order = (['rectangular', 'hann', 'hamming', 'blackman'] as StftWindow[]).map(
    (n) => windowMetrics(n, 128).sidelobe,
  );
  assert.ok(order[0] > order[1] && order[1] > order[2] && order[2] > order[3], 'leakage falls in order');
  const plot = windowSpectrumPlot('hann', 64);
  assert.equal(plot.find((p) => p.x === 0)!.y, 0, 'the plot peaks at 0 dB on the centre bin');
  near(plot[0].x, -8, 0.05);
  near(plot.at(-1)!.x, 8, 0.05);
});

test('a steady tone reads its own amplitude in every frame, whatever the window', () => {
  const rate = 64,
    samples = tone(256, rate, 8, 0.7);
  for (const window of ['rectangular', 'hann', 'hamming', 'blackman'] as StftWindow[]) {
    const map = stft(samples, { rate, start: 0, window, length: 32, hop: 8 });
    assert.equal(map.binSpacing, 2);
    for (const frame of map.frames) {
      assert.equal(frame.peakIndex, 4, window + ' peaks in the 8 Hz bin');
      near(frame.amplitudes[4], 0.7, 0.002, window + ' amplitude');
    }
  }
});

test('frames start every hop and a final frame ends on the last sample', () => {
  const samples = tone(256, 64, 3);
  const even = stft(samples, { rate: 64, start: -2, window: 'hann', length: 32, hop: 8 });
  assert.equal(even.frames.length, 29);
  assert.equal(even.frames[1].start - even.frames[0].start, 8 / 64);
  assert.equal(even.frames[0].center, -2 + 15.5 / 64);
  assert.equal(even.frames.at(-1)!.start, -2 + 224 / 64);
  const ragged = stft(samples, { rate: 64, start: 0, window: 'hann', length: 32, hop: 24 });
  assert.deepEqual(
    ragged.frames.map((f) => f.start * 64),
    [0, 24, 48, 72, 96, 120, 144, 168, 192, 216, 224],
  );
  assert.equal(
    stft(samples, { rate: 64, start: 0, window: 'hann', length: 32, hop: 8, fftSize: 128 }).binSpacing,
    0.5,
  );
  assert.throws(() => stft(samples, { rate: 64, start: 0, window: 'hann', length: 300, hop: 8 }));
  assert.throws(() =>
    stft(samples, { rate: 64, start: 0, window: 'hann', length: 32, hop: 8, fftSize: 48 }),
  );
  assert.throws(() =>
    stft(tone(16384, 64, 3), { rate: 64, start: 0, window: 'hann', length: 8, hop: 1 }),
  );
});

test('overlap sets the hop, and window length trades time for frequency resolution', () => {
  assert.equal(hopFor(64, 0), 64);
  assert.equal(hopFor(64, 0.5), 32);
  assert.equal(hopFor(64, 0.875), 8);
  assert.equal(hopFor(4, 0.875), 1);
  assert.throws(() => hopFor(64, 1));
  for (const name of ['hann', 'blackman'] as StftWindow[]) {
    const short = resolution(name, 64, 1000),
      long = resolution(name, 256, 1000);
    near(long.duration, 4 * short.duration, 1e-12, 'duration grows with length');
    near(long.bandwidth * 4, short.bandwidth, 0.02 * short.bandwidth, 'bandwidth shrinks');
    near(long.product, short.product, 0.02 * short.product, 'their product is fixed by the shape');
  }
  assert.ok(
    resolution('blackman', 128, 1000).separation > resolution('rectangular', 128, 1000).separation,
  );
});

test('the Studio spectrogram honours overlap and dynamic range, and old settings stay valid', () => {
  const record = { samples: tone(512, 128, 10), domain: 'ct' as const, start: 0, rate: 128 };
  assert.equal(spectrogram(record, 'hann', 64).hop, 16, 'the default overlap is 75%');
  assert.equal(spectrogram(record, 'blackman', 64, 0.5).hop, 32);
  assert.equal(spectrogram(record, 'hamming', 64, 0).window, 'hamming');
  const map = spectrogram(record, 'hann', 64);
  const wide = heatmapRaster(map, 'db', 120),
    narrow = heatmapRaster(map, 'db', 40);
  near(wide.high - wide.low, 120, 1e-9);
  near(narrow.high - narrow.low, 40, 1e-9);
  assert.equal(heatmapRaster(map, 'db').high - heatmapRaster(map, 'db').low, 80);
  assert.ok(validateFrequencySettings(defaultFrequencySettings));
  const legacy: Record<string, unknown> = { ...defaultFrequencySettings };
  delete legacy.overlap;
  delete legacy.range;
  assert.ok(validateFrequencySettings(legacy), 'experiments saved before overlap and range');
  assert.ok(validateFrequencySettings({ ...legacy, window: 'blackman', overlap: 0.875, range: 120 }));
  assert.ok(!validateFrequencySettings({ ...legacy, overlap: 0.3 }));
  assert.ok(!validateFrequencySettings({ ...legacy, range: 90 }));
  assert.ok(!validateFrequencySettings({ ...legacy, window: 'kaiser' }));
});

test('a zoomed, time-aligned heatmap keeps the colors and leaves uncovered columns empty', () => {
  const record = { samples: tone(512, 128, 10), domain: 'ct' as const, start: 0, rate: 128 };
  const map = spectrogram(record, 'hann', 128);
  const full = heatmapRaster(map, 'db', 80);
  const bins = heatmapBins(map, [8, 12]);
  assert.deepEqual(bins, [8, 12], '1 Hz bins from 8 to 12 Hz');
  const zoom = heatmapRaster(map, 'db', 80, bins);
  assert.equal(zoom.height, 5);
  assert.equal(zoom.high, full.high, 'the color scale is shared');
  assert.deepEqual(heatmapBins(map, [-5, 1e6]), [0, 64], 'clamped to the spectrum');
  // Frames centre from about 0.5 s to 3.5 s; a 0–4 s span leaves both ends empty.
  const aligned = heatmapRaster(map, 'db', 80, heatmapBins(map), [0, 4]);
  const alpha = (col: number) => aligned.pixels[col * 4 + 3];
  assert.equal(alpha(0), 0);
  assert.equal(alpha(aligned.width - 1), 0);
  assert.equal(alpha(Math.floor(aligned.width / 2)), 255);
});
