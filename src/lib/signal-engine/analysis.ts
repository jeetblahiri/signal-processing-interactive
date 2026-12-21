import { inspectPairs, type WindowEvidence, type EnergyMethod } from './analysis-evidence.ts';
import type { Domain, SignalNode, Source } from './types.ts';
import { compile, indexGraph } from './graph.ts';
import { normalizedSinc, sinusoid, twoToneComponents } from './generators.ts';
import { harmonicStatistics } from './harmonics.ts';
import { featureCoordinates } from './features.ts';
import { integrateFeatureEnergy, sampleFunction, sumSquares } from './numerical.ts';

export type Analysis = {
  energy: number;
  power: number;
  peak: number;
  rms: number;
  period: string;
  symmetry: string;
  causality: string;
  classification: string;
};

type Period =
  | { kind: 'constant' | 'aperiodic' | 'unknown' }
  | { kind: 'periodic'; length: number; fundamental: boolean };
const constant: Period = { kind: 'constant' };
const unknown: Period = { kind: 'unknown' };
const aperiodic: Period = { kind: 'aperiodic' };

function zeroSource(source: Source, domain: Domain): boolean {
  const p = source.params as Record<string, number>;
  if (source.generator === 'sequence') return (source.params.values as number[]).every((v) => v === 0);
  if (source.generator === 'piecewise') {
    return (
      source.params.segments as { start: number; end: number; slope: number; intercept: number }[]
    ).every(
      (s) =>
        (s.slope === 0 && s.intercept === 0) ||
        (domain === 'dt' && s.end - s.start === 1 && s.slope * s.start + s.intercept === 0),
    );
  }
  if (source.generator === 'twoTone') return twoToneComponents(source.params, domain).length === 0;
  if (source.generator === 'hann' && domain === 'dt' && p.length === 2) return true;
  if (p.amplitude === 0 || (source.generator === 'pulseTrain' && p.duty === 0)) return true;
  if (['sine', 'cosine', 'chirp', 'quadChirp', 'wavePacket', 'dampedSine'].includes(source.generator)) {
    const fixedPhase = domain === 'ct' ? p.frequency === 0 : Number.isInteger(2 * p.frequency);
    return (
      fixedPhase &&
      ((source.generator !== 'chirp' && source.generator !== 'quadChirp') || p.rate === 0) &&
      sinusoid(p.phase / 360, source.generator === 'cosine' || source.generator === 'wavePacket') === 0
    );
  }
  return false;
}

/** Search for a small rational relation at floating-point precision, not using a visual similarity threshold. */
function integerMultiplier(x: number): number | undefined {
  if (!Number.isFinite(x)) return;
  for (let n = 1; n <= 4096; n++) {
    const v = x * n,
      rounded = Math.round(v);
    if (rounded !== 0 && Math.abs(v - rounded) <= 8 * Number.EPSILON * Math.abs(v)) return n;
  }
}

