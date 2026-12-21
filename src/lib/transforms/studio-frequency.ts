import { compile } from '../signal-engine/graph.ts';
import { validateWindow } from '../signal-engine/numerical.ts';
import type { Domain, Point, SignalNode, Viewport } from '../signal-engine/types.ts';
import { fft, windowRecord } from './spectral.ts';

export type FrequencyWindow = 'rectangular' | 'hann';
export type AmplitudeScale = 'linear' | 'db';
export type FrequencyRecord = {
  samples: number[];
  domain: Domain;
  start: number;
  rate: number;
};
export type AmplitudeSpectrum = {
  amplitudes: number[];
  binSpacing: number;
  nativeSpacing: number;
  fftSize: number;
  window: FrequencyWindow;
  peakIndex: number | null;
};
export type TimeFrame = {
  start: number;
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
  window: FrequencyWindow;
  maximum: number;
};
export const MAX_TRANSFORM = 16384;
export const DB_FLOOR = -120;

export function frequencyRecord(
  nodes: SignalNode[],
  id: string,
  view: Pick<Viewport, 'xMin' | 'xMax'>,
  ctCount = 1024,
): FrequencyRecord {
  const node = nodes.find((n) => n.id === id);
  if (!node) throw new Error('Select an existing signal for frequency analysis.');
  validateWindow(view.xMin, view.xMax, node.domain);
  const ct = node.domain === 'ct';
  if (ct && (!Number.isSafeInteger(ctCount) || ctCount < 8 || ctCount > 4096))
    throw new Error('Choose 8–4,096 continuous-time samples.');
  const start = ct ? view.xMin : Math.ceil(view.xMin);
  const count = ct ? ctCount : Math.floor(view.xMax) - start + 1;
  if (count <= 0)
    throw new Error(
      'This interval contains no integer indices. Expand the time window to include a sample.',
    );
  const rate = ct ? count / (view.xMax - view.xMin) : 1;
  if (!Number.isFinite(rate) || rate <= 0)
    throw new Error('This observation window cannot be sampled at a finite rate.');
  const input = compile(nodes, id);
  const samples = Array.from({ length: count }, (_, i) => input(start + i / rate));
  if (!samples.every(Number.isFinite))
    throw new Error(
      'The selected record contains nonfinite values. Change the signal parameters or narrow the time window.',
    );
  return { samples, domain: node.domain, start, rate };
}

function transformSize(length: number, padding: number) {
  if (!Number.isSafeInteger(length) || length < 1 || length > MAX_TRANSFORM)
    throw new Error('The FFT needs 1–16,384 samples.');
  if (![1, 2, 4].includes(padding)) throw new Error('Choose a padding factor of 1, 2, or 4.');
  return length === 1 ? 1 : Math.min(MAX_TRANSFORM, 2 ** Math.ceil(Math.log2(length)) * padding);
}

export function windowWeights(length: number, selected: FrequencyWindow) {
  // The symmetric Hann has zero total weight at length two.
  const name = length < 3 ? 'rectangular' : selected;
  const weights = windowRecord(Array<number>(length).fill(1), name);
  return { name, weights, sum: weights.reduce((a, b) => a + b, 0) };
}

