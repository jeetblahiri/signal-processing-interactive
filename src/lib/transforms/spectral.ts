import type { Evaluator } from '../signal-engine/generators.ts';
import { makeGenerator, normalizedSinc as sinc, symmetricWindow } from '../signal-engine/generators.ts';
export { sinc };
import { sampleFunction } from '../signal-engine/numerical.ts';

export type Complex = { re: number; im: number };
export type Coefficient = Complex & { x: number };
export type WindowType = 'rectangular' | 'hann' | 'hamming';
export type FilterType = 'lowpass' | 'highpass' | 'bandpass' | 'bandstop';
export type Component = 'Magnitude' | 'Phase' | 'Real' | 'Imaginary';
const tau = 2 * Math.PI;

function integer(value: number, min: number, max: number, name: string): void {
  if (!Number.isSafeInteger(value) || value < min || value > max)
    throw new Error(name + ' must be an integer from ' + min + ' to ' + max + '.');
}

export function grid(start: number, end: number, count: number): number[] {
  integer(count, 2, 65536, 'Grid size');
  if (!Number.isFinite(start) || !Number.isFinite(end) || !(end > start))
    throw new Error('A finite increasing interval is required.');
  return Array.from({ length: count }, (_, i) =>
    i === count - 1 ? end : start + (end - start) * (i / (count - 1)),
  );
}

export function magnitude(c: Complex) {
  return Math.hypot(c.re, c.im);
}

export function phaseFloor(bins: Coefficient[]) {
  return (
    bins.reduce((m, c) => {
      const amplitude = magnitude(c);
      return Number.isFinite(amplitude) ? Math.max(m, amplitude) : m;
    }, 0) * 1e-9
  );
}

export function spectralPhase(c: Complex, floor: number) {
  const amplitude = magnitude(c);
  return Number.isFinite(amplitude) && amplitude > floor ? Math.atan2(c.im, c.re) : NaN;
}

export function spectralView(bins: Coefficient[], component: Component) {
  const floor = component === 'Phase' ? phaseFloor(bins) : 0;
  return bins.map((c) => ({
    x: c.x,
    y:
      component === 'Magnitude'
        ? magnitude(c)
        : component === 'Real'
          ? c.re
          : component === 'Imaginary'
            ? c.im
            : spectralPhase(c, floor),
  }));
}

function validateTransformSize(count: number, bins: number) {
  integer(count, 1, 16384, 'Record length');
  integer(bins, 1, 8192, 'Frequency count');
  if (count * bins > 8_500_000) throw new Error('Reduce the record length or frequency count.');
}

/** Forward angular-frequency transform of a time-limited CT record with trapezoidal weights. */
export function ctft(
  fn: Evaluator,
  a: number,
  b: number,
  omega: number[],
  intervals = 512,
): Coefficient[] {
  integer(intervals, 2, 8192, 'Integration intervals');
  validateTransformSize(intervals + 1, omega.length);
  const points = sampleFunction(fn, 'ct', a, b, intervals + 1);
  const dt = (b - a) / intervals;
  const weighted = points.map(({ y }, i) => y * dt * (i === 0 || i === intervals ? 0.5 : 1));
  return omega.map((x) => {
    let re = 0,
      im = 0;
    for (let i = 0; i < points.length; i++) {
      const arg = x * points[i].x;
      re += weighted[i] * Math.cos(arg);
      im -= weighted[i] * Math.sin(arg);
    }
    return { x, re, im };
  });
}

/** Finite-band inverse for sorted (possibly nonuniform) angular frequency quadrature. */
export function inverseCtft(bins: Coefficient[], at: number[]): Coefficient[] {
  validateTransformSize(at.length, bins.length);
  if (bins.length < 2 || bins.some((p, i) => !Number.isFinite(p.x) || (i > 0 && p.x <= bins[i - 1].x)))
    throw new Error('The inverse requires increasing frequency coordinates.');
  const weights = bins.map((p, i) => ((bins[i + 1]?.x ?? p.x) - (bins[i - 1]?.x ?? p.x)) / (2 * tau));
  return at.map((x) => {
    let re = 0,
      im = 0;
    for (let i = 0; i < bins.length; i++) {
      const c = bins[i],
        arg = x * c.x;
      re += weights[i] * (c.re * Math.cos(arg) - c.im * Math.sin(arg));
      im += weights[i] * (c.re * Math.sin(arg) + c.im * Math.cos(arg));
    }
    return { x, re, im };
  });
}

