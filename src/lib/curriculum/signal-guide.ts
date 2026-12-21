import { makeGenerator, sinusoid, twoToneComponents } from '../signal-engine/generators.ts';
import type { Domain, Generator, Segment, SignalNode, Source } from '../signal-engine/types.ts';

export const families = ['Oscillators', 'Pulses & windows', 'Elementary', 'Sequences & noise'] as const;
type Family = (typeof families)[number];
type Entry = { family: Family; aliases: string; description: string };
export const signalGuide: Record<Generator, Entry> = {
  sine: {
    family: 'Oscillators',
    aliases: 'sin sinusoid harmonic tone',
    description:
      'Amplitude sets the peak magnitude. Frequency sets the number of cycles per unit of the horizontal axis, and phase sets the starting angle.',
  },
  cosine: {
    family: 'Oscillators',
    aliases: 'cos sinusoid harmonic tone',
    description:
      'At zero phase a cosine starts at its amplitude. Changing phase rotates its starting position on the same cycle.',
  },
  squareWave: {
    family: 'Oscillators',
    aliases: 'square rectangular bipolar duty switching',
    description:
      'Each period switches between +A and −A. Duty sets the fraction spent at +A and therefore changes the mean as well as the harmonic content.',
  },
  sawtooth: {
    family: 'Oscillators',
    aliases: 'rising ramp teeth periodic',
    description:
      'Each cycle rises linearly from −A toward +A, then resets at the cycle origin. The reset contributes high-frequency harmonics.',
  },
  triangleWave: {
    family: 'Oscillators',
    aliases: 'triangular periodic oscillator triangle',
    description:
      'A linear rise and fall share one period. Its corners introduce harmonics, while the waveform remains continuous across the cycle boundary.',
  },
  dampedSine: {
    family: 'Oscillators',
    aliases: 'ringdown resonator decaying exponential oscillation transient',
    description:
      'A sinusoid begins at the onset and follows an exponential envelope. A larger positive decay rate shortens the time that oscillations remain visible.',
  },
  twoTone: {
    family: 'Oscillators',
    aliases: 'beats beating dual tone interference',
    description:
      'Two independently adjustable sinusoids add. Close frequencies alternately reinforce and cancel, producing beats.',
  },
  wavePacket: {
    family: 'Oscillators',
    aliases: 'gabor modulated gaussian packet carrier transient',
    description:
      'A Gaussian envelope localizes a cosine around its center. Sigma changes the envelope duration and frequency changes the oscillations inside it.',
  },
  chirp: {
    family: 'Oscillators',
    aliases: 'sweep frequency modulation linear',
    description:
      'Frequency changes linearly with time. Inspect the spectrogram to see where the sweep places its energy during the observation.',
  },
  quadChirp: {
    family: 'Oscillators',
    aliases: 'sweep frequency modulation quadratic fm nonlinear accelerating',
    description:
      'Frequency grows with the square of time, f₀ + k·t², so the sweep starts slowly and speeds up. Its spectrogram ridge is a parabola instead of a straight line.',
  },
  pulseTrain: {
    family: 'Oscillators',
    aliases: 'rectangular periodic unipolar duty',
    description:
      'A pulse repeats between zero and its amplitude. Duty controls the occupied fraction of each period.',
  },
  gaussian: {
    family: 'Pulses & windows',
    aliases: 'bell normal envelope',
    description:
      'Sigma sets the width. At one standard deviation from the center the signal is about 60.65% of its center amplitude.',
  },
  rectangle: {
    family: 'Pulses & windows',
    aliases: 'boxcar top hat rect rectangular pulse',
    description:
      'The pulse has constant height over its support. Changing width changes both its duration and the spacing of its spectral zeros.',
  },
  triangle: {
    family: 'Pulses & windows',
    aliases: 'tent triangular pulse',
    description:
      'The triangular pulse decreases linearly to zero on either side of its center. Width measures the full base.',
  },
  hann: {
    family: 'Pulses & windows',
    aliases: 'hanning tapered cosine spectral leakage',
    description:
      'This symmetric raised-cosine window tapers to zero at both ends for lengths above one. Multiplying a finite record by the window changes its sidelobes and main lobe.',
  },
  hamming: {
    family: 'Pulses & windows',
    aliases: 'weighted cosine taper spectral leakage',
    description:
      'This symmetric cosine taper has endpoint values of 0.08A for lengths above one. Use it in a product node to taper another signal.',
  },
  sinc: {
    family: 'Pulses & windows',
    aliases: 'cardinal sine interpolation normalized',
    description:
      'The normalized sinc has a removable singularity at its center. Zero spacing controls the separation between successive outer zeros.',
  },
  impulse: {
    family: 'Elementary',
    aliases: 'delta dirac kronecker unit sample',
    description:
      'The discrete impulse occupies one index. The continuous display uses a finite-width rectangle whose area equals the specified impulse weight.',
  },
  step: {
    family: 'Elementary',
    aliases: 'heaviside unit onset',
    description:
      'The signal switches from zero to its amplitude at the onset. Moving the onset moves the switching event.',
  },
  ramp: {
    family: 'Elementary',
    aliases: 'linear unit slope',
    description:
      'The ramp is zero before its onset and linear afterward. Its amplitude coefficient sets the slope.',
  },
  parabolic: {
    family: 'Elementary',
    aliases: 'quadratic ramp parabola',
    description:
      'After the onset the signal grows quadratically. Inspect two equally spaced intervals to see the slope change.',
  },
  constant: {
    family: 'Elementary',
    aliases: 'dc bias offset',
    description:
      'Every coordinate has the same value. Its square gives the mean power over every nonempty observation interval.',
  },
  signum: {
    family: 'Elementary',
    aliases: 'sign switching odd',
    description: 'The signed step changes polarity at its center and equals zero exactly at the center.',
  },
  exponential: {
    family: 'Elementary',
    aliases: 'growth decay exp',
    description:
      'The rate sets exponential growth or decay. This bilateral source extends to negative and positive coordinates. Multiply by a step for a one-sided exponential.',
  },
  piecewise: {
    family: 'Sequences & noise',
    aliases: 'custom segments affine linear interval',
    description:
      'Each segment defines slope and intercept on a half-open interval. Values outside the supplied segments are zero.',
  },
  sequence: {
    family: 'Sequences & noise',
    aliases: 'manual discrete list samples finite',
    description:
      'The first entry is placed at the start index. Consecutive entries occupy consecutive integers with zero extension beyond the record.',
  },
  uniformNoise: {
    family: 'Sequences & noise',
    aliases: 'random seeded uniform sample hold',
    description:
      'The seed selects a reproducible draw from a uniform distribution. Continuous time holds each draw for the specified interval.',
  },
  gaussianNoise: {
    family: 'Sequences & noise',
    aliases: 'random seeded normal noise sample hold',
    description:
      'The seed selects a reproducible Gaussian noise realization. Individual draws can exceed one standard deviation on either side.',
  },
};
function numberText(value: number): string {
  if (!Number.isFinite(value)) return 'outside numerical range';
  return String(Number.isSafeInteger(value) ? value : Number(value.toPrecision(5))).replace('-', '−');
}