function sourcePeriod(e: Source, domain: Domain): Period {
  const p = e.params as Record<string, number>;
  if (
    zeroSource(e, domain) ||
    e.generator === 'constant' ||
    (e.generator === 'exponential' && p.rate === 0)
  )
    return constant;
  if (e.generator === 'uniformNoise' || e.generator === 'gaussianNoise') return unknown;
  if (e.generator === 'sawtooth' || e.generator === 'triangleWave')
    return domain === 'dt' && p.period === 1
      ? constant
      : { kind: 'periodic', length: p.period, fundamental: true };
  if (e.generator === 'twoTone') {
    const frequencies = twoToneComponents(e.params, domain)
      .filter((line) => line.frequency !== 0)
      .map((line) => line.frequency);
    if (!frequencies.length) return constant;
    if (domain === 'ct') {
      const multiple = frequencies.length === 1 ? 1 : integerMultiplier(frequencies[1] / frequencies[0]);
      return multiple === undefined
        ? unknown
        : { kind: 'periodic', length: multiple / frequencies[0], fundamental: frequencies.length === 1 };
    }
    const first = integerMultiplier(frequencies[0]);
    const second = frequencies.length === 1 ? 1 : integerMultiplier(frequencies[1]);
    if (first === undefined || second === undefined) return unknown;
    let a = first,
      b = second;
    while (b) [a, b] = [b, a % b];
    return { kind: 'periodic', length: (first / a) * second, fundamental: frequencies.length === 1 };
  }
  if (e.generator === 'pulseTrain' || e.generator === 'squareWave') {
    if (p.duty === 0 || p.duty === 1 || (domain === 'dt' && Math.ceil(p.period * p.duty) === p.period))
      return constant;
    return { kind: 'periodic', length: p.period, fundamental: true };
  }
  if (
    e.generator === 'sine' ||
    e.generator === 'cosine' ||
    ((e.generator === 'chirp' || e.generator === 'quadChirp') && p.rate === 0)
  ) {
    if (p.frequency === 0 || (domain === 'dt' && Number.isInteger(p.frequency))) return constant;
    if (domain === 'ct')
      return { kind: 'periodic', length: 1 / Math.abs(p.frequency), fundamental: true };
    const n = integerMultiplier(p.frequency % 1);
    return n === undefined ? unknown : { kind: 'periodic', length: n, fundamental: true };
  }
  if ((e.generator === 'chirp' || e.generator === 'quadChirp') && domain === 'dt') return unknown;
  return aperiodic;
}

function knownPeriod(nodes: SignalNode[], id: string): Period {
  const lookup = indexGraph(nodes);
  const cache = new Map<string, Period>();
  function period(key: string): Period {
    const found = cache.get(key);
    if (found) return found;
    const n = lookup.get(key)!;
    const e = n.expression;
    let result: Period = unknown;
    if (e.kind === 'source') result = sourcePeriod(e, n.domain);
    else if (e.kind === 'unary') {
      const input = period(e.input);
      if (e.op === 'periodize') result = { kind: 'periodic', length: e.value, fundamental: false };
      else if (e.op === 'derivative' || e.op === 'difference') {
        if (input.kind === 'constant') result = constant;
        else if (input.kind === 'periodic') result = { ...input, fundamental: false };
      } else if (e.op === 'accumulate' || e.op === 'integral') result = unknown;
      else if (e.op === 'gain' && e.value === 0) result = constant;
      else if (e.op === 'expand') {
        if (input.kind === 'periodic')
          result = { kind: 'periodic', length: input.length * e.value, fundamental: false };
        else if (input.kind === 'constant')
          result = { kind: 'periodic', length: e.value, fundamental: false };
        else result = input;
      } else if (e.op === 'scale' && n.domain === 'dt') {
        if (input.kind === 'constant') result = input;
        else if (input.kind === 'periodic') {
          let a = input.length,
            b = Math.abs(e.value);
          while (b) [a, b] = [b, a % b];
          result = { kind: 'periodic', length: input.length / a, fundamental: false };
        }
      } else if (e.op === 'even' || e.op === 'odd') {
        if (input.kind === 'periodic') result = { ...input, fundamental: false };
        else if (input.kind === 'constant') result = constant;
      } else if (e.op === 'scale' && input.kind === 'periodic')
        result = { ...input, length: input.length / Math.abs(e.value) };
      else result = input;
    } else {
      const l = period(e.left),
        r = period(e.right);
      if (e.op === 'convolve') result = unknown;
      else if (e.op === 'subtract' && e.left === e.right) result = constant;
      else if (l.kind === 'constant' && r.kind === 'constant') result = constant;
      else if (l.kind === 'periodic' && r.kind === 'periodic') {
        const multiplier = integerMultiplier(l.length / r.length);
        if (multiplier !== undefined)
          result = { kind: 'periodic', length: l.length * multiplier, fundamental: false };
      } else if (l.kind === 'periodic' && r.kind === 'constant') result = { ...l, fundamental: false };
      else if (r.kind === 'periodic' && l.kind === 'constant') result = { ...r, fundamental: false };
    }
    cache.set(key, result);
    return result;
  }
  return period(id);
}

