import test from 'node:test';
import assert from 'node:assert/strict';
import { projectFourierBin, windowedBinRecord } from '../src/lib/transforms/fourier-bin.ts';
import { fft, dft } from '../src/lib/transforms/spectral.ts';
import { amplitudeSpectrum, type FrequencyWindow } from '../src/lib/transforms/studio-frequency.ts';

const near = (actual: number, expected: number, tolerance = 2e-10) =>
  assert.ok(Math.abs(actual - expected) <= tolerance, `${actual} vs ${expected}`);

test('prefixes follow the signed clockwise rotating reference, including an empty sum', () => {
  const model = projectFourierBin([1, -2, 1, -2], 4, 1);
  assert.equal(model.frame(0).phase, null);
  assert.equal(model.frame(0).alignment, null);
  assert.deepEqual(model.frame(2).basis, { re: 0, im: -1 });
  assert.deepEqual(model.frame(2).term, { re: -0, im: 2 });
  near(model.frame(2).re, 1);
  near(model.frame(2).im, 2);
  near(model.frame(3).re, 0);
  near(model.frame(3).im, 2);
  assert.equal(model.frame(4).phase, null);
  near(model.frame(4).alignment!, 0);
  assert.throws(() => model.frame(-1));
  assert.throws(() => model.frame(5));
});

test('every bin agrees with the direct transform for odd and zero-padded record lengths', () => {
  const record = [1, 0.25, -0.5, 0.25, 1, 0, 0, -2, 1];
  for (const n of [9, 12, 16]) {
    const full = dft([...record, ...Array(n - record.length).fill(0)]);
    full.forEach((b, k) => {
      const model = projectFourierBin(record, n, k),
        value = model.frame(record.length);
      near(value.re, b.re);
      near(value.im, b.im);
      near(value.magnitude, Math.hypot(b.re, b.im));
      assert.equal(model.path.length, record.length + 1);
    });
  }
});

test('Studio normalization agrees with scaled FFT through window, padding and Nyquist edge cases', () => {
  for (const samples of [[-3], [1, -1], [-2, 3, 1, 4, 0, 1, 1, -3], [2, 0, 4, 1, -1]]) {
    for (const selected of ['rectangular', 'hann'] as FrequencyWindow[]) {
      for (const pad of [1, 2, 4]) {
        const spectrum = amplitudeSpectrum(
          { domain: 'dt', start: -27, rate: 1, samples },
          selected,
          pad,
        );
        const record = windowedBinRecord(samples, selected);
        for (let k = 0; k < spectrum.amplitudes.length; k++) {
          const model = projectFourierBin(record.samples, spectrum.fftSize, k);
          near(model.oneSidedAmplitude(record.sum), spectrum.amplitudes[k]);
        }
      }
    }
  }
});

test('magnitude and phase recover a centered tone with the forward DFT convention', () => {
  const n = 32,
    k = 3,
    phi = Math.PI / 3,
    amp = 2.5;
  const record = Array.from({ length: n }, (_, m) => amp * Math.cos((Math.PI * 2 * m * k) / n + phi));
  const positive = projectFourierBin(record, n, k),
    negative = projectFourierBin(record, n, n - k);
  near(positive.frame(n).phase!, phi);
  near(negative.frame(n).phase!, -phi);
  near(positive.oneSidedAmplitude(n), amp);
  assert.throws(() => negative.oneSidedAmplitude(n));
  assert.equal(projectFourierBin(record, n, k + 1).frame(n).phase, null);
  const scale = 1e-220;
  const tiny = projectFourierBin(
    record.map((s) => s * scale),
    n,
    k,
  );
  near(tiny.frame(n).phase!, phi);
});

test('raw overflow retains finite phasor coordinates and one-sided amplitude', () => {
  const value = 1.6e308,
    sample = Array(16384).fill(value);
  const model = projectFourierBin(sample, sample.length, 0),
    last = model.frame(sample.length);
  assert.equal(last.re, Infinity);
  assert.equal(last.phase, 0);
  assert.equal(model.oneSidedAmplitude(sample.length), value);
  assert.ok(model.path.every((p) => Number.isFinite(p.re) && Number.isFinite(p.im)));
  const cancelling = projectFourierBin(sample, sample.length, 8192);
  assert.equal(cancelling.frame(sample.length).phase, null);
  assert.equal(cancelling.oneSidedAmplitude(sample.length), 0);
});

test('samples that align in the complex plane reinforce, while adjacent bins cancel', () => {
  const n = 128;
  const samples = Array.from({ length: n }, (_, i) => (i % 2 ? -1 : 1));
  const bins = fft(samples);
  const k = n / 2;
  const aligned = projectFourierBin(samples, n, k),
    other = projectFourierBin(samples, n, k - 1);
  assert.equal(aligned.frame(n).alignment, 1);
  near(aligned.frame(n).re, bins[k].re);
  near(other.frame(n).magnitude, 0);
  assert.equal(other.frame(n).phase, null);
  for (const [record, size, bin] of [
    [[], 1, 0],
    [[NaN], 1, 0],
    [[1], 0, 0],
    [[1], 4, 4],
    [[1], 4, 1.5],
    [[1, 2], 1, 0],
  ] as [number[], number, number][])
    assert.throws(() => projectFourierBin(record, size, bin));
});
