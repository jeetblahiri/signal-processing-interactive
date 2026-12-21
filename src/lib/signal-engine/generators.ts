import { seededSample } from './noise.ts';
import type { Domain, Generator, Params, ParamSpec, Segment } from './types.ts';

export const generators: readonly Generator[] = [
  'sine',
  'cosine',
  'exponential',
  'impulse',
  'step',
  'ramp',
  'rectangle',
  'triangle',
  'gaussian',
  'chirp',
  'quadChirp',
  'piecewise',
  'sequence',
  'constant',
  'parabolic',
  'signum',
  'sinc',
  'pulseTrain',
  'uniformNoise',
  'gaussianNoise',
  'squareWave',
  'sawtooth',
  'triangleWave',
  'dampedSine',
  'twoTone',
  'wavePacket',
  'hann',
  'hamming',
];

export function defaultParams(generator: Generator, domain: Domain): Params {
  const discrete = domain === 'dt';
  const frequency = discrete ? 0.125 : 1;
  switch (generator) {
    case 'sine':
    case 'cosine':
      return { amplitude: 1, frequency, phase: 0 };
    case 'constant':
      return { amplitude: 1 };
    case 'parabolic':
    case 'signum':
      return { amplitude: 1, center: 0 };
    case 'sinc':
      return { amplitude: 1, center: 0, width: discrete ? 3 : 0.35 };
    case 'sawtooth':
    case 'triangleWave':
      return { amplitude: 1, center: 0, period: discrete ? 8 : 1 };
    case 'dampedSine':
      return {
        amplitude: 1,
        frequency: discrete ? 0.16 : 2,
        phase: 0,
        decay: discrete ? 0.12 : 1.3,
        center: 0,
      };
    case 'twoTone':
      return {
        amplitude: 0.65,
        frequency: discrete ? 0.125 : 2.25,
        phase: 0,
        amplitude2: 0.65,
        frequency2: discrete ? 0.1875 : 2.75,
        phase2: 0,
      };
    case 'wavePacket':
      return {
        amplitude: 1,
        frequency: discrete ? 0.2 : 3,
        phase: 0,
        sigma: discrete ? 3 : 0.42,
        center: 0,
      };
    case 'hann':
    case 'hamming':
      return discrete ? { amplitude: 1, start: -4, length: 9 } : { amplitude: 1, center: 0, width: 1.5 };
    case 'squareWave':
    case 'pulseTrain':
      return { amplitude: 1, center: 0, period: discrete ? 8 : 1, duty: 0.5 };
    case 'uniformNoise':
    case 'gaussianNoise':
      return discrete ? { amplitude: 1, seed: 21 } : { amplitude: 1, seed: 21, hold: 0.08 };
    case 'exponential':
      return { amplitude: 1, rate: discrete ? -0.15 : -1 };
    case 'impulse':
      return discrete ? { amplitude: 1, center: 0 } : { amplitude: 1, center: 0, width: 0.1 };
    case 'step':
    case 'ramp':
      return { amplitude: 1, center: 0 };
    case 'rectangle':
    case 'triangle':
      return { amplitude: 1, center: 0, width: discrete ? 4 : 1 };
    case 'gaussian':
      return { amplitude: 1, center: 0, sigma: discrete ? 2 : 0.4 };
    case 'chirp':
      return { amplitude: 1, frequency, rate: discrete ? 0.02 : 0.5, phase: 0 };
    case 'quadChirp':
      return { amplitude: 1, frequency, rate: discrete ? 0.0005 : 0.5, phase: 0 };
    case 'piecewise':
      return {
        segments: [
          { start: discrete ? -4 : -1, end: 0, slope: discrete ? 0.25 : 1, intercept: 1 },
          { start: 0, end: discrete ? 4 : 1, slope: 0, intercept: 0.5 },
        ],
      };
    case 'sequence':
      return { start: -2, values: [0.25, 0.5, 1, 0.5, 0.25] };
  }
}

