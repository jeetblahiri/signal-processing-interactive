import type { Domain } from '../signal-engine/types.ts';
import { makeGenerator } from '../signal-engine/generators.ts';
import { ctConvolver } from '../systems/lti.ts';
import type { Coefficient, Complex } from './spectral.ts';
import { ctft, dtft, grid, magnitude, sinc } from './spectral.ts';

export type FourierLaw =
  | 'linearity'
  | 'delay'
  | 'scaling'
  | 'expansion'
  | 'modulation'
  | 'reversal'
  | 'conjugation'
  | 'duality'
  | 'derivative'
  | 'integral'
  | 'convolution'
  | 'product'
  | 'parseval'
  | 'periodicity';
type ComplexFn = (x: number) => Complex;
const tau = 2 * Math.PI;
const complex = (re: number, im = 0): Complex => ({ re, im });
const add = (a: Complex, b: Complex) => complex(a.re + b.re, a.im + b.im);
const scale = (a: Complex, factor: number) => complex(factor * a.re, factor * a.im);
const multiply = (a: Complex, b: Complex) =>
  complex(a.re * b.re - a.im * b.im, a.re * b.im + a.im * b.re);
const conjugate = (a: Complex) => complex(a.re, -a.im);
const rotation = (angle: number) => complex(Math.cos(angle), Math.sin(angle));
const difference = (a: Complex, b: Complex) => add(a, scale(b, -1));
const realFn =
  (fn: (q: number) => number): ComplexFn =>
  (q) =>
    complex(fn(q));

export const fourierLaws: Record<FourierLaw, string> = {
  linearity: 'Linearity',
  delay: 'Time shift',
  scaling: 'Time scaling / decimation',
  expansion: 'Zero-insertion expansion',
  modulation: 'Frequency shift',
  reversal: 'Time reversal',
  conjugation: 'Conjugation',
  duality: 'Duality',
  derivative: 'Derivative / first difference',
  integral: 'Integration / accumulation',
  convolution: 'Convolution',
  product: 'Pointwise multiplication',
  parseval: 'Parseval energy',
  periodicity: 'Frequency periodicity',
};

function sequenceSpectrum(re: number[], im: number[], first: number): ComplexFn {
  return (w) => {
    const a = dtft(re, first, [w])[0],
      b = dtft(im, first, [w])[0];
    return complex(a.re - b.im, a.im + b.re);
  };
}

/** Independent transform references. G is the exact angular CTFT of a triangle with unit half-width. */
function reference(domain: Domain) {
  if (domain === 'ct') {
    const g = makeGenerator('triangle', 'ct', { amplitude: 1, width: 2, center: 0 });
    const h = makeGenerator('triangle', 'ct', { amplitude: 1, width: 1, center: 0 });
    const x: ComplexFn = (t) => complex(g(t), 0.5 * g(t - 0.5));
    const X: ComplexFn = (w) =>
      scale(add(complex(1), multiply(complex(0, 0.5), rotation(-0.5 * w))), sinc(w / tau) ** 2);
    return { x, X, h: realFn(h), H: realFn((w) => 0.5 * sinc(w / (2 * tau)) ** 2) };
  }
  const re = [0.25, 0.75, 1, -0.4, 0.2],
    im = [0.1, -0.3, 0.25, 0.5, 0],
    kernel = [0.5, 1, -0.25];
  const s = (values: number[], start: number) => makeGenerator('sequence', 'dt', { values, start });
  const xr = s(re, -2),
    xi = s(im, -2);
  return {
    x: (n: number) => complex(xr(n), xi(n)),
    X: sequenceSpectrum(re, im, -2),
    h: realFn(s(kernel, 0)),
    H: (w: number) => dtft(kernel, 0, [w])[0],
  };
}

