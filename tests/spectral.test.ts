import test from 'node:test';
import assert from 'node:assert/strict';
import {
  aliasFrequency,
  ctft,
  ctSeries,
  dft,
  dtft,
  dtSeries,
  fft,
  firTaps,
  grid,
  inverseCtft,
  inverseDft,
  magnitude,
  periodicPreset,
  seriesAt,
  sincInterpolation,
  spectralView,
  steadyFilter,
  windowRecord,
} from '../src/lib/transforms/spectral.ts';

function close(a: number, b: number, tolerance = 1e-9) {
  assert.ok(
    Number.isFinite(a) && Math.abs(a - b) <= tolerance,
    `${a} differs from ${b} by more than ${tolerance}`,
  );
}
const tau = 2 * Math.PI;

test('Gaussian angular CTFT and bandlimited inverse use reciprocal normalization', () => {
  const sigma = 0.6,
    gauss = (t: number) => Math.exp(-0.5 * (t / sigma) ** 2);
  const bins = ctft(gauss, -4, 4, grid(-15, 15, 301), 640);
  for (const i of [115, 145, 150, 160, 171]) {
    const c = bins[i];
    close(c.re, sigma * Math.sqrt(tau) * Math.exp(-0.5 * (sigma * c.x) ** 2), 1e-9);
    close(c.im, 0);
  }
  const t = [-0.6, 0, 0.9],
    inverse = inverseCtft(bins, t);
  inverse.forEach((c, i) => {
    close(c.re, gauss(t[i]), 1e-9);
    close(c.im, 0);
  });
});

test('DTFT keeps absolute index phase and repeats every 2π', () => {
  const ws = [-1.2, 0.3, 0.3 + tau],
    bins = dtft([1], -2, ws);
  bins.forEach((c, i) => {
    close(c.re, Math.cos(2 * ws[i]));
    close(c.im, Math.sin(2 * ws[i]));
  });
  close(bins[1].re, bins[2].re);
  close(bins[1].im, bins[2].im);
});

test('inverse DTFT with a complete period reconstructs shifted finite record', () => {
  const values = [1, 0, -2, 4],
    xs = [-1, 0, 1, 2, 3],
    bins = dtft(values, -1, grid(-Math.PI, Math.PI, 257));
  inverseCtft(bins, xs).forEach((v, i) => close(v.re, values[i] ?? 0));
});

test('direct DFT matches closed-form tone bins; real inverse recovers the record', () => {
  const data = Array.from({ length: 16 }, (_, i) => 0.5 + Math.cos((tau * 3 * i) / 16));
  const bins = dft(data);
  bins.forEach((c, k) => {
    close(c.re, [0, 3, 13].includes(k) ? 8 : 0);
    close(c.im, 0);
  });
  inverseDft(bins).forEach((x, i) => close(x, data[i]));
});

test('FFT coefficients match independent direct sums for deterministic noncoherent input', () => {
  for (const n of [1, 2, 8, 32, 128]) {
    const data = Array.from(
      { length: n },
      (_, i) => Math.sin(0.72 * i + 0.25) + Math.cos(0.123 * i * i) + i / 17,
    );
    const ref = dft(data);
    fft(data).forEach((c, k) => {
      close(c.re, ref[k].re, 1e-10);
      close(c.im, ref[k].im, 1e-10);
    });
  }
  assert.throws(() => fft([1, 2, 3]));
});

test('zero padding samples original spectrum more densely and preserves old bins', () => {
  const a = [2, -1, 0, 4],
    b = [...a, 0, 0, 0, 0],
    x = fft(a),
    z = fft(b);
  x.forEach((c, i) => {
    close(z[2 * i].re, c.re);
    close(z[2 * i].im, c.im);
  });
  const step = (2 * Math.PI) / b.length;
  dtft(a, 0, [step]).forEach((c) => {
    close(c.re, z[1].re);
    close(c.im, z[1].im);
  });
});