function spec(key: string, label: string, min: number, max: number, step: number, unit = ''): ParamSpec {
  return { key, label, min, max, step, unit };
}

export function paramSpecs(generator: Generator, domain: Domain): ParamSpec[] {
  const dt = domain === 'dt';
  const time = dt ? 'samples' : 's';
  const amplitude = spec(
    'amplitude',
    generator === 'impulse' && !dt ? 'Impulse area' : 'Amplitude',
    -3,
    3,
    0.01,
  );
  const center = spec(
    'center',
    ['ramp', 'step', 'parabolic', 'dampedSine'].includes(generator)
      ? 'Onset'
      : ['pulseTrain', 'squareWave', 'sawtooth', 'triangleWave'].includes(generator)
        ? 'Cycle origin'
        : 'Center',
    dt ? -16 : -4,
    dt ? 16 : 4,
    dt ? 1 : 0.01,
    time,
  );
  const frequency = spec(
    'frequency',
    generator === 'chirp' || generator === 'quadChirp' ? 'Initial frequency' : 'Frequency',
    0,
    dt ? 0.5 : 8,
    dt ? 0.005 : 0.01,
    dt ? 'cycles/sample' : 'Hz',
  );
  const phase = spec('phase', 'Phase', -180, 180, 1, '°');
  const width = spec('width', 'Width', dt ? 1 : 0.01, dt ? 32 : 4, dt ? 1 : 0.01, time);
  const period = spec('period', 'Period', dt ? 1 : 0.05, dt ? 32 : 5, dt ? 1 : 0.05, time);
  const sigma = spec('sigma', 'Standard deviation', dt ? 0.1 : 0.01, dt ? 12 : 4, dt ? 0.1 : 0.01, time);
  switch (generator) {
    case 'dampedSine':
      return [
        amplitude,
        frequency,
        phase,
        spec('decay', 'Decay rate', 0, dt ? 1 : 6, 0.01, dt ? '/sample' : '/s'),
        center,
      ];
    case 'twoTone':
      return [
        { ...amplitude, label: 'Tone 1 amplitude' },
        { ...frequency, label: 'Tone 1 frequency' },
        { ...phase, label: 'Tone 1 phase' },
        { ...amplitude, key: 'amplitude2', label: 'Tone 2 amplitude' },
        { ...frequency, key: 'frequency2', label: 'Tone 2 frequency' },
        { ...phase, key: 'phase2', label: 'Tone 2 phase' },
      ];
    case 'wavePacket':
      return [amplitude, frequency, phase, sigma, center];
    case 'hann':
    case 'hamming':
      return dt
        ? [
            amplitude,
            spec('start', 'Start index', -32, 32, 1, 'samples'),
            spec('length', 'Window length', 1, 64, 1, 'samples'),
          ]
        : [amplitude, width, center];
    case 'sawtooth':
    case 'triangleWave':
      return [amplitude, period, center];
    case 'sine':
    case 'cosine':
      return [amplitude, frequency, phase];
    case 'constant':
      return [amplitude];
    case 'parabolic':
    case 'signum':
      return [amplitude, center];
    case 'sinc':
      return [amplitude, { ...width, label: 'Zero spacing' }, center];
    case 'squareWave':
    case 'pulseTrain':
      return [amplitude, period, spec('duty', 'Duty fraction', 0, 1, 0.01), center];
    case 'uniformNoise':
    case 'gaussianNoise': {
      const noiseParams = [
        {
          ...amplitude,
          min: 0,
          label: generator === 'gaussianNoise' ? 'Standard deviation' : 'Peak bound',
        },
        spec('seed', 'Seed', 0, 65535, 1),
      ];
      if (!dt) noiseParams.push(spec('hold', 'Hold interval', 0.005, 1, 0.005, 's'));
      return noiseParams;
    }
    case 'exponential':
      return [amplitude, spec('rate', 'Exponential rate', -3, 3, 0.01, dt ? '/sample' : '/s')];
    case 'impulse':
      return dt ? [amplitude, center] : [amplitude, center, width];
    case 'step':
    case 'ramp':
      return [amplitude, center];
    case 'rectangle':
    case 'triangle':
      return [amplitude, width, center];
    case 'gaussian':
      return [amplitude, sigma, center];
    case 'chirp':
      return [
        amplitude,
        frequency,
        spec('rate', 'Sweep rate', dt ? -0.5 : -8, dt ? 0.5 : 8, 0.01, dt ? 'cyc/sample²' : 'Hz/s'),
        phase,
      ];
    case 'quadChirp':
      return [
        amplitude,
        frequency,
        spec(
          'rate',
          'Sweep curvature',
          dt ? -0.01 : -8,
          dt ? 0.01 : 8,
          dt ? 0.0001 : 0.01,
          dt ? 'cyc/sample³' : 'Hz/s²',
        ),
        phase,
      ];
    case 'piecewise':
      return [];
    case 'sequence':
      return [spec('start', 'Start index', -32, 32, 1, 'samples')];
  }
}

