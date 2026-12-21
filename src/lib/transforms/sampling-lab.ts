import { makeGenerator, sinusoid, type Evaluator } from '../signal-engine/generators.ts';
import { compile } from '../signal-engine/graph.ts';
import { describeHarmonic } from '../signal-engine/harmonics.ts';
import { predictionNumber } from '../signal-engine/prediction-number.ts';
import type { Point, SignalNode } from '../signal-engine/types.ts';
import { aliasFrequency, grid, sinc, sincInterpolation } from './spectral.ts';
import { amplitudeSpectrum } from './studio-frequency.ts';

export type SamplingSettings = {
  source: string;
  frequency: number;
  phase: number;
  rate: number;
  duration: number;
  radius: number;
  method: 'sinc' | 'linear' | 'hold';
  mode: 'predict' | 'explore';
};

export const defaultSamplingSettings: SamplingSettings = {
  source: 'tone',
  frequency: 7,
  phase: 0,
  rate: 8,
  duration: 1,
  radius: 8,
  method: 'sinc',
  mode: 'predict',
};

function between(value: unknown, min: number, max: number) {
  return typeof value === 'number' && Number.isFinite(value) && value >= min && value <= max;
}

export function validateSamplingSettings(value: unknown): value is SamplingSettings {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const s = value as Partial<SamplingSettings>;
  return (
    Object.keys(s).every((key) => Object.hasOwn(defaultSamplingSettings, key)) &&
    (s.source === 'tone' ||
      (typeof s.source === 'string' &&
        s.source.startsWith('signal:') &&
        s.source.length <= 103 &&
        s.source.slice(7).trim().length > 0 &&
        !/[\uD800-\uDFFF]/u.test(s.source) &&
        !Array.from(s.source).some((char) => char.charCodeAt(0) < 32))) &&
    between(s.frequency, 0, 24) &&
    between(s.phase, -180, 180) &&
    between(s.rate, 2, 48) &&
    between(s.duration, 0.5, 4) &&
    between(s.radius, 2, 32) &&
    Number.isInteger(s.radius) &&
    (s.method === 'sinc' || s.method === 'linear' || s.method === 'hold') &&
    (s.mode === 'predict' || s.mode === 'explore')
  );
}

type Acquisition = Pick<SamplingSettings, 'rate' | 'duration' | 'radius' | 'method'>;

/**
 * Reconstruct a signal between its samples. `captured[i]` holds sample n = first + i.
 * Hold keeps the previous sample, linear joins neighbours, and sinc sums the
 * truncated ideal interpolator over the given radius.
 */
export function reconstructor(
  captured: number[],
  first: number,
  { rate, radius, method }: Pick<SamplingSettings, 'rate' | 'radius' | 'method'>,
) {
  const sample = (n: number) => captured[n - first];
  return function reconstructAt(t: number) {
    const q = sampleCoordinate(t, rate);
    const n = Math.floor(q);
    if (method === 'hold' || Number.isInteger(q)) return sample(n);
    const fraction = q - n;
    if (method === 'linear') return finiteValue(sample(n) * (1 - fraction) + sample(n + 1) * fraction);
    return finiteValue(sincInterpolation(captured, first, rate, t, radius));
  };
}

function sampleCoordinate(t: number, rate: number) {
  const coordinate = t * rate;
  const nearest = Math.round(coordinate);
  return Math.abs(coordinate - nearest) <= 4 * Number.EPSILON * Math.max(1, Math.abs(coordinate))
    ? nearest
    : coordinate;
}

function finiteValue(value: number) {
  if (!Number.isFinite(value))
    throw new Error(
      'The signal or reconstruction exceeds the numerical range. Reduce its amplitude or observation duration.',
    );
  return value;
}