/** Finite sequence DTFT. Frequencies are rad/sample and start is the physical first index. */
export function dtft(values: number[], start: number, omega: number[]): Coefficient[] {
  validateTransformSize(values.length, omega.length);
  if (!Number.isSafeInteger(start) || !Number.isSafeInteger(start + values.length - 1))
    throw new Error('The first and last indices must be safe integers.');
  return omega.map((x) => {
    let re = 0,
      im = 0;
    for (let i = 0; i < values.length; i++) {
      const phase = x * (i + start);
      re += values[i] * Math.cos(phase);
      im -= values[i] * Math.sin(phase);
    }
    return { x, re, im };
  });
}

export function dft(values: number[]): Complex[] {
  validateTransformSize(values.length, values.length);
  return dtft(
    values,
    0,
    values.map((_, k) => (tau * k) / values.length),
  ).map(({ re, im }) => ({ re, im }));
}

export function inverseDft(bins: Complex[]): number[] {
  validateTransformSize(bins.length, bins.length);
  return bins.map(
    (_, n) =>
      bins.reduce((sum, c, k) => {
        const w = (tau * k * n) / bins.length;
        return sum + c.re * Math.cos(w) - c.im * Math.sin(w);
      }, 0) / bins.length,
  );
}

/** Iterative radix-two Cooley–Tukey transform with the same unnormalized forward sign as direct DFT. */
export function fft(
  values: number[],
  observeStage?: (span: number, data: readonly Complex[]) => void,
): Complex[] {
  const n = values.length;
  integer(n, 1, 16384, 'FFT length');
  if ((n & (n - 1)) !== 0) throw new Error('The radix-2 FFT requires a power-of-two length.');
  const out = values.map((re) => ({ re, im: 0 }));
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    while (j & bit) {
      j ^= bit;
      bit >>= 1;
    }
    j ^= bit;
    if (i < j) [out[i], out[j]] = [out[j], out[i]];
  }
  observeStage?.(1, out);
  for (let span = 2; span <= n; span *= 2) {
    const half = span / 2;
    for (let j = 0; j < half; j++) {
      const angle = (-tau * j) / span,
        wr = Math.cos(angle),
        wi = Math.sin(angle);
      for (let i = j; i < n; i += span) {
        const a = out[i],
          b = out[i + half];
        const tr = wr * b.re - wi * b.im,
          ti = wr * b.im + wi * b.re;
        out[i] = { re: a.re + tr, im: a.im + ti };
        out[i + half] = { re: a.re - tr, im: a.im - ti };
      }
    }
    observeStage?.(span, out);
  }
  return out;
}

export function windowRecord(values: number[], window: WindowType): number[] {
  if (values.length < 2 || window === 'rectangular') return [...values];
  return values.map((v, i) => v * symmetricWindow(window, i, values.length));
}

export function ctSeries(fn: Evaluator, period: number, order: number, count = 768): Coefficient[] {
  integer(order, 0, 128, 'Series order');
  integer(count, 2 * order + 1, 8192, 'Period grid');
  if (!Number.isFinite(period) || period <= 0) throw new Error('Period must be positive.');
  const values = Array.from({ length: count }, (_, i) => fn(((i + 0.5) * period) / count));
  const keys = Array.from({ length: 2 * order + 1 }, (_, i) => i - order);
  return dtft(
    values,
    0,
    keys.map((k) => (tau * k) / count),
  ).map((c, i) => {
    const angle = (-Math.PI * keys[i]) / count,
      cos = Math.cos(angle),
      sin = Math.sin(angle);
    return { x: keys[i], re: (c.re * cos - c.im * sin) / count, im: (c.im * cos + c.re * sin) / count };
  });
}

export function dtSeries(values: number[], order: number): Coefficient[] {
  integer(order, 0, Math.floor(values.length / 2), 'Discrete series order');
  const lower = Math.max(-order, -Math.floor((values.length - 1) / 2));
  const indices = Array.from({ length: order - lower + 1 }, (_, i) => lower + i);
  return dtft(
    values,
    0,
    indices.map((k) => (tau * k) / values.length),
  ).map((c, i) => ({ x: indices[i], re: c.re / values.length, im: c.im / values.length }));
}

export function seriesAt(coefficients: Coefficient[], q: number, period: number) {
  return coefficients.reduce((sum, c) => {
    const angle = (tau * c.x * q) / period;
    return sum + c.re * Math.cos(angle) - c.im * Math.sin(angle);
  }, 0);
}