export function validateParams(generator: Generator, domain: Domain, params: Params): void {
  if (
    !generators.includes(generator) ||
    !params ||
    typeof params !== 'object' ||
    Array.isArray(params)
  ) {
    throw new Error('Unknown generator or missing signal parameters.');
  }
  if (generator === 'sequence' && domain !== 'dt')
    throw new Error('Manual sequences require a discrete-time domain.');
  const defaults = defaultParams(generator, domain);
  for (const key of Object.keys(params)) {
    if (!Object.hasOwn(defaults, key)) throw new Error('Unknown signal parameter: ' + key);
  }
  for (const key of Object.keys(defaults)) {
    if (key === 'segments' || key === 'values') continue;
    const v = params[key];
    if (typeof v !== 'number' || !Number.isFinite(v))
      throw new Error('Enter a finite number for ' + key + '.');
    if (['width', 'sigma', 'hold', 'period'].includes(key) && v <= 0)
      throw new Error('Width, period, hold interval, and standard deviation must be positive.');
    if (key === 'period' && domain === 'dt' && !Number.isSafeInteger(v))
      throw new Error('Discrete periodic waves require a positive integer period.');
    if (key === 'decay' && v < 0) throw new Error('Damping requires a nonnegative decay rate.');
    if (key === 'length' && (!Number.isSafeInteger(v) || v < 1 || v > 16384))
      throw new Error('Choose a window length between 1 and 16,384 integer samples.');
    if (key === 'duty' && (v < 0 || v > 1)) throw new Error('Duty fraction must lie between 0 and 1.');
    if (key === 'seed' && (!Number.isInteger(v) || v < 0 || v > 0xffffffff))
      throw new Error('Enter an unsigned 32-bit integer seed.');
    if (key === 'amplitude' && (generator === 'uniformNoise' || generator === 'gaussianNoise') && v < 0)
      throw new Error('The noise scale must be nonnegative.');
    if (domain === 'dt' && (key === 'start' || key === 'center') && !Number.isSafeInteger(v))
      throw new Error('The discrete-time index must be an integer.');
  }
  if (
    (generator === 'hann' || generator === 'hamming') &&
    domain === 'dt' &&
    !Number.isSafeInteger((params.start as number) + ((params.length as number) - 1))
  )
    throw new Error('The last window index must be a safe integer.');
  if (generator === 'sequence') {
    const values = params.values;
    if (
      !Array.isArray(values) ||
      values.length < 1 ||
      values.length > 16384 ||
      !values.every(Number.isFinite)
    ) {
      throw new Error('Enter between 1 and 16,384 finite sequence values.');
    }
  }
  if (generator === 'piecewise') {
    const segments = params.segments;
    if (!Array.isArray(segments) || segments.length < 1 || segments.length > 128)
      throw new Error('Enter between 1 and 128 segments.');
    let previousEnd = -Infinity;
    for (const s of segments) {
      if (
        !s ||
        typeof s !== 'object' ||
        ![s.start, s.end, s.slope, s.intercept].every(Number.isFinite) ||
        s.start < previousEnd ||
        s.end <= s.start
      )
        throw new Error('Segments require finite values and increasing, non-overlapping intervals.');
      if (domain === 'dt' && (!Number.isSafeInteger(s.start) || !Number.isSafeInteger(s.end)))
        throw new Error('Discrete segment boundaries must be integers.');
      previousEnd = s.end;
    }
  }
}

