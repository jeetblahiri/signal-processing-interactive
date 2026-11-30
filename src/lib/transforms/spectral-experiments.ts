import type { Domain, Point, SignalNode } from '../signal-engine/types.ts';
import { compile } from '../signal-engine/graph.ts';
import { makeGenerator } from '../signal-engine/generators.ts';
import type { Evaluator } from '../signal-engine/generators.ts';
import { transform } from '../signal-engine/transformations.ts';
import { compose } from '../signal-engine/composition.ts';
import {
  aliasFrequency,
  ctft,
  ctSeries,
  dft,
  dtft,
  dtSeries,
  fft,
  firBandEdges,
  firTaps,
  grid,
  inverseCtft,
  inverseDft,
  magnitude,
  periodicPreset,
  seriesAt,
  seriesPresets,
  steadyFilter,
  windowRecord,
} from './spectral.ts';
import type { Complex, FilterType, SeriesPreset, WindowType } from './spectral.ts';
import { samplingWaveform } from './sampling-lab.ts';

const tau = 2 * Math.PI;
const curve = (coordinates: number[], fn: Evaluator): Point[] =>
  coordinates.map((x) => ({ x, y: fn(x) }));
const integers = (start: number, count: number) => Array.from({ length: count }, (_, i) => start + i);

function sourceFunction(nodes: SignalNode[], source: string, fallback: Evaluator) {
  const id = source.startsWith('studio/') ? source.slice(7) : undefined;
  return id && nodes.some((n) => n.id === id) ? compile(nodes, id) : fallback;
}
function tone(domain: Domain, frequency: number, phase = 0, cosine = false) {
  return makeGenerator(cosine ? 'cosine' : 'sine', domain, { amplitude: 1, frequency, phase });
}

export function seriesExperiment(
  nodes: SignalNode[],
  o: { domain: Domain; source: string; order: number; size: number; period: number; selected: number },
) {
  const ct = o.domain === 'ct',
    span = ct ? o.period : o.size,
    limit = ct ? 24 : Math.floor(o.size / 2);
  const k = Math.min(o.order, limit),
    selectedK = Math.min(o.selected, k);
  const preset = seriesPresets.includes(o.source as SeriesPreset)
    ? (o.source as SeriesPreset)
    : 'Square';
  const input = sourceFunction(nodes, o.source, periodicPreset(preset, span));
  const periodic = (q: number) => input(q - span * Math.floor(q / span));
  const bins = ct ? ctSeries(periodic, span, k) : dtSeries(integers(0, o.size).map(periodic), k);
  const xs = ct ? grid(-span / 2, 1.5 * span, 401) : integers(-Math.floor(o.size / 2), 2 * o.size + 1);
  const terms = bins.filter((c) => Math.abs(c.x) === selectedK);
  return {
    span,
    limit,
    k,
    selectedK,
    bins,
    ck: bins.find((c) => c.x === selectedK)!,
    spacing: ct ? 1 / span : tau / span,
    original: curve(xs, periodic),
    sum: curve(xs, (q) => seriesAt(bins, q, span)),
    harmonic: curve(xs, (q) => seriesAt(terms, q, span)),
  };
}

export function continuousSpectrumExperiment(
  nodes: SignalNode[],
  o: { source: string; width: number; shift: number; half: number; band: number },
) {
  const base =
    o.source === 'Rectangular pulse'
      ? makeGenerator('rectangle', 'ct', { amplitude: 1, width: o.width, center: 0 })
      : makeGenerator('gaussian', 'ct', { amplitude: 1, sigma: o.width, center: 0 });
  const input = transform('shift', o.shift, sourceFunction(nodes, o.source, base));
  const times = grid(-o.half, o.half, 301),
    omega = grid(-o.band, o.band, 321),
    intervals = 768;
  const bins = ctft(input, -o.half, o.half, omega, intervals);
  return {
    original: curve(times, input),
    inverse: inverseCtft(bins, times).map((c) => ({ x: c.x, y: c.re })),
    bins,
    dc: bins[160].re,
    coefficientAt: (omega: number) => ctft(input, -o.half, o.half, [omega], intervals)[0],
    timeStep: (2 * o.half) / intervals,
    omegaStep: (2 * o.band) / (omega.length - 1),
  };
}

export function discreteSpectrumExperiment(
  nodes: SignalNode[],
  o: { source: string; values: number[]; start: number; length: number },
) {
  const input = sourceFunction(
    nodes,
    o.source,
    makeGenerator('sequence', 'dt', { start: o.start, values: o.values }),
  );
  const xs = integers(o.start, o.source === 'Manual sequence' ? o.values.length : o.length);
  const original = curve(xs, input),
    v = original.map((p) => p.y);
  const bins = dtft(v, o.start, grid(-tau, tau, 513)),
    inverse = inverseCtft(bins.slice(128, 385), xs);
  return {
    original,
    bins,
    dc: bins[256].re,
    coefficientAt: (omega: number) => dtft(v, o.start, [omega])[0],
    error: Math.max(...inverse.map((c, i) => Math.abs(c.re - v[i]))),
  };
}