export function aliasFrequency(frequency: number, sampleRate: number) {
  if (!Number.isFinite(frequency) || !Number.isFinite(sampleRate) || sampleRate <= 0)
    throw new Error('Choose a finite frequency and positive sample rate.');
  // Reduce first so a very large frequency cannot overflow the number of sampling turns.
  const remainder = frequency % sampleRate;
  // Decimal controls can land on opposite sides of the same DC or Nyquist boundary
  // after division. Keep resolvable slow tones and snap only representation-level noise.
  const boundaryError = Math.min(
    4 * Number.EPSILON * Math.abs(frequency),
    32 * Number.EPSILON * sampleRate,
  );
  const distance = Math.abs(remainder);
  if (distance <= boundaryError || sampleRate - distance <= boundaryError) return 0;
  if (Math.abs(distance - sampleRate / 2) <= boundaryError) return -sampleRate / 2;
  if (remainder >= sampleRate / 2) return remainder - sampleRate;
  return remainder < -sampleRate / 2 ? remainder + sampleRate : remainder;
}

export function sincInterpolation(
  values: number[],
  start: number,
  sampleRate: number,
  t: number,
  lobes: number,
): number {
  integer(lobes, 1, 256, 'Sinc radius');
  if (!Number.isFinite(sampleRate) || sampleRate <= 0 || !Number.isSafeInteger(start))
    throw new Error('Invalid sample rate or first sample index.');
  const p = t * sampleRate;
  const lo = Math.max(start, Math.ceil(p - lobes));
  const hi = Math.min(start + values.length - 1, Math.floor(p + lobes));
  let sum = 0;
  for (let n = lo; n <= hi; n++) sum += values[n - start] * sinc(p - n);
  return sum;
}

export function firBandEdges(cutoff: number) {
  return { lower: cutoff * 0.7, upper: Math.min(0.49, cutoff * 1.3) };
}

/** Symmetric, causal windowed-sinc FIR examples. Cutoff is in cycles/sample. */
export function firTaps(kind: FilterType, length: number, cutoff: number): number[] {
  integer(length, 3, 255, 'FIR length');
  if (length % 2 === 0 || !(cutoff > 0 && cutoff < 0.5) || !Number.isFinite(cutoff))
    throw new Error('Use an odd filter length and cutoff in (0, 0.5).');
  const mid = (length - 1) / 2;
  const low = (f: number, m: number) => 2 * f * sinc(2 * f * m);
  const { upper, lower } = firBandEdges(cutoff);
  const impulse = Array.from({ length }, (_, n) => {
    const m = n - mid,
      delta = m === 0 ? 1 : 0;
    if (kind === 'lowpass') return low(cutoff, m);
    if (kind === 'highpass') return delta - low(cutoff, m);
    const band = low(upper, m) - low(lower, m);
    return kind === 'bandpass' ? band : delta - band;
  });
  const taps = windowRecord(impulse, 'hamming');
  const reference = kind === 'highpass' ? Math.PI : kind === 'bandpass' ? Math.PI * (upper + lower) : 0;
  const gain = magnitude(dtft(taps, 0, [reference])[0]);
  return taps.map((v) => v / gain);
}

export function steadyFilter(taps: number[], input: Evaluator): Evaluator {
  return (n) => taps.reduce((sum, h, k) => sum + h * input(n - k), 0);
}

export const seriesPresets = [
  'Square',
  'Pulse train',
  'Triangle',
  'Sawtooth',
  'Half-wave sine',
  'Full-wave sine',
] as const;
export type SeriesPreset = (typeof seriesPresets)[number];
export function periodicPreset(name: SeriesPreset, period: number): Evaluator {
  const sine = makeGenerator('sine', 'ct', { amplitude: 1, frequency: 1 / period, phase: 0 });
  const parameters = { amplitude: 1, center: 0, period };
  switch (name) {
    case 'Square':
      return makeGenerator('squareWave', 'ct', { ...parameters, duty: 0.5 });
    case 'Pulse train':
      return makeGenerator('pulseTrain', 'ct', { ...parameters, duty: 0.25 });
    case 'Triangle':
      return makeGenerator('triangleWave', 'ct', parameters);
    case 'Sawtooth':
      return makeGenerator('sawtooth', 'ct', parameters);
    case 'Half-wave sine':
      return (x) => Math.max(0, sine(x));
    case 'Full-wave sine':
      return (x) => Math.abs(sine(x));
  }
}