function describePeriod(p: Period, domain: Domain): string {
  switch (p.kind) {
    case 'unknown':
      return 'Undetermined';
    case 'aperiodic':
      return 'Aperiodic';
    case 'constant':
      return domain === 'dt' ? 'Periodic · N = 1' : 'Constant · any T > 0';
    case 'periodic': {
      const value = Number(p.length.toPrecision(8));
      return (
        (p.fundamental ? 'Periodic · ' : 'A period · ') +
        (domain === 'dt' ? 'N = ' + value : 'T = ' + value + ' s')
      );
    }
  }
}

function classification(node: SignalNode, period: Period): string {
  const e = node.expression;
  if (e.kind !== 'source') return 'Real · deterministic';
  if (zeroSource(e, node.domain)) return 'Zero signal';
  if (e.generator === 'dampedSine')
    return (e.params.decay as number) > 0 ? 'Real · energy signal' : 'Real · power signal';
  if (e.generator === 'uniformNoise' || e.generator === 'gaussianNoise')
    return 'Seeded noise realization · finite-window estimates';
  if (
    [
      'impulse',
      'sinc',
      'sequence',
      'piecewise',
      'triangle',
      'rectangle',
      'gaussian',
      'wavePacket',
      'hann',
      'hamming',
    ].includes(e.generator)
  )
    return 'Real · energy signal';
  if (
    period.kind === 'constant' ||
    e.generator === 'step' ||
    e.generator === 'signum' ||
    ['pulseTrain', 'squareWave', 'sawtooth', 'triangleWave', 'twoTone'].includes(e.generator) ||
    e.generator === 'sine' ||
    e.generator === 'cosine' ||
    ((e.generator === 'chirp' || e.generator === 'quadChirp') && node.domain === 'ct')
  )
    return 'Real · power signal';
  if (e.generator === 'ramp' || e.generator === 'parabolic' || e.generator === 'exponential')
    return 'Neither energy nor power';
  return 'Real · deterministic';
}

function sourceCausality(e: Source, domain: Domain): string | undefined {
  if (zeroSource(e, domain)) return 'Causal';
  const p = e.params as Record<string, number>;
  let start: number;
  switch (e.generator) {
    case 'step':
    case 'ramp':
    case 'parabolic':
      start = p.center + (domain === 'dt' && e.generator !== 'step' ? 1 : 0);
      break;
    case 'dampedSine':
      start = p.center + (domain === 'dt' && sinusoid(p.phase / 360) === 0 ? 1 : 0);
      break;
    case 'hann':
    case 'hamming':
      start =
        domain === 'ct'
          ? p.center - p.width / 2
          : p.start + (e.generator === 'hann' && p.length > 1 ? 1 : 0);
      break;
    case 'sinc':
      return domain === 'dt' && Number.isSafeInteger(1 / p.width) && p.center >= 0
        ? 'Causal'
        : 'Noncausal';
    case 'uniformNoise':
    case 'gaussianNoise':
      return;
    case 'impulse':
      start = domain === 'dt' ? p.center : p.center - p.width / 2;
      break;
    case 'rectangle':
      start = domain === 'dt' ? Math.ceil(p.center - p.width / 2) : p.center - p.width / 2;
      break;
    case 'triangle':
      start = domain === 'dt' ? Math.floor(p.center - p.width / 2) + 1 : p.center - p.width / 2;
      break;
    case 'sequence':
      start = p.start + (e.params.values as number[]).findIndex((v) => v !== 0);
      break;
    case 'piecewise': {
      const pieces = e.params.segments as {
        start: number;
        end: number;
        slope: number;
        intercept: number;
      }[];
      const hasNegative = pieces.some((s) => {
        if (s.start >= 0 || (s.slope === 0 && s.intercept === 0)) return false;
        if (domain === 'ct') return true;
        return s.slope * s.start + s.intercept !== 0 || s.start + 1 < Math.min(s.end, 0);
      });
      return hasNegative ? 'Noncausal' : 'Causal';
    }
    case 'chirp':
    case 'quadChirp':
      if (domain === 'dt' && p.rate !== 0) return;
      return 'Noncausal';
    default:
      return 'Noncausal';
  }
  return start >= 0 ? 'Causal' : 'Noncausal';
}