/** Capture neighboring samples for interpolation. Only instants in [0,duration) enter the spectrum. */
export function samplingWaveform(
  input: Evaluator,
  settings: Acquisition,
  plotCount: number,
  includeKnots: boolean,
  readSample: (n: number) => number = (n) => input(n / settings.rate),
) {
  const { rate, duration, radius, method } = settings;
  const margin = method === 'sinc' ? radius : 0;
  const end = sampleCoordinate(duration, rate);
  const first = -margin,
    last = (method === 'linear' ? Math.ceil(end) : Math.floor(end)) + margin;
  const captured = Array.from({ length: last - first + 1 }, (_, i) =>
    finiteValue(readSample(i + first)),
  );
  const sample = (n: number) => captured[n - first];
  const stems: Point[] = [];
  for (let n = 0; n <= last && n / rate <= duration; n++) stems.push({ x: n / rate, y: sample(n) });
  const recordSamples = stems.filter((p) => p.x < duration).map((p) => p.y);
  const reconstructAt = reconstructor(captured, first, { rate, radius, method });

  const times = grid(0, duration, plotCount);
  const original = times.map((x) => ({ x, y: finiteValue(input(x)) }));
  const error = original.map(({ x, y }) => ({ x, y: finiteValue(reconstructAt(x) - y) }));
  const largest = error.reduce((m, p) => Math.max(m, Math.abs(p.y)), 0);
  const rmse =
    largest === 0
      ? 0
      : largest * Math.sqrt(error.reduce((sum, p) => sum + (p.y / largest) ** 2, 0) / error.length);
  const drawTimes = includeKnots
    ? [...new Set([...times, ...stems.map((p) => p.x)])].sort((a, b) => a - b)
    : times;
  const knotIndices = new Map(stems.map(({ x }, i) => [x, i]));
  // At a hold discontinuity draw both one-sided limits at the same time.
  function draw(fn: (x: number) => number, leftLimit?: (index: number) => number): Point[] {
    return drawTimes.flatMap((x) => {
      const n = knotIndices.get(x);
      const point = { x, y: finiteValue(fn(x)) };
      return leftLimit && n !== undefined && n > 0
        ? [{ x, y: finiteValue(leftLimit(n)) }, point]
        : [point];
    });
  }

  const reconstructed = draw(reconstructAt, method === 'hold' ? (n) => sample(n - 1) : undefined);
  const drawError =
    method === 'hold'
      ? draw(
          (t) => reconstructAt(t) - input(t),
          (n) => {
            const t = n / rate;
            // Inspect both signals immediately before a hold jump. A source step
            // at that same instant also changes value and can be reproduced exactly.
            return sample(n - 1) - input(t - t * Number.EPSILON);
          },
        )
      : error;

  function contribution(index: number): Point[] {
    if (!Number.isSafeInteger(index) || index < 0 || index >= stems.length) return [];
    return draw(
      (t) => {
        const offset = sampleCoordinate(t, rate) - index;
        if (method === 'hold') return offset >= 0 && offset < 1 ? sample(index) : 0;
        const weight =
          method === 'linear'
            ? Math.max(0, 1 - Math.abs(offset))
            : Math.abs(offset) <= radius
              ? sinc(offset)
              : 0;
        return sample(index) * weight;
      },
      method === 'hold' ? (n) => (n - 1 === index ? sample(index) : 0) : undefined,
    );
  }
  return {
    original,
    stems,
    reconstructed,
    error: drawError,
    rmse,
    recordSamples,
    contribution,
    samplePeriod: 1 / rate,
    nyquist: rate / 2,
  };
}

export type SamplingPrediction = {
  kind: 'tone' | 'peak' | 'silent';
  frequency: number | null;
};