export type Evaluator = (coordinate: number) => number;

/** Trigonometric reduction keeps integer-cycle offsets and common quadrantal phases exact. */
export function sinusoid(cycles: number, cosine = false): number {
  const turn = (cycles + (cosine ? 0.25 : 0)) % 1;
  if (turn === 0 || Math.abs(turn) === 0.5) return 0;
  if (turn === 0.25 || turn === -0.75) return 1;
  if (turn === -0.25 || turn === 0.75) return -1;
  return Math.sin(2 * Math.PI * turn);
}

/** sinc(u) = sin(πu)/(πu), with the limit at zero evaluated directly. */
export function normalizedSinc(u: number): number {
  return Math.abs(u) < 1e-8 ? 1 : sinusoid(u / 2) / (Math.PI * u);
}

export type ToneComponent = { frequency: number; sine: number; cosine: number };

/** Resolve sine components to a nonnegative frequency basis, including aliases and DC/Nyquist in DT. */
export function twoToneComponents(params: Params, domain: Domain): ToneComponent[] {
  const p = params as Record<string, number>;
  const lines: ToneComponent[] = [];
  const aliased =
    domain === 'dt' &&
    (Number.isInteger(p.frequency - p.frequency2) || Number.isInteger(p.frequency + p.frequency2));
  const settings = [
    [p.amplitude, p.frequency, p.phase],
    [p.amplitude2, p.frequency2, p.phase2],
  ];
  for (const [amplitude, f, phase] of settings) {
    let base = domain === 'dt' ? f % 1 : f;
    if (domain === 'dt' && Math.abs(base) > 0.5) base -= Math.sign(base);
    const frequency = aliased && lines.length ? lines[0].frequency : Math.abs(base);
    const degrees = (base < 0 ? 180 - phase : phase) % 360;
    const positive = degrees < 0 ? degrees + 360 : degrees;
    const sign = positive >= 180 ? -1 : 1;
    const turns = (positive % 180) / 360;
    let line = lines.find((item) => item.frequency === frequency);
    if (!line) {
      line = { frequency, sine: 0, cosine: 0 };
      lines.push(line);
    }
    if (frequency !== 0 && !(domain === 'dt' && frequency === 0.5))
      line.sine += sign * amplitude * sinusoid(turns, true);
    line.cosine += sign * amplitude * sinusoid(turns);
  }
  return lines.filter((line) => line.sine !== 0 || line.cosine !== 0);
}

export function symmetricWindow(generator: 'hann' | 'hamming', index: number, length: number): number {
  if (index < 0 || index >= length) return 0;
  if (length === 1) return 1;
  const alpha = generator === 'hann' ? 0.5 : 0.54;
  return alpha - (1 - alpha) * sinusoid(index / (length - 1), true);
}

function cycleOffset(x: number, origin: number, period: number): number {
  const remainder = (x - origin) % period;
  return remainder < 0 ? remainder + period : remainder;
}