/** Integral of exp(−2dr) sin²(2πfr+φ) over the observed part of the causal support. */
function dampedEnergy(source: Source, min: number, max: number): number | undefined {
  const p = source.params as Record<string, number>;
  const lo = Math.max(min - p.center, 0),
    hi = Math.max(max - p.center, 0),
    duration = hi - lo;
  if (duration === 0 || p.amplitude === 0) return 0;
  const lambda = 2 * p.decay,
    phase = p.frequency * lo + p.phase / 360;
  const dc = lambda === 0 ? duration : -Math.expm1(-lambda * duration) / lambda;
  const scale = p.amplitude ** 2 * Math.exp(-lambda * lo);
  if (p.frequency === 0) return scale * dc * sinusoid(phase) ** 2;
  let oscillating;
  if (lambda === 0) {
    oscillating =
      duration *
      normalizedSinc(2 * p.frequency * duration) *
      sinusoid(2 * phase + p.frequency * duration, true);
  } else {
    const k = 4 * Math.PI * p.frequency;
    const turns = 2 * p.frequency * duration;
    const attenuation = Math.exp(-lambda * duration);
    const numeratorReal = Math.expm1(-lambda * duration) - 2 * attenuation * sinusoid(turns / 2) ** 2;
    const numeratorImaginary = attenuation * sinusoid(turns);
    const denominator = lambda * lambda + k * k;
    if (!Number.isFinite(denominator) || denominator === 0) return;
    const re = (-lambda * numeratorReal + k * numeratorImaginary) / denominator;
    const im = (-k * numeratorReal - lambda * numeratorImaginary) / denominator;
    oscillating = re * sinusoid(2 * phase, true) - im * sinusoid(2 * phase);
  }
  const residual = dc - oscillating;
  if (!Number.isFinite(residual) || residual <= 64 * Number.EPSILON * dc) return;
  return (scale * residual) / 2;
}

/** Integrate the product-to-sum terms for CT two-tone signals independently of the sample grid. */
function twoToneEnergy(source: Source, min: number, max: number): number | undefined {
  const waves = twoToneComponents(source.params, 'ct').map((line) => ({
    frequency: line.frequency,
    amplitude: Math.hypot(line.sine, line.cosine),
    phase: Math.atan2(line.sine, line.cosine) / (2 * Math.PI),
  }));
  const duration = max - min;
  if (!waves.length) return 0;
  if (waves.every((w) => w.frequency * duration < 0.125)) return;
  const midpoint = min + duration / 2;
  let power = 0;
  // Each component is A cos(2π f t − φ).
  const meanCos = (frequency: number, phase: number) =>
    sinusoid(frequency * midpoint - phase, true) * normalizedSinc(frequency * duration);
  for (let i = 0; i < waves.length; i++) {
    const a = waves[i];
    for (let j = i; j < waves.length; j++) {
      const b = waves[j];
      const mixed =
        meanCos(a.frequency - b.frequency, a.phase - b.phase) +
        meanCos(a.frequency + b.frequency, a.phase + b.phase);
      power += a.amplitude * b.amplitude * mixed * (i === j ? 0.5 : 1);
    }
  }
  const scale = waves.reduce((total, w) => total + w.amplitude, 0) ** 2;
  // Integrating the small residual directly is better conditioned for nearly cancelled tones.
  if (!Number.isFinite(power) || power <= 64 * Number.EPSILON * scale) return;
  return power * duration;
}

export type AnalysisReport = { analysis: Analysis; evidence: WindowEvidence };