/** The analog input of a sampling experiment, and an exact reader for its samples. */
export function samplingSource(nodes: SignalNode[], settings: SamplingSettings) {
  if (!validateSamplingSettings(settings)) throw new Error('Choose valid sampling controls.');
  const { source, frequency, phase, rate } = settings;
  let input: Evaluator;
  let harmonic: ReturnType<typeof describeHarmonic>;
  if (source === 'tone') {
    input = makeGenerator('cosine', 'ct', { frequency, phase, amplitude: 1 });
    harmonic = { dc: 0, amplitude: 1, frequency, phase: phase / 360 + 0.25 };
  } else {
    const id = source.slice(7);
    if (!nodes.some((n) => n.id === id && n.domain === 'ct'))
      throw new Error('Select an available continuous-time Studio signal.');
    input = compile(nodes, id);
    harmonic = describeHarmonic(nodes, id);
    if (harmonic && !Object.values(harmonic).every(Number.isFinite)) harmonic = undefined;
  }
  const analogHz = harmonic ? Math.abs(harmonic.frequency) : null;
  const signedFoldedHz = analogHz === null ? null : aliasFrequency(analogHz, rate);
  const foldedHz = signedFoldedHz === null ? null : Math.abs(signedFoldedHz);
  const turns =
    analogHz !== null && signedFoldedHz !== null ? Math.round((analogHz - signedFoldedHz) / rate) : NaN;
  const foldMultiple = Number.isSafeInteger(turns) ? turns : null;
  // Integer-sample turns may be reduced modulo one before the sinusoid is evaluated.
  // This keeps DC and Nyquist phase nulls exact even for fractional sample rates.
  const h = harmonic;
  const observedTurns = h ? aliasFrequency(h.frequency, rate) / rate : 0;
  function harmonicSample(n: number) {
    if (!h) return input(n / rate);
    const phase = h.phase % 1;
    if (observedTurns === 0 || Math.abs(observedTurns) === 0.5) {
      const sign = observedTurns !== 0 && n % 2 !== 0 ? -1 : 1;
      return h.dc + sign * h.amplitude * sinusoid(phase);
    }
    return h.dc + h.amplitude * sinusoid(phase + n * observedTurns);
  }
  return { input, harmonic, analogHz, signedFoldedHz, foldedHz, foldMultiple, harmonicSample };
}

export function samplingLab(nodes: SignalNode[], settings: SamplingSettings) {
  const {
    input,
    harmonic: h,
    analogHz,
    signedFoldedHz,
    foldedHz,
    foldMultiple,
    harmonicSample,
  } = samplingSource(nodes, settings);
  const { rate, duration } = settings;
  const requestedCount = Math.max(401, Math.ceil(duration * (analogHz ?? rate) * 24) + 1);
  const wave = samplingWaveform(input, settings, Math.min(4097, requestedCount), true, harmonicSample);
  const { recordSamples, ...result } = wave;
  const fft = amplitudeSpectrum(
    { samples: recordSamples, rate, domain: 'ct', start: 0 },
    'rectangular',
    1,
  );
  const spectrum = fft.amplitudes.map((y, i) => ({ x: i * fft.binSpacing, y }));
  const strongest = fft.peakIndex === null ? 0 : fft.amplitudes[fft.peakIndex];
  const tieTolerance = strongest * (32 * Number.EPSILON * Math.max(1, Math.log2(fft.fftSize)));
  const peak = strongest === 0 ? undefined : spectrum.find((p) => strongest - p.y <= tieTolerance);
  const peakHz = peak?.x ?? null;
  let prediction: SamplingPrediction = { kind: 'peak', frequency: peakHz };
  if (peakHz === null) prediction = { kind: 'silent', frequency: null };
  else if (h && foldedHz !== null) {
    const constant = h.amplitude === 0 || (foldedHz === rate / 2 && sinusoid(h.phase) === 0);
    prediction = { kind: 'tone', frequency: constant ? 0 : foldedHz };
  }
  return {
    ...result,
    spectrum,
    sampleCount: recordSamples.length,
    fftSize: fft.fftSize,
    binSpacing: fft.binSpacing,
    analogHz,
    signedFoldedHz,
    foldMultiple,
    foldedHz,
    peakHz,
    prediction,
    analogTraceLimited: requestedCount > 4097,
  };
}

export type SamplingLabResult = ReturnType<typeof samplingLab>;

export function gradeSamplingPrediction(
  result: SamplingLabResult,
  guess: string,
): 'invalid' | 'correct' | 'wrong' {
  if (guess.trim().toLowerCase() === 'none')
    return result.prediction.kind === 'silent' ? 'correct' : 'wrong';
  const actual = predictionNumber(guess);
  if (actual === undefined || actual < 0) return 'invalid';
  const expected = result.prediction.frequency;
  if (expected === null || actual > result.nyquist) return 'wrong';
  const tolerance = Math.min(
    Math.max(1e-8, 0.005 * expected),
    result.prediction.kind === 'peak' ? result.binSpacing * 0.25 : Infinity,
  );
  return Math.abs(actual - expected) <= tolerance ? 'correct' : 'wrong';
}