export function dftExperiment(
  nodes: SignalNode[],
  o: {
    source: string;
    values: number[];
    cycles: number;
    length: number;
    padding: number;
    win: WindowType;
    method: string;
  },
) {
  const input =
    o.source === 'Manual sequence'
      ? makeGenerator('sequence', 'dt', { start: 0, values: o.values })
      : sourceFunction(nodes, o.source, tone('dt', o.cycles / o.length, 0, true));
  const original = curve(integers(0, o.length), input),
    record = windowRecord(
      original.map((p) => p.y),
      o.win,
    );
  const n = o.length * o.padding,
    data = [...record, ...Array<number>(n - o.length).fill(0)];
  const bins = (o.method === 'FFT' ? fft(data) : dft(data)).map((c, k) => ({ ...c, x: (tau * k) / n }));
  const dense = dtft(record, 0, grid(0, tau, 385)),
    recovered = inverseDft(bins);
  return {
    original,
    windowed: record.map((y, x) => ({ x, y })),
    bins,
    dense,
    n,
    spacing: tau / n,
    error: Math.max(...recovered.map((v, i) => Math.abs(v - data[i]))),
    padded: data,
  };
}

export function responseExperiment(
  nodes: SignalNode[],
  o: { source: string; kind: FilterType; length: number; cutoff: number; freq: number },
) {
  const taps = firTaps(o.kind, o.length, o.cutoff),
    input = sourceFunction(nodes, o.source, tone('dt', o.freq, 0, true)),
    output = steadyFilter(taps, input);
  const bins = dtft(taps, 0, grid(-Math.PI, Math.PI, 401)),
    at = dtft(taps, 0, [tau * o.freq])[0],
    xs = integers(0, 48);
  const gain = magnitude(at);
  return {
    bins,
    at,
    gain,
    phase: gain > 1e-9 ? Math.atan2(at.im, at.re) : null,
    groupDelay: (o.length - 1) / 2,
    ...firBandEdges(o.cutoff),
    original: curve(xs, input),
    filtered: curve(xs, output),
  };
}

export function samplingExperiment(
  nodes: SignalNode[],
  o: {
    source: string;
    frequency: number;
    phase: number;
    rate: number;
    radius: number;
    duration: number;
  },
) {
  const input = sourceFunction(nodes, o.source, tone('ct', o.frequency, o.phase));
  const { stems, original, reconstructed, samplePeriod, nyquist, rmse } = samplingWaveform(
    input,
    { ...o, method: 'sinc' },
    401,
    false,
  );
  return {
    stems,
    original,
    reconstructed,
    samplePeriod,
    nyquist,
    rmse,
    folded: Math.abs(aliasFrequency(o.frequency, o.rate)),
  };
}

export function modulationExperiment(
  nodes: SignalNode[],
  o: { source: string; mode: string; freq: number; carrier: number; amplitude: number; depth: number },
) {
  const one = tone('ct', o.freq, 0, true);
  const two = compose(
    'add',
    transform('gain', 0.6, one),
    transform('gain', 0.4, tone('ct', o.freq * 1.5, 0, true)),
  );
  const msg = sourceFunction(nodes, o.source, o.source === 'Two tones' ? two : one);
  const envelope =
    o.mode === 'Suppressed carrier' ? msg : transform('offset', 1, transform('gain', o.depth, msg));
  const result = compose(
    'multiply',
    envelope,
    transform('gain', o.amplitude, tone('ct', o.carrier, 0, true)),
  );
  const times = grid(-0.5, 0.5, 461),
    freqs = grid(-24, 24, 385),
    omega = freqs.map((f) => tau * f);
  const spectrum = (fn: Evaluator) =>
    ctft(fn, -1, 1, omega, 640).map((c, i) => ({ x: freqs[i], y: magnitude(c) }));
  return {
    original: curve(times, msg),
    modulated: curve(times, result),
    messageSpectrum: spectrum(msg),
    outputSpectrum: spectrum(result),
    lower: Math.abs(o.carrier - o.freq),
    upper: o.carrier + o.freq,
  };
}

/** Inspect an actual radix-two butterfly from the same FFT invoked by the DFT lab. */
export function butterflyExperiment(record: number[], requestedStage: number, requestedPair: number) {
  const stages = Math.log2(record.length);
  if (!Number.isInteger(stages) || stages < 1)
    throw new Error('Choose a power-of-two record with at least two samples.');
  const stage = Math.max(1, Math.min(stages, Math.trunc(requestedStage)));
  const pairs = record.length / 2,
    pair = Math.max(0, Math.min(pairs - 1, Math.trunc(requestedPair)));
  const span = 2 ** stage,
    half = span / 2,
    j = pair % half,
    first = Math.floor(pair / half) * span + j,
    second = first + half;
  let inputA: Complex | undefined,
    inputB: Complex | undefined,
    outputA: Complex | undefined,
    outputB: Complex | undefined;
  fft(record, (width, values) => {
    if (width === half) {
      inputA = values[first];
      inputB = values[second];
    }
    if (width === span) {
      outputA = values[first];
      outputB = values[second];
    }
  });
  if (!inputA || !inputB || !outputA || !outputB) throw new Error('Unable to inspect this butterfly.');
  const phase = (-tau * j) / span;
  return {
    stages,
    stage,
    pairs,
    pair,
    first,
    second,
    inputA,
    inputB,
    outputA,
    outputB,
    twiddle: { re: Math.cos(phase), im: Math.sin(phase) },
  };
}
