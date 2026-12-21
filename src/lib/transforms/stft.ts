import { fft } from './spectral.ts';

/**
 * The short-time Fourier transform shared by the Studio spectrogram and the
 * time–frequency lesson. A frame of `length` samples is weighted by a symmetric
 * window, zero-padded to `fftSize` and reduced to one-sided peak amplitudes, so a
 * steady sinusoid of amplitude A reads A at its bin whatever the window.
 */
export type StftWindow = 'rectangular' | 'hann' | 'hamming' | 'blackman';
export const STFT_WINDOWS: readonly StftWindow[] = ['rectangular', 'hann', 'hamming', 'blackman'];
export const windowLabels: Record<StftWindow, string> = {
  rectangular: 'Rectangular',
  hann: 'Hann',
  hamming: 'Hamming',
  blackman: 'Blackman',
};
/** Fraction of each frame shared with the next one. */
export const OVERLAPS = [0, 0.5, 0.75, 0.875] as const;
export type Overlap = (typeof OVERLAPS)[number];
/** Decibels shown below the strongest cell. */
export const DYNAMIC_RANGES = [40, 60, 80, 100, 120] as const;
export type DynamicRange = (typeof DYNAMIC_RANGES)[number];
export const MAX_TRANSFORM = 16384;
export const MAX_FRAMES = 8192;

export type TimeFrame = {
  /** Coordinate of the frame's first sample. */
  start: number;
  /** Coordinate of the frame's middle, half-way between samples for even lengths. */
  center: number;
  amplitudes: number[];
  peakIndex: number | null;
};
export type TimeFrequencyMap = {
  frames: TimeFrame[];
  frameLength: number;
  fftSize: number;
  hop: number;
  binSpacing: number;
  frameDuration: number;
  window: StftWindow;
  maximum: number;
};

/**
 * Symmetric window of `length` samples, w[n] for n = 0 … length − 1. Hann, Hamming and
 * Blackman are the generalized cosine windows a₀ − a₁cos(2πn/(L−1)) + a₂cos(4πn/(L−1)).
 * Lengths below three fall back to rectangular, because a symmetric Hann of length two
 * has zero total weight.
 */
export function windowFunction(name: StftWindow, length: number): number[] {
  if (!Number.isSafeInteger(length) || length < 1)
    throw new Error('A window needs at least one sample.');
  if (name === 'rectangular' || length < 3) return Array<number>(length).fill(1);
  const [a0, a1, a2] =
    name === 'hann' ? [0.5, 0.5, 0] : name === 'hamming' ? [0.54, 0.46, 0] : [0.42, 0.5, 0.08];
  return Array.from({ length }, (_, n) => {
    const u = (2 * Math.PI * n) / (length - 1);
    // Clamp the tiny negative rounding at the Blackman end points.
    return Math.max(0, a0 - a1 * Math.cos(u) + a2 * Math.cos(2 * u));
  });
}

/** The window actually used: lengths below three are always rectangular. */
export const effectiveWindow = (name: StftWindow, length: number): StftWindow =>
  length < 3 ? 'rectangular' : name;

export function nextPowerOfTwo(n: number) {
  return n <= 1 ? 1 : 2 ** Math.ceil(Math.log2(n));
}

/** Samples between the starts of neighbouring frames. Always at least one. */
export function hopFor(length: number, overlap: number) {
  if (!(overlap >= 0 && overlap < 1)) throw new Error('Overlap must be at least 0 and below 1.');
  return Math.max(1, Math.floor(length * (1 - overlap)));
}

/**
 * One-sided peak amplitudes of `length` samples starting at `offset`. The record is scaled
 * by its largest magnitude before the FFT to keep headroom in the butterflies.
 */
export function frameAmplitudes(
  samples: ArrayLike<number>,
  offset: number,
  weights: number[],
  sum: number,
  fftSize: number,
) {
  let largest = 0;
  for (let i = 0; i < weights.length; i++) largest = Math.max(largest, Math.abs(samples[offset + i]));
  const positiveCount = Math.floor(fftSize / 2) + 1;
  if (largest === 0) return { amplitudes: Array<number>(positiveCount).fill(0), peakIndex: null };
  const data = Array<number>(fftSize).fill(0);
  for (let i = 0; i < weights.length; i++) data[i] = (samples[offset + i] / largest) * weights[i];
  const result = fft(data);
  const amplitudes = Array.from({ length: positiveCount }, (_, k) => {
    const gain = k === 0 || 2 * k === fftSize ? 1 : 2;
    return (Math.hypot(result[k].re, result[k].im) / sum) * gain * largest;
  });
  if (!amplitudes.every(Number.isFinite))
    throw new Error('Spectral amplitude exceeds the numerical range. Scale down this signal.');
  let peakIndex = 0;
  for (let k = 1; k < amplitudes.length; k++) if (amplitudes[k] > amplitudes[peakIndex]) peakIndex = k;
  return { amplitudes, peakIndex: amplitudes[peakIndex] > 0 ? peakIndex : null };
}

export type StftOptions = {
  /** Samples per unit of the coordinate axis: per second in CT, 1 in DT. */
  rate: number;
  /** Coordinate of the first sample. */
  start: number;
  window: StftWindow;
  /** Frame length in samples. */
  length: number;
  /** Samples between frame starts. */
  hop: number;
  /** Transform size; defaults to the next power of two of the frame length. */
  fftSize?: number;
};