function sampledSpectrum(
  domain: Domain,
  fn: ComplexFn,
  frequencies: number[],
  extent: number,
): Coefficient[] {
  let re: Coefficient[], im: Coefficient[];
  if (domain === 'ct') {
    // Independently compute each transform component. Cache shared time-domain samples across both projections.
    const cache = new Map<number, Complex>();
    const at = (t: number) => {
      let value = cache.get(t);
      if (!value) {
        value = fn(t);
        cache.set(t, value);
      }
      return value;
    };
    re = ctft((t) => at(t).re, -extent, extent, frequencies, 1024);
    im = ctft((t) => at(t).im, -extent, extent, frequencies, 1024);
  } else {
    const values = Array.from({ length: 2 * extent + 1 }, (_, i) => fn(i - extent));
    re = dtft(
      values.map((c) => c.re),
      -extent,
      frequencies,
    );
    im = dtft(
      values.map((c) => c.im),
      -extent,
      frequencies,
    );
  }
  return re.map((a, i) => ({ x: a.x, re: a.re - im[i].im, im: a.im + im[i].re }));
}

function timeIntegral(x: ComplexFn, lo: number, hi: number, count = 256): Complex {
  const dt = (hi - lo) / count;
  let re = 0,
    im = 0;
  for (let k = 0; k < count; k++) {
    const c = x(lo + (k + 0.5) * dt);
    re += c.re;
    im += c.im;
  }
  return complex(re * dt, im * dt);
}

function record(fn: ComplexFn, coordinates: number[]): Coefficient[] {
  return coordinates.map((x) => ({ ...fn(x), x }));
}