export function makeGenerator(generator: Generator, domain: Domain, params: Params): Evaluator {
  const p = params as Record<string, number>;
  const a = p.amplitude;
  const c = p.center;
  const w = p.width;
  switch (generator) {
    case 'sine':
    case 'cosine':
      return (x) => a * sinusoid(p.frequency * x + p.phase / 360, generator === 'cosine');
    case 'constant':
      return () => a;
    case 'parabolic':
      return (x) => 0.5 * a * Math.max(0, x - c) ** 2;
    case 'signum':
      return (x) => a * Math.sign(x - c);
    case 'sinc':
      return (x) => a * normalizedSinc((x - c) / w);
    case 'pulseTrain':
    case 'squareWave':
      return (x) => {
        if (p.duty === 1) return a;
        const high = p.duty > 0 && cycleOffset(x, c, p.period) < p.duty * p.period;
        return high ? a : generator === 'squareWave' ? -a : 0;
      };
    case 'sawtooth':
      return (x) => a * (2 * (cycleOffset(x, c, p.period) / p.period) - 1);
    case 'triangleWave':
      return (x) => a * (1 - 4 * Math.abs(cycleOffset(x, c, p.period) / p.period - 0.5));
    case 'dampedSine': {
      const carrier = makeGenerator('sine', domain, {
        amplitude: a,
        frequency: p.frequency,
        phase: p.phase,
      });
      return (x) => (x < c ? 0 : Math.exp(-p.decay * (x - c)) * carrier(x - c));
    }
    case 'wavePacket': {
      const envelope = makeGenerator('gaussian', domain, { amplitude: a, center: c, sigma: p.sigma });
      const carrier = makeGenerator('cosine', domain, {
        amplitude: 1,
        frequency: p.frequency,
        phase: p.phase,
      });
      return (x) => envelope(x) * carrier(x - c);
    }
    case 'twoTone': {
      const lines = twoToneComponents(params, domain);
      return (x) => {
        let sum = 0;
        for (const line of lines)
          sum +=
            line.sine * sinusoid(line.frequency * x) + line.cosine * sinusoid(line.frequency * x, true);
        return sum;
      };
    }
    case 'hann':
    case 'hamming': {
      if (domain === 'dt') return (x) => a * symmetricWindow(generator, x - p.start, p.length);
      const alpha = generator === 'hann' ? 0.5 : 0.54;
      return (x) =>
        Math.abs(x - c) <= w / 2 ? a * (alpha + (1 - alpha) * sinusoid((x - c) / w, true)) : 0;
    }
    case 'uniformNoise':
    case 'gaussianNoise':
      return (x) =>
        a *
        seededSample(
          p.seed,
          domain === 'dt' ? x : Math.floor(x / p.hold),
          generator === 'gaussianNoise',
        );
    case 'exponential':
      return (x) => (a === 0 ? 0 : a * Math.exp(p.rate * x));
    case 'impulse':
      if (domain === 'dt') return (x) => (x === c ? a : 0);
      return (x) => (a / w) * rectangularEdge(x, c, w, domain);
    case 'step':
      return (x) => (x >= c ? a : 0);
    case 'ramp':
      return (x) => a * Math.max(0, x - c);
    case 'rectangle':
      return (x) => a * rectangularEdge(x, c, w, domain);
    case 'triangle':
      return (x) => a * Math.max(0, 1 - (2 * Math.abs(x - c)) / w);
    case 'gaussian':
      return (x) => a * Math.exp(-0.5 * ((x - c) / p.sigma) ** 2);
    case 'chirp':
      return (x) => a * sinusoid(x * (p.frequency + 0.5 * p.rate * x) + p.phase / 360);
    case 'quadChirp':
      // Phase is the integral of the instantaneous frequency f₀ + k·t².
      return (x) => a * sinusoid(x * (p.frequency + (p.rate * x * x) / 3) + p.phase / 360);
    case 'piecewise': {
      const segments = params.segments as Segment[];
      return (x) => {
        let lo = 0;
        let hi = segments.length;
        while (lo < hi) {
          const mid = (lo + hi) >>> 1;
          if (segments[mid].end <= x) lo = mid + 1;
          else hi = mid;
        }
        const s = segments[lo];
        return s && x >= s.start ? s.slope * x + s.intercept : 0;
      };
    }
    case 'sequence': {
      const values = params.values as number[];
      return (x) => values[x - p.start] ?? 0;
    }
  }
}

function rectangularEdge(x: number, center: number, width: number, domain: Domain): number {
  const distance = Math.abs(x - center);
  if (distance < width / 2) return 1;
  if (distance === width / 2) return domain === 'dt' ? 1 : 0.5;
  return 0;
}