export function analyzeWithEvidence(
  nodes: SignalNode[],
  id: string,
  xMin: number,
  xMax: number,
): AnalysisReport {
  const node = nodes.find((n) => n.id === id);
  if (!node) throw new Error('Select an existing signal to analyze.');
  const fn = compile(nodes, id),
    ct = node.domain === 'ct',
    e = node.expression;
  const points = sampleFunction(fn, node.domain, xMin, xMax, 4097);
  const baseCount = points.length,
    denominator = ct ? xMax - xMin : baseCount;
  const features = ct ? featureCoordinates(nodes, id, xMin, xMax) : [];
  const harmonic = ct ? harmonicStatistics(nodes, id, xMin, xMax) : undefined;
  let energy = harmonic?.energy,
    method: EnergyMethod = 'tone',
    energyEvaluations = 0;
  if (energy === undefined && ct && e.kind === 'source') {
    if (e.generator === 'twoTone') {
      method = 'twoTone';
      energy = twoToneEnergy(e, xMin, xMax);
    }
    if (e.generator === 'dampedSine') {
      method = 'dampedSine';
      energy = dampedEnergy(e, xMin, xMax);
    }
  }
  if (energy === undefined) {
    if (ct && features.length) {
      method = 'gauss';
      energy = integrateFeatureEnergy(
        (t) => {
          energyEvaluations++;
          return fn(t);
        },
        xMin,
        xMax,
        features,
      );
    } else {
      method = ct ? 'trapezoid' : 'sum';
      energyEvaluations = baseCount;
      energy = sumSquares(points, ct) * (ct ? denominator / (baseCount - 1) : 1);
    }
  }
  // Reflection can bring a narrow feature into the comparison that the displayed interval does not contain.
  if (ct) {
    const comparisonFeatures = new Set(features);
    if (xMin !== -xMax)
      for (const x of featureCoordinates(nodes, id, -xMax, -xMin)) comparisonFeatures.add(-x);
    for (const x of comparisonFeatures) points.push({ x, y: fn(x) });
  }
  const pairs = inspectPairs(points, fn);
  const construction = e.kind === 'unary' && (e.op === 'even' || e.op === 'odd') ? e.op : null;
  const finite = pairs.tested > 0 && pairs.finite === pairs.tested;
  const evenFails = pairs.evenResidual > pairs.tolerance,
    oddFails = pairs.oddResidual > pairs.tolerance;
  let symmetry: string;
  if (construction) symmetry = construction === 'even' ? 'Even by construction' : 'Odd by construction';
  else if (evenFails && oddFails) symmetry = 'Neither even nor odd';
  else if (!finite) symmetry = 'Undetermined';
  else if (pairs.maxMagnitude === 0) symmetry = 'Zero on sampled pairs';
  else if (!evenFails) symmetry = 'Even on sampled pairs';
  else symmetry = 'Odd on sampled pairs';
  const sourceRule = e.kind === 'source' ? sourceCausality(e, node.domain) : undefined;
  const negative = pairs.negativeWitness;
  const causality =
    sourceRule ??
    (negative && Math.abs(negative.y) > pairs.tolerance
      ? 'Noncausal · sampled witness'
      : 'Unverified outside samples');
  const period = knownPeriod(nodes, id),
    power = energy / denominator;
  return {
    analysis: {
      energy,
      power,
      peak: harmonic?.peak ?? pairs.peak,
      rms: Math.sqrt(power),
      period: describePeriod(period, node.domain),
      symmetry,
      causality,
      classification: classification(node, period),
    },
    evidence: {
      domain: node.domain,
      min: xMin,
      max: xMax,
      denominator,
      method,
      energyEvaluations,
      baseCount,
      energyFeatures: features.length,
      sourceSupportRule: sourceRule ?? null,
      parityConstruction: construction,
      pairs,
    },
  };
}

export function analyze(nodes: SignalNode[], id: string, xMin: number, xMax: number): Analysis {
  return analyzeWithEvidence(nodes, id, xMin, xMax).analysis;
}