export function propertyExperiment(domain: Domain, law: FourierLaw, control: number, bandwidth = 12) {
  if (
    !Number.isFinite(control) ||
    Math.abs(control) > 16 ||
    !Number.isFinite(bandwidth) ||
    bandwidth < 4 ||
    bandwidth > 48
  )
    throw new Error('Choose a bounded property parameter and bandwidth.');
  const ct = domain === 'ct',
    { x, X, h, H } = reference(domain);
  const period = tau;
  let input = x,
    output: ComplexFn = x,
    expected: ComplexFn = X;
  let extent = ct ? 4 : 16,
    formula = '',
    explanation = '';
  const frequencies = grid(ct ? -bandwidth : -Math.PI, ct ? bandwidth : Math.PI, 161);
  switch (law) {
    case 'linearity':
      output = (q) => add(scale(x(q), control), h(q));
      expected = (w) => add(scale(X(w), control), H(w));
      formula = 'y = ax + h   ·   Y = aX + H';
      explanation =
        'The independently transformed weighted sum matches the weighted spectra of both inputs.';
      break;
    case 'delay':
      if (!ct && !Number.isSafeInteger(control))
        throw new Error('A discrete delay requires an integer.');
      output = (q) => x(q - control);
      expected = (w) => multiply(rotation(-w * control), X(w));
      extent = Math.max(extent, Math.ceil(Math.abs(control) + 3));
      formula = 'y(q) = x(q − d)   ·   Y(ω) = e⁻ʲωᵈ X(ω)';
      explanation = 'Delay preserves magnitude and adds a phase ramp of slope −d.';
      break;
    case 'scaling':
      if (control === 0 || (!ct && (!Number.isSafeInteger(control) || control < 1)))
        throw new Error('Choose a nonzero CT scale or a positive integer decimation factor.');
      output = (q) => x(control * q);
      if (ct) {
        expected = (w) => scale(X(w / control), 1 / Math.abs(control));
        extent = Math.max(extent, 2 / Math.abs(control));
        formula = 'y(t) = x(at)   ·   Y(ω) = X(ω/a)/|a|';
        explanation =
          'Compression broadens the spectrum and rescales its amplitude. Negative scaling also reverses it.';
      } else {
        expected = (w) => {
          let z = complex(0);
          for (let r = 0; r < control; r++) z = add(z, X((w - tau * r) / control));
          return scale(z, 1 / control);
        };
        formula = 'y[n] = x[Mn]   ·   Y(ω) = Σᵣ X((ω − 2πr)/M)/M';
        explanation =
          'The M compressed-frequency copies add together after decimation. Overlapping copies alias.';
      }
      break;
    case 'expansion':
      if (ct || !Number.isSafeInteger(control) || control < 1)
        throw new Error('Discrete expansion requires a positive integer.');
      output = (n) => (n % control === 0 ? x(n / control) : complex(0));
      expected = (w) => X(control * w);
      extent = Math.max(extent, control * 2);
      formula = 'y[Ln] = x[n], zeros elsewhere   ·   Y(ω) = X(Lω)';
      explanation = 'Inserted zeros create repeated spectral images within a single 2π interval.';
      break;
    case 'modulation':
      output = (q) => multiply(rotation(control * q), x(q));
      expected = (w) => X(w - control);
      formula = 'y(q) = eʲᵇᑫ x(q)   ·   Y(ω) = X(ω − b)';
      explanation =
        'A complex exponential translates one copy of the spectrum. A real cosine produces two translated copies.';
      break;
    case 'reversal':
      output = (q) => x(-q);
      expected = (w) => X(-w);
      formula = 'y(q) = x(−q)   ·   Y(ω) = X(−ω)';
      explanation = 'Reversing time reflects the complete complex spectrum in frequency.';
      break;
    case 'conjugation':
      output = (q) => conjugate(x(q));
      expected = (w) => conjugate(X(-w));
      formula = 'y(q) = x*(q)   ·   Y(ω) = X*(−ω)';
      explanation =
        'Conjugation reverses the sign of the imaginary time component and both reflects and conjugates the spectrum.';
      break;
    case 'duality':
      if (!ct) throw new Error('This duality pair uses the continuous-time transform.');
      output = X;
      expected = (w) => scale(x(-w), tau);
      extent = 4 * bandwidth;
      formula = 'y(t) = X(t)   ·   Y(ω) = 2πx(−ω)';
      explanation =
        'The transformed pulse becomes the new input. Its infinite tails are truncated at ±' +
        extent +
        ' s, producing a visible finite-window residual.';
      break;
    case 'derivative':
      if (ct) {
        const step = 1 / 8192;
        output = (t) => scale(difference(x(t + step), x(t - step)), 0.5 / step);
        expected = (w) => multiply(complex(0, w), X(w));
        formula = 'y(t) = dx/dt   ·   Y(ω) = jωX(ω)';
        explanation =
          'A centered difference estimates the derivative. The compact continuous pulse vanishes at both time boundaries.';
      } else {
        output = (n) => difference(x(n), x(n - 1));
        expected = (w) => multiply(difference(complex(1), rotation(-w)), X(w));
        formula = 'y[n] = x[n] − x[n−1]   ·   Y(ω) = (1 − e⁻ʲω)X(ω)';
        explanation =
          'The first difference has a zero at DC. Its multiplier follows from the one-sample delay.';
      }
      break;
    case 'integral':
      input = (q) => difference(x(q), x(q - 1)); // This zero-DC input has a compact cumulative integral.
      if (ct) {
        output = (q) => timeIntegral(x, q - 1, q);
        expected = (w) => multiply(scale(rotation(-w / 2), sinc(w / tau)), X(w));
        formula = 'y(t) = ∫₋∞ᵗ z(u)du   ·   Y(ω) = Z(ω)/(jω)';
        explanation =
          'Here z(t) = x(t) − x(t−1), so its total integral vanishes. The cumulative integral equals the integral of x over the last second. The DC value uses the continuous limit.';
      } else {
        output = (n) => {
          let sum = complex(0);
          for (let j = -3; j <= n; j++) sum = add(sum, input(j));
          return sum;
        };
        expected = X;
        formula = 'y[n] = Σₖ₌₋∞ⁿ z[k]   ·   Y(ω) = Z(ω)/(1 − e⁻ʲω)';
        explanation =
          'Here z[n] = x[n] − x[n−1] has zero sum. Its running sum recovers the original finite sequence; the singular DC quotient uses its limit.';
      }
      break;
    case 'convolution':
      if (ct) {
        const hrs = (t: number) => h(t).re;
        const cr = ctConvolver((t) => x(t).re, hrs, -1, 1.5, 400),
          ci = ctConvolver((t) => x(t).im, hrs, -1, 1.5, 400);
        output = (t) => complex(cr.at(t), ci.at(t));
      } else {
        output = (n) => {
          let sum = complex(0);
          for (let k = 0; k < 3; k++) sum = add(sum, scale(x(n - k), h(k).re));
          return sum;
        };
      }
      expected = (w) => multiply(X(w), H(w));
      formula = 'y = x ∗ h   ·   Y(ω) = X(ω)H(ω)';
      explanation = ct
        ? 'Time-domain convolution uses midpoint quadrature over the entire support of x.'
        : 'Time-domain convolution uses the complete finite sum with zero extension.';
      break;
    case 'product': {
      output = (q) => multiply(x(q), h(q));
      const bound = ct ? Math.max(32, 3 * bandwidth) : Math.PI,
        count = ct ? 512 : 192,
        step = (2 * bound) / count;
      const knots = Array.from({ length: count }, (_, i) => -bound + (i + 0.5) * step),
        xs = knots.map(X);
      expected = (w) => {
        let sum = complex(0);
        for (let i = 0; i < count; i++) sum = add(sum, multiply(xs[i], H(w - knots[i])));
        return scale(sum, step / tau);
      };
      formula = 'y(q) = x(q)h(q)   ·   Y(ω) = (1/2π) ∫X(ν)H(ω−ν)dν';
      explanation = ct
        ? 'The frequency convolution integrates over ±' +
          Number(bound.toPrecision(4)) +
          ' rad/s. The omitted tails contribute to its residual.'
        : 'The frequency convolution integrates over exactly one period using midpoint quadrature.';
      break;
    }
    case 'parseval':
      formula = ct ? '∫|x(t)|² dt = (1/2π) ∫|X(ω)|² dω' : 'Σ|x[n]|² = (1/2π) ∫[−π,π] |X(eʲω)|² dω';
      explanation = ct
        ? 'The time integral covers the full compact pulse. The frequency integral truncates the spectral tails to the displayed band. Increase the band to capture more energy.'
        : 'The time sum covers every nonzero sample. The frequency integral covers a complete period of the DTFT.';
      break;
    case 'periodicity':
      if (ct) throw new Error('This periodicity identity applies to the DTFT.');
      expected = X;
      formula = 'X(eʲ⁽ω⁺²π⁾) = X(eʲω)';
      explanation =
        'Every integer-index exponential repeats after a frequency shift of 2π. The measured spectrum is evaluated one period above the displayed frequency.';
      break;
  }
  const observedInput = law === 'periodicity' ? x : output;
  const observed = sampledSpectrum(
    domain,
    observedInput,
    law === 'periodicity' ? frequencies.map((w) => w + period) : frequencies,
    extent,
  ).map((c, i) => ({ ...c, x: frequencies[i] }));
  const predicted = record(expected, frequencies);
  const displayExtent =
    ct && law === 'duality'
      ? 8
      : ct
        ? extent
        : Math.max(
            6,
            law === 'expansion' ? 2 * control + 1 : law === 'delay' ? Math.abs(control) + 3 : 6,
          );
  const time = ct
    ? grid(-displayExtent, displayExtent, 257)
    : Array.from({ length: 2 * displayExtent + 1 }, (_, i) => i - displayExtent);
  const baseline = record(input, time),
    transformed = record(output, time);
  const maxError = observed.reduce((m, c, i) => Math.max(m, magnitude(difference(c, predicted[i]))), 0);
  let timeEnergy = 0,
    frequencyEnergy = 0;
  if (law === 'parseval') {
    timeEnergy = ct
      ? timeIntegral((q) => complex(magnitude(x(q)) ** 2), -2, 2, 1024).re
      : Array.from({ length: 5 }, (_, i) => magnitude(x(i - 2)) ** 2).reduce((a, b) => a + b, 0);
    const step = (frequencies.at(-1)! - frequencies[0]) / (frequencies.length - 1);
    frequencyEnergy =
      (observed.reduce(
        (sum, c, i) => sum + magnitude(c) ** 2 * (i === 0 || i === observed.length - 1 ? 0.5 : 1),
        0,
      ) *
        step) /
      tau;
  }
  const energyDensity =
    law === 'parseval' ? observed.map((c) => ({ x: c.x, y: magnitude(c) ** 2 / tau })) : [];
  return {
    baseline,
    transformed,
    observed,
    predicted,
    maxError,
    timeEnergy,
    frequencyEnergy,
    energyDensity,
    energyError: Math.abs(timeEnergy - frequencyEnergy),
    formula,
    explanation,
  };
}