function signed(value: number): string {
  return (value > 0 ? '+' : '') + numberText(value);
}

function sourceReading(e: Source, domain: Domain): string {
  const p = e.params as Record<string, number>,
    g = e.generator,
    dt = domain === 'dt';
  const unit = dt ? 'sample intervals' : 's',
    frequencyUnit = dt ? 'cycles/sample' : 'Hz';
  const axis = dt ? 'n' : 't',
    label = (x: number) => axis + ' = ' + numberText(x);
  const f = numberText,
    a = p.amplitude,
    amp = Math.abs(a),
    c = p.center;
  const sample = makeGenerator(g, domain, e.params);
  if (a === 0 && g !== 'twoTone')
    return 'Amplitude is zero, so the signal is zero throughout its domain.';
  switch (g) {
    case 'sine':
    case 'cosine': {
      const atZero = f(sample(0)),
        phase = signed(p.phase) + '°';
      if (p.frequency === 0 || (dt && Number.isInteger(p.frequency)))
        return (
          'At phase ' +
          phase +
          ' the signal stays at ' +
          atZero +
          (dt ? ' on every integer index.' : '.')
        );
      if (dt) {
        if (Number.isInteger(2 * p.frequency) && sample(0) === 0)
          return 'At phase ' + phase + ' the sampled carrier is zero at every integer index.';
        let step = p.frequency % 1;
        if (Math.abs(step) > 0.5) step -= Math.sign(step);
        return (
          'Phase starts at ' +
          phase +
          ' and advances by ' +
          signed(360 * step) +
          '° per sample modulo 360°. The first value is ' +
          atZero +
          ' at n = 0.'
        );
      }
      return (
        'One cycle takes ' +
        f(1 / Math.abs(p.frequency)) +
        ' s. At phase ' +
        phase +
        ' the value at t = 0 is ' +
        atZero +
        '.'
      );
    }
    case 'squareWave':
    case 'pulseTrain': {
      const low = g === 'squareWave' ? -a : 0;
      if (dt) {
        const high = Math.ceil(p.period * p.duty);
        if (high === 0 || high === p.period)
          return 'All ' + f(p.period) + ' samples per cycle equal ' + f(high === 0 ? low : a) + '.';
        return (
          'Each ' +
          p.period +
          '-sample cycle has ' +
          high +
          ' ' +
          (high === 1 ? 'sample' : 'samples') +
          ' at ' +
          f(a) +
          ' and ' +
          (p.period - high) +
          ' at ' +
          f(low) +
          '.'
        );
      }
      if (p.duty === 0 || p.duty === 1)
        return (
          'Duty is ' + f(100 * p.duty) + '%, so the output stays at ' + f(p.duty === 0 ? low : a) + '.'
        );
      return (
        'Each ' +
        f(p.period) +
        ' s cycle spends ' +
        f(p.period * p.duty) +
        ' s at ' +
        f(a) +
        ' and the remaining ' +
        f(p.period * (1 - p.duty)) +
        ' s at ' +
        f(low) +
        '.'
      );
    }
    case 'sawtooth':
      if (dt && p.period === 1)
        return 'Every sample falls at the cycle origin, so every sample equals ' + f(-a) + '.';
      return (
        'Each cycle resets to ' +
        f(-a) +
        ' at its origin. Between resets the change is ' +
        signed((2 * a) / p.period) +
        (dt ? ' per sample.' : ' per second.')
      );
    case 'triangleWave': {
      if (dt && p.period === 1)
        return 'Every sample falls at the cycle origin, so every sample equals ' + f(-a) + '.';
      const middle = dt ? Math.floor(p.period / 2) : p.period / 2;
      return (
        'The cycle starts at ' +
        f(sample(c)) +
        ' at ' +
        label(c) +
        ' and reaches ' +
        f(sample(c + middle)) +
        ' at ' +
        label(c + middle) +
        '. It repeats every ' +
        f(p.period) +
        ' ' +
        unit +
        '.'
      );
    }
    case 'dampedSine': {
      if ((dt ? Number.isInteger(2 * p.frequency) : p.frequency === 0) && sinusoid(p.phase / 360) === 0)
        return (
          'The chosen carrier is zero at every ' +
          (dt ? 'index' : 'time') +
          ', including after the onset.'
        );
      const opening = 'The signal begins at ' + label(c) + ' with value ' + f(sample(c)) + '. ';
      return (
        opening +
        (p.decay === 0
          ? 'Zero decay keeps the envelope at ' + f(amp) + '.'
          : 'Its envelope falls by a factor of e over ' + f(1 / p.decay) + ' ' + unit + '.')
      );
    }
    case 'twoTone': {
      const lines = twoToneComponents(e.params, domain),
        oscillating = lines.filter((line) => line.frequency > 0);
      if (!lines.length) return 'The selected components sum to zero throughout the signal.';
      if (!oscillating.length)
        return 'The components reduce to a constant value of ' + f(sample(0)) + '.';
      if (oscillating.length === 1) {
        const tone = oscillating[0],
          dc = lines.find((line) => line.frequency === 0);
        return (
          'The controls resolve to one ' +
          f(tone.frequency) +
          ' ' +
          frequencyUnit +
          ' tone of amplitude ' +
          f(Math.hypot(tone.sine, tone.cosine)) +
          (dc ? ' plus a DC offset of ' + f(dc.cosine) : '') +
          '.'
        );
      }
      const gap = Math.abs(oscillating[0].frequency - oscillating[1].frequency);
      return (
        'The resolved tones differ by ' +
        f(gap) +
        ' ' +
        frequencyUnit +
        '. Their ' +
        (dt ? 'nominal beat spacing' : 'beat spacing') +
        ' is ' +
        f(1 / gap) +
        ' ' +
        unit +
        '.'
      );
    }
    case 'wavePacket':
    case 'gaussian': {
      if (
        g === 'wavePacket' &&
        (dt ? Number.isInteger(2 * p.frequency) : p.frequency === 0) &&
        sinusoid(p.phase / 360, true) === 0
      )
        return 'At this frequency and phase the carrier is zero throughout the signal.';
      const distance = dt ? Math.max(1, Math.round(p.sigma)) : p.sigma;
      const envelope = makeGenerator('gaussian', domain, { amplitude: amp, center: c, sigma: p.sigma });
      return (
        'At the center ' +
        label(c) +
        ', the value is ' +
        f(sample(c)) +
        '. The envelope magnitude falls from ' +
        f(amp) +
        ' to ' +
        f(envelope(c + distance)) +
        ' at ' +
        label(c + distance) +
        '.'
      );
    }
    case 'chirp':
      return dt
        ? 'From n = 0 to 1 the phase changes by ' +
            signed(360 * (p.frequency + 0.5 * p.rate)) +
            '°. Each subsequent phase increment changes by ' +
            signed(360 * p.rate) +
            '° before wrapping.'
        : 'Instantaneous frequency is ' +
            f(p.frequency) +
            ' Hz at t = 0 and ' +
            f(p.frequency + p.rate) +
            ' Hz at t = 1 s.';
    case 'quadChirp':
      return dt
        ? 'Instantaneous frequency is ' +
            f(p.frequency) +
            ' cycles/sample at n = 0 and ' +
            f(p.frequency + 100 * p.rate) +
            ' at n = 10.'
        : 'Instantaneous frequency is ' +
            f(p.frequency) +
            ' Hz at t = 0, ' +
            f(p.frequency + p.rate) +
            ' Hz at t = 1 s and ' +
            f(p.frequency + 4 * p.rate) +
            ' Hz at t = 2 s.';
    case 'hann':
    case 'hamming':
      if (dt) {
        const last = p.start + p.length - 1;
        if (p.length === 1)
          return (
            'This one-sample window equals ' + f(a) + ' at ' + label(p.start) + ' and zero elsewhere.'
          );
        if (g === 'hann' && p.length === 2)
          return 'Both samples of this length-two symmetric Hann window are zero.';
        return (
          'The ' +
          p.length +
          ' window samples run from n = ' +
          f(p.start) +
          ' through ' +
          f(last) +
          '. Both endpoints equal ' +
          f(sample(p.start)) +
          ', with zero outside.'
        );
      }
      return (
        'The window spans t = ' +
        f(c - p.width / 2) +
        ' to ' +
        f(c + p.width / 2) +
        ' s. Its center value is ' +
        f(a) +
        ' and its endpoint value is ' +
        f(a * (g === 'hann' ? 0 : 0.08)) +
        '.'
      );
    case 'rectangle':
    case 'triangle': {
      if (dt) {
        const first = g === 'rectangle' ? Math.ceil(c - p.width / 2) : Math.floor(c - p.width / 2) + 1;
        const last = g === 'rectangle' ? Math.floor(c + p.width / 2) : Math.ceil(c + p.width / 2) - 1;
        return (
          'Nonzero samples run from n = ' +
          f(first) +
          ' through ' +
          f(last) +
          '. The center sample at n = ' +
          f(c) +
          ' equals ' +
          f(a) +
          '.'
        );
      }
      return (
        'The edges are at t = ' +
        f(c - p.width / 2) +
        ' and ' +
        f(c + p.width / 2) +
        ' s. The center value is ' +
        f(a) +
        ' and both edges equal ' +
        f(g === 'rectangle' ? a / 2 : 0) +
        '.'
      );
    }
    case 'sinc':
      return dt
        ? 'The center sample equals ' +
            f(a) +
            ' at ' +
            label(c) +
            '. One index later the value is ' +
            f(sample(c + 1)) +
            '.'
        : 'The center value is ' +
            f(a) +
            ' at ' +
            label(c) +
            '. The nearest zeros are at t = ' +
            f(c - p.width) +
            ' and ' +
            f(c + p.width) +
            ' s.';
    case 'impulse':
      return dt
        ? 'Only n = ' + f(c) + ' is nonzero, with sample value ' + f(a) + '.'
        : 'The rectangular impulse approximation has height ' +
            f(a / p.width) +
            ' over a width of ' +
            f(p.width) +
            ' s, giving signed area ' +
            f(a) +
            '.';
    case 'step':
      return 'The value is zero before ' + label(c) + ' and ' + f(a) + ' from that coordinate onward.';
    case 'ramp':
    case 'parabolic':
      return (
        'The signal starts at zero at ' +
        label(c) +
        '. Its values at ' +
        label(c + 1) +
        ' and ' +
        label(c + 2) +
        ' are ' +
        f(sample(c + 1)) +
        ' and ' +
        f(sample(c + 2)) +
        '.'
      );
    case 'constant':
      return (
        'Every value equals ' +
        f(a) +
        ', giving a mean-square power of ' +
        f(a * a) +
        ' on any nonempty interval.'
      );
    case 'signum':
      return (
        'The value is ' + f(-a) + ' before ' + label(c) + ', zero there, and ' + f(a) + ' afterward.'
      );
    case 'exponential':
      if (p.rate === 0) return 'With zero exponential rate the value stays at ' + f(a) + '.';
      return (
        'At ' +
        label(0) +
        ' the value is ' +
        f(a) +
        '. Its magnitude ' +
        (p.rate > 0 ? 'grows' : 'decays') +
        ' by a factor of e over ' +
        f(1 / Math.abs(p.rate)) +
        ' ' +
        unit +
        '.'
      );
    case 'piecewise': {
      const segments = e.params.segments as Segment[],
        first = segments[0];
      return (
        segments.length +
        ' ' +
        (segments.length === 1 ? 'segment is' : 'segments are') +
        ' defined. The first covers [' +
        f(first.start) +
        ', ' +
        f(first.end) +
        ') and begins at ' +
        f(sample(first.start)) +
        '. Unspecified coordinates have value zero.'
      );
    }
    case 'sequence': {
      const values = e.params.values as number[],
        last = p.start + values.length - 1;
      if (values.length === 1)
        return (
          'This record contains ' + f(values[0]) + ' at n = ' + f(p.start) + ' and is zero elsewhere.'
        );
      return (
        'The ' +
        values.length +
        ' samples run from n = ' +
        f(p.start) +
        ' (' +
        f(values[0]) +
        ') through ' +
        f(last) +
        ' (' +
        f(values[values.length - 1]) +
        '). Outside those indices the sequence is zero.'
      );
    }
    case 'uniformNoise':
    case 'gaussianNoise':
      return (
        'Seed ' +
        p.seed +
        ' gives ' +
        f(sample(0)) +
        ' at ' +
        label(0) +
        '. ' +
        (g === 'uniformNoise'
          ? 'The magnitude bound is ' + f(a)
          : 'The nominal standard deviation is ' + f(a)) +
        (dt ? '.' : ', with each draw held for ' + f(p.hold) + ' s.')
      );
  }
}
export function readingFor(node: SignalNode): string {
  const e = node.expression;
  if (e.kind === 'source') return sourceReading(e, node.domain);
  const time = node.domain === 'dt' ? 'sample index' : 'time';
  if (e.kind === 'binary') {
    if (e.op === 'convolve')
      return 'Each output accumulates weighted pairs of input values. Trace a value to see terms from the stored convolution window.';
    if (e.op === 'multiply')
      return 'At each coordinate the two input values multiply. A zero in either input makes the product zero there.';
    if (e.op === 'add')
      return 'At each coordinate, input values of the same sign reinforce. Opposite signs can partly or completely cancel.';
    return 'At a given coordinate the right input is subtracted from the left. A zero difference marks agreement at that coordinate.';
  }
  switch (e.op) {
    case 'gain':
      return (
        'Each input value is multiplied by ' +
        e.value +
        '. A negative gain reflects the waveform across the horizontal axis.'
      );
    case 'offset':
      return (
        'The output adds ' +
        e.value +
        ' to each input value. The vertical distances between pairs of values are preserved.'
      );
    case 'shift':
      return (
        'At each output ' +
        time +
        ', subtract the shift (' +
        e.value +
        ') to find the corresponding input coordinate.'
      );
    case 'reverse':
      return 'An output event at a positive coordinate reads the input at its negative coordinate, and vice versa.';
    case 'scale':
      return (
        'Multiply the output coordinate by ' +
        e.value +
        ' to find its input coordinate. Magnitudes above one compress time.'
      );
    case 'expand':
      return (
        'Indices divisible by ' + e.value + ' copy an input sample. All inserted positions are zero.'
      );
    case 'even':
      return 'Average the input at opposite coordinates. Flipping the coordinate leaves this component unchanged.';
    case 'odd':
      return 'Take half the difference between the input and its reflection. Its sign reverses when the coordinate flips.';
    case 'derivative':
      return 'A centered finite difference estimates the local slope. The half-step sets the distance to the two probes.';
    case 'difference':
      return 'Subtract the preceding sample from the current sample to measure a one-index change.';
    case 'integral':
      return 'Signed area accumulates from the stored anchor. The graph records the integration window and its midpoint-cell approximation.';
    case 'accumulate':
      return 'Signed sample values accumulate from the reference index. Use the value trace to inspect the terms.';
    case 'periodize':
      return (
        'Coordinates wrap back into the chosen base interval. The same segment then repeats every ' +
        e.value +
        ' ' +
        (node.domain === 'dt' ? 'samples.' : 'seconds.')
      );
  }
}