/**
 * Frames start every `hop` samples from the first sample. When the last full frame
 * stops short of the record's end, one more frame ending exactly at the last sample is
 * added, so no sample is left out and none is invented.
 */
export function stft(samples: ArrayLike<number>, o: StftOptions): TimeFrequencyMap {
  const total = samples.length;
  if (!(o.rate > 0) || !Number.isFinite(o.rate)) throw new Error('The sample rate must be positive.');
  if (!Number.isSafeInteger(o.length) || o.length < 1 || o.length > total)
    throw new Error('Choose a frame length between one sample and the record length.');
  if (!Number.isSafeInteger(o.hop) || o.hop < 1)
    throw new Error('The hop must be a whole number of samples.');
  const fftSize = o.fftSize ?? nextPowerOfTwo(o.length);
  if (
    !Number.isSafeInteger(fftSize) ||
    fftSize < o.length ||
    fftSize > MAX_TRANSFORM ||
    fftSize & (fftSize - 1)
  )
    throw new Error('The FFT size must be a power of two from the frame length up to 16,384.');
  const count = Math.floor((total - o.length) / o.hop) + 1 + ((total - o.length) % o.hop ? 1 : 0);
  if (count > MAX_FRAMES) throw new Error('Too many frames. Use a longer hop or a shorter record.');
  const name = effectiveWindow(o.window, o.length);
  const weights = windowFunction(name, o.length),
    sum = weights.reduce((a, b) => a + b, 0);
  const frames: TimeFrame[] = [];
  let maximum = 0;
  for (let offset = 0; ; offset = Math.min(total - o.length, offset + o.hop)) {
    const bins = frameAmplitudes(samples, offset, weights, sum, fftSize);
    frames.push({
      ...bins,
      start: o.start + offset / o.rate,
      center: o.start + (offset + (o.length - 1) / 2) / o.rate,
    });
    if (bins.peakIndex !== null) maximum = Math.max(maximum, bins.amplitudes[bins.peakIndex]);
    if (offset === total - o.length) break;
  }
  return {
    frames,
    frameLength: o.length,
    fftSize,
    hop: o.hop,
    binSpacing: o.rate / fftSize,
    frameDuration: o.length / o.rate,
    window: name,
    maximum,
  };
}

export type WindowMetrics = {
  /** Mean weight, Σw/L: the amplitude scale before normalization. */
  coherentGain: number;
  /** Equivalent noise bandwidth in bins of rate/L: L·Σw²/(Σw)². */
  enbw: number;
  /** Distance from the peak to the first null of the window's spectrum, in bins of rate/L. */
  firstNull: number;
  /** Highest side lobe relative to the peak, in dB. */
  sidelobe: number;
};

/** Window spectrum |W| in dB re its peak on a grid finer than the bins by `oversample`. */
function windowSpectrum(name: StftWindow, length: number) {
  const size = Math.min(MAX_TRANSFORM, nextPowerOfTwo(length) * 64);
  const w = windowFunction(name, length);
  const data = Array<number>(size).fill(0);
  w.forEach((v, i) => (data[i] = v));
  const spectrum = fft(data).slice(0, size / 2 + 1);
  const peak = Math.hypot(spectrum[0].re, spectrum[0].im);
  return {
    perBin: size / length,
    db: spectrum.map((c) => 20 * Math.log10(Math.max(1e-300, Math.hypot(c.re, c.im) / peak))),
  };
}

/** Numerical main-lobe and side-lobe figures of a window, measured from its spectrum. */
export function windowMetrics(name: StftWindow, length: number): WindowMetrics {
  const w = windowFunction(name, length);
  const sum = w.reduce((a, b) => a + b, 0),
    squares = w.reduce((a, b) => a + b * b, 0);
  const { perBin, db } = windowSpectrum(name, length);
  let k = 1;
  while (k < db.length - 1 && db[k + 1] < db[k]) k++;
  const sidelobe = k < db.length - 1 ? Math.max(...db.slice(k + 1)) : -Infinity;
  return {
    coherentGain: sum / length,
    enbw: (length * squares) / (sum * sum),
    firstNull: k / perBin,
    sidelobe,
  };
}

/** The window's own spectrum in dB, from −span to +span bins of rate/L. */
export function windowSpectrumPlot(name: StftWindow, length: number, span = 8) {
  const { perBin, db } = windowSpectrum(name, length);
  const last = Math.min(db.length - 1, Math.round(span * perBin));
  const right = db.slice(0, last + 1).map((y, k) => ({ x: k / perBin, y: Math.max(-140, y) }));
  return [
    ...right
      .slice(1)
      .reverse()
      .map((p) => ({ x: -p.x, y: p.y })),
    ...right,
  ];
}

export type Resolution = {
  /** Frame duration L/rate: events closer than this blur together in time. */
  duration: number;
  /** Native bin spacing rate/L before zero-padding. */
  binSpacing: number;
  /** Equivalent noise bandwidth in frequency units: ENBW·rate/L. */
  bandwidth: number;
  /** Two equal tones closer than about this (the main-lobe half-width) merge. */
  separation: number;
  /** duration × bandwidth: fixed by the window shape, whatever the length. */
  product: number;
};

export function resolution(name: StftWindow, length: number, rate: number): Resolution {
  const m = windowMetrics(effectiveWindow(name, length), length);
  const duration = length / rate,
    binSpacing = rate / length;
  return {
    duration,
    binSpacing,
    bandwidth: m.enbw * binSpacing,
    separation: m.firstNull * binSpacing,
    product: duration * m.enbw * binSpacing,
  };
}