test('window coefficients follow symmetric finite-record Hann and Hamming conventions', () => {
  const x = [1, 1, 1, 1, 1];
  assert.deepEqual(windowRecord(x, 'rectangular'), x);
  const h = windowRecord(x, 'hann'),
    m = windowRecord(x, 'hamming');
  close(h[0], 0);
  close(h[1], 0.5);
  close(h[2], 1);
  close(m[0], 0.08);
  close(m[4], 0.08);
});

test('continuous Fourier series coefficients distinguish sine quadrature and DC', () => {
  const f = (t: number) => 2 + 3 * Math.sin((tau * t) / 2),
    c = ctSeries(f, 2, 4);
  close(c.find((c) => c.x === 0)!.re, 2);
  close(c.find((c) => c.x === 1)!.im, -1.5);
  close(c.find((c) => c.x === -1)!.im, 1.5);
  for (const t of [-0.6, 0.3, 1.4]) close(seriesAt(c, t, 2), f(t));
});

test('DTFS includes Nyquist once and reconstructs even and odd periods', () => {
  for (const values of [
    [1, -1, 1, -1],
    [1, 3, -2, 4, 0],
  ]) {
    const c = dtSeries(values, Math.floor(values.length / 2));
    assert.equal(c.length, values.length);
    values.forEach((v, n) => close(seriesAt(c, n, values.length), v));
  }
});

test('square-wave series approaches half-sum at the jump and has odd-index coefficients', () => {
  const square = periodicPreset('Square', 2),
    c = ctSeries(square, 2, 9);
  close(seriesAt(c, 0, 2), 0);
  close(magnitude(c.find((c) => c.x === 2)!), 0);
  close(c.find((c) => c.x === 1)!.im, -2 / Math.PI, 0.00001);
});

test('windowed FIR response selects passbands and predicts sinusoidal output including phase', () => {
  for (const [type, pass, stop] of [
    ['lowpass', 0, 0.45],
    ['highpass', 0.5, 0],
    ['bandpass', 0.2, 0],
    ['bandstop', 0, 0.2],
  ] as const) {
    const h = firTaps(type, 63, 0.2),
      response = dtft(h, 0, [tau * pass, tau * stop]);
    close(magnitude(response[0]), 1, 1e-7);
    assert.ok(magnitude(response[1]) < 0.004);
    for (let i = 0; i < h.length; i++) close(h[i], h[h.length - 1 - i]);
    const omega = 0.31,
      input = (n: number) => Math.cos(omega * n),
      out = steadyFilter(h, input),
      c = dtft(h, 0, [omega])[0];
    close(out(7), c.re * Math.cos(omega * 7) - c.im * Math.sin(omega * 7));
  }
});

test('alias sign preserves a folded sine and finite sinc interpolation reproduces sample values', () => {
  close(aliasFrequency(7, 10), -3);
  close(aliasFrequency(-7, 10), 3);
  const start = -12,
    rate = 8,
    values = Array.from({ length: 32 }, (_, i) => Math.sin(1.3 * (start + i)));
  for (let i = 0; i < values.length; i++)
    close(sincInterpolation(values, start, rate, (start + i) / rate, 8), values[i]);
  assert.throws(() => aliasFrequency(1, 0));
});

test('cosine modulation places half-amplitude copies at both translated frequencies', () => {
  const m = 2,
    carrier = 7,
    phi = (t: number) => Math.cos(tau * m * t) * Math.cos(tau * carrier * t);
  const bins = ctft(
    phi,
    -0.5,
    0.5,
    [5, 7, 9].map((f) => tau * f),
    512,
  );
  close(bins[0].re, 0.25);
  close(bins[1].re, 0);
  close(bins[2].re, 0.25);
});

test('phase of numerically zero bins is omitted', () => {
  const out = spectralView(
    [
      { x: 0, re: 1, im: 0 },
      { x: 1, re: 0, im: 0 },
    ],
    'Phase',
  );
  close(out[0].y, 0);
  assert.ok(Number.isNaN(out[1].y));
});