function computeBins(
  samples: number[],
  offset: number,
  weights: number[],
  sum: number,
  fftSize: number,
) {
  let largest = 0;
  for (let i = 0; i < weights.length; i++) largest = Math.max(largest, Math.abs(samples[offset + i]));
  const positiveCount = Math.floor(fftSize / 2) + 1;
  if (largest === 0) return { amplitudes: Array<number>(positiveCount).fill(0), peakIndex: null };
  // Scaling before the FFT preserves headroom for the intermediate butterfly sums.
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

export function amplitudeSpectrum(
  record: FrequencyRecord,
  selected: FrequencyWindow = 'rectangular',
  padding = 1,
): AmplitudeSpectrum {
  const length = record.samples.length,
    fftSize = transformSize(length, padding),
    w = windowWeights(length, selected);
  return {
    ...computeBins(record.samples, 0, w.weights, w.sum, fftSize),
    binSpacing: record.rate / fftSize,
    nativeSpacing: record.rate / length,
    fftSize,
    window: w.name,
  };
}

export function spectrogram(
  record: FrequencyRecord,
  selected: FrequencyWindow = 'hann',
  requestedLength = 0,
): TimeFrequencyMap {
  const length = record.samples.length;
  transformSize(length, 1);
  if (!Number.isSafeInteger(requestedLength) || requestedLength < 0 || requestedLength > 1024)
    throw new Error('Choose an STFT frame length up to 1,024 samples.');
  const desired = requestedLength || Math.min(512, Math.max(8, 2 ** Math.floor(Math.log2(length / 4))));
  const frameLength = Math.min(length, desired);
  const hop = Math.max(1, Math.floor(frameLength / 4)),
    fftSize = transformSize(frameLength, 1);
  const w = windowWeights(frameLength, selected),
    frames: TimeFrame[] = [];
  let maximum = 0;
  for (let offset = 0; ; offset = Math.min(length - frameLength, offset + hop)) {
    const bins = computeBins(record.samples, offset, w.weights, w.sum, fftSize);
    const start = record.start + offset / record.rate;
    const center = record.start + (offset + (frameLength - 1) / 2) / record.rate;
    frames.push({ ...bins, start, center });
    if (bins.peakIndex !== null) maximum = Math.max(maximum, bins.amplitudes[bins.peakIndex]);
    if (offset === length - frameLength) break;
  }
  return {
    frames,
    frameLength,
    fftSize,
    hop,
    binSpacing: record.rate / fftSize,
    frameDuration: frameLength / record.rate,
    window: w.name,
    maximum,
  };
}

export function displayAmplitude(amplitude: number, scale: AmplitudeScale, clip = false) {
  if (scale === 'linear') return amplitude;
  const decibels = amplitude === 0 ? -Infinity : 20 * Math.log10(amplitude);
  return clip ? Math.max(DB_FLOOR, decibels) : decibels;
}

/** Bucket maxima retain narrow spectral lines when many physical bins share a display column. */
export function spectrumPlot(s: AmplitudeSpectrum, scale: AmplitudeScale, maxColumns = 640): Point[] {
  const values = s.amplitudes;
  if (values.length <= maxColumns)
    return values.map((a, k) => ({ x: k * s.binSpacing, y: displayAmplitude(a, scale, true) }));
  const points: Point[] = [];
  for (let bucket = 0; bucket < maxColumns; bucket++) {
    const start = Math.floor((bucket * values.length) / maxColumns),
      end = Math.floor(((bucket + 1) * values.length) / maxColumns);
    let max = start,
      min = start;
    for (let k = start + 1; k < end; k++) {
      if (values[k] > values[max]) max = k;
      if (values[k] < values[min]) min = k;
    }
    for (const k of min === max ? [min] : [min, max].sort((a, b) => a - b))
      points.push({ x: k * s.binSpacing, y: displayAmplitude(values[k], scale, true) });
  }
  if (points[0].x !== 0) points.unshift({ x: 0, y: displayAmplitude(values[0], scale, true) });
  const last = values.length - 1;
  if (points.at(-1)!.x !== last * s.binSpacing)
    points.push({ x: last * s.binSpacing, y: displayAmplitude(values[last], scale, true) });
  return points;
}

/** The analysed record as plot points at its absolute sample coordinates. */
export function recordPoints(record: FrequencyRecord) {
  return record.samples.map((y, i) => ({ x: record.start + i / record.rate, y }));
}

/** One spectrogram frame as a spectrum plot in linear amplitude or clipped dB. */
export function framePlot(map: TimeFrequencyMap, index: number, scale: AmplitudeScale) {
  const frame = map.frames[Math.max(0, Math.min(map.frames.length - 1, index))];
  return frame.amplitudes.map((a, i) => ({ x: i * map.binSpacing, y: displayAmplitude(a, scale, true) }));
}

/** First and last sample coordinates that a spectrogram frame covers. */
export function frameSpan(map: TimeFrequencyMap, index: number, rate: number): [number, number] {
  const frame = map.frames[Math.max(0, Math.min(map.frames.length - 1, index))];
  return [frame.start, frame.start + (map.frameLength - 1) / rate];
}

export function nearestFrame(frames: TimeFrame[], coordinate: number): number {
  let lo = 0,
    hi = frames.length - 1;
  while (lo < hi) {
    const mid = (lo + hi) >>> 1;
    if (frames[mid].center < coordinate) lo = mid + 1;
    else hi = mid;
  }
  return lo === 0 ||
    Math.abs(frames[lo].center - coordinate) < Math.abs(frames[lo - 1].center - coordinate)
    ? lo
    : lo - 1;
}

const stops = [
  [13, 17, 34],
  [45, 33, 77],
  [85, 60, 141],
  [148, 103, 195],
  [100, 187, 199],
  [190, 246, 211],
];
function color(level: number) {
  const u = Math.max(0, Math.min(1, level)) * (stops.length - 1),
    i = Math.min(stops.length - 2, Math.floor(u)),
    f = u - i;
  return stops[i].map((v, k) => Math.round(v + (stops[i + 1][k] - v) * f));
}

/** Raster buckets retain the strongest time-frequency cell. Probe values always come from unpooled data. */
export function heatmapRaster(map: TimeFrequencyMap, scale: AmplitudeScale) {
  const bins = map.frames[0].amplitudes.length,
    width = Math.min(640, map.frames.length),
    height = Math.min(256, bins);
  const pooled = new Float64Array(width * height),
    pixels = new Uint8ClampedArray(width * height * 4);
  const first = map.frames[0].center,
    last = map.frames.at(-1)!.center;
  const max = map.maximum;
  const high =
    scale === 'db' ? (max === 0 ? 0 : Math.max(DB_FLOOR + 1, displayAmplitude(max, 'db'))) : max || 1;
  const low = scale === 'db' ? Math.max(DB_FLOOR, high - 80) : 0;
  const filled = new Uint8Array(width);
  const addColumn = (frame: TimeFrame, col: number) => {
    filled[col] = 1;
    for (let k = 0; k < bins; k++) {
      const row = height - 1 - Math.min(height - 1, Math.floor((k * height) / bins)),
        idx = row * width + col;
      pooled[idx] = Math.max(pooled[idx], frame.amplitudes[k]);
    }
  };
  map.frames.forEach((frame) => {
    const col =
      last === first
        ? 0
        : Math.min(width - 1, Math.floor(((frame.center - first) / (last - first)) * width));
    addColumn(frame, col);
  });
  for (let col = 0; col < width; col++)
    if (!filled[col]) {
      const center = first + ((last - first) * (col + 0.5)) / width;
      addColumn(map.frames[nearestFrame(map.frames, center)], col);
    }
  const palette = Array.from({ length: 256 }, (_, i) => color(i / 255));
  for (let i = 0; i < pooled.length; i++) {
    const u = (displayAmplitude(pooled[i], scale, true) - low) / (high - low);
    const rgb = palette[Math.round(255 * Math.min(1, Math.max(0, u)))];
    pixels.set(rgb, i * 4);
    pixels[i * 4 + 3] = 255;
  }
  return { width, height, pixels, low, high };
}

export type FrequencySettings = {
  mode: 'spectrum' | 'spectrogram';
  window: FrequencyWindow;
  scale: AmplitudeScale;
  ctCount: 256 | 512 | 1024 | 2048 | 4096;
  padding: 1 | 2 | 4;
  frameLength: 0 | 8 | 16 | 32 | 64 | 128 | 256 | 512 | 1024;
};
export const defaultFrequencySettings: FrequencySettings = {
  mode: 'spectrum',
  window: 'rectangular',
  scale: 'linear',
  ctCount: 1024,
  padding: 1,
  frameLength: 0,
};
export function validateFrequencySettings(value: unknown): value is FrequencySettings {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const v = value as Partial<FrequencySettings>;
  return (
    Object.keys(v).every((k) => Object.hasOwn(defaultFrequencySettings, k)) &&
    (v.mode === 'spectrum' || v.mode === 'spectrogram') &&
    (v.window === 'rectangular' || v.window === 'hann') &&
    (v.scale === 'linear' || v.scale === 'db') &&
    typeof v.ctCount === 'number' &&
    [256, 512, 1024, 2048, 4096].includes(v.ctCount) &&
    typeof v.padding === 'number' &&
    [1, 2, 4].includes(v.padding) &&
    typeof v.frameLength === 'number' &&
    [0, 8, 16, 32, 64, 128, 256, 512, 1024].includes(v.frameLength)
  );
}
export function spectrumCsv(record: FrequencyRecord, spectrum: AmplitudeSpectrum): string {
  const ct = record.domain === 'ct';
  const header = [
    'bin',
    ct ? 'frequency_Hz' : 'frequency_cycles_per_sample',
    'one_sided_amplitude',
    'dB_re_1_amplitude_unit',
    'window',
    'record_samples',
    'fft_length',
    ct ? 'sample_rate_Hz' : 'normalized_sample_rate',
    ct ? 'first_time_s' : 'first_index',
  ];
  const rows = spectrum.amplitudes.map((a, i) =>
    [
      i,
      i * spectrum.binSpacing,
      a,
      displayAmplitude(a, 'db'),
      spectrum.window,
      record.samples.length,
      spectrum.fftSize,
      record.rate,
      record.start,
    ].join(','),
  );
  return [header.join(','), ...rows].join('\r\n') + '\r\n';
}

export type SpectralPeak = {
  bin: number;
  first: number;
  last: number;
  frequency: number;
  amplitude: number;
};

/** Find distinct maxima in the full calibrated spectrum before any chart downsampling. */
export function localSpectralPeaks(spectrum: AmplitudeSpectrum, limit = 5): SpectralPeak[] {
  const a = spectrum.amplitudes;
  if (spectrum.peakIndex === null || !a.length || limit < 1) return [];
  const cutoff = a[spectrum.peakIndex] * 1e-12;
  const same = (x: number, y: number) => Math.abs(x - y) <= 64 * Number.EPSILON * Math.max(x, y);
  const peaks: SpectralPeak[] = [];
  for (let first = 0; first < a.length; ) {
    let last = first;
    while (last + 1 < a.length && same(a[first], a[last + 1])) last++;
    const left = first === 0 || a[first] > a[first - 1];
    const right = last === a.length - 1 || a[last] > a[last + 1];
    const bounded = first > 0 || last < a.length - 1 || a.length === 1;
    if (a[first] > cutoff && left && right && bounded) {
      const bin = Math.floor((first + last) / 2);
      peaks.push({ bin, first, last, frequency: bin * spectrum.binSpacing, amplitude: a[bin] });
    }
    first = last + 1;
  }
  return peaks
    .sort((x, y) => (same(x.amplitude, y.amplitude) ? x.bin - y.bin : y.amplitude - x.amplitude))
    .slice(0, limit);
}
