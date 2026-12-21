import type { Domain } from '../signal-engine/types.ts';
import { makeGenerator, sinusoid } from '../signal-engine/generators.ts';

export type Complex = { re: number; im: number };
export type RationalSpec = { domain: Domain; poles: Complex[]; zeros: Complex[]; gain?: number };
export type Region = {
  low: number;
  high: number;
  label: string;
  sided: 'Right-sided' | 'Left-sided' | 'Two-sided' | 'Memoryless';
  stable: boolean;
  causal: boolean;
};

export const real = (re: number): Complex => ({ re, im: 0 });
export const magnitude = (z: Complex) => Math.hypot(z.re, z.im);
const add = (a: Complex, b: Complex): Complex => ({ re: a.re + b.re, im: a.im + b.im });
const sub = (a: Complex, b: Complex): Complex => ({ re: a.re - b.re, im: a.im - b.im });
const mul = (a: Complex, b: Complex): Complex => ({
  re: a.re * b.re - a.im * b.im,
  im: a.re * b.im + a.im * b.re,
});
const same = (a: Complex, b: Complex) => a.re === b.re && a.im === b.im;
const div = (a: Complex, b: Complex): Complex => {
  const h = b.re * b.re + b.im * b.im;
  return { re: (a.re * b.re + a.im * b.im) / h, im: (a.im * b.re - a.re * b.im) / h };
};
const polar = (radius: number, turns: number): Complex => ({
  re: radius * sinusoid(turns, true),
  im: radius * sinusoid(turns),
});
export function complexText(z: Complex): string {
  const f = (x: number) => String(Number(x.toPrecision(5))).replace('-', '−');
  return z.im === 0
    ? f(z.re)
    : (z.re ? f(z.re) + (z.im > 0 ? ' + ' : ' − ') : z.im < 0 ? '−' : '') +
        (Math.abs(z.im) === 1 ? '' : f(Math.abs(z.im))) +
        'j';
}

const polynomial = (roots: Complex[], at: Complex, gain = 1) =>
  roots.reduce((v, p) => mul(v, sub(at, p)), real(gain));
function derivative(roots: Complex[], at: Complex, gain: number) {
  return roots.reduce(
    (sum, _, k) =>
      add(
        sum,
        polynomial(
          roots.filter((__, i) => i !== k),
          at,
          gain,
        ),
      ),
    real(0),
  );
}

function makeRegions(poles: Complex[], domain: Domain): Region[] {
  const ct = domain === 'ct';
  const thresholds = [...new Set(poles.map((p) => (ct ? p.re : magnitude(p))))].sort((a, b) => a - b);
  const cutoffs = [ct ? -Infinity : 0, ...thresholds, Infinity];
  const line = ct ? 'Re(s)' : '|z|',
    reference = ct ? 0 : 1;
  const format = (n: number) => String(Number(n.toPrecision(5))).replace('-', '−');
  const regions: Region[] = [];
  for (let i = 0; i < cutoffs.length - 1; i++) {
    const low = cutoffs[i],
      high = cutoffs[i + 1];
    if (low === high) continue;
    const left = thresholds.some((v) => v >= high),
      right = thresholds.some((v) => v <= low);
    const label =
      thresholds.length === 0
        ? 'All finite ' + (ct ? 's' : 'z')
        : low === -Infinity || (!ct && low === 0 && !thresholds.includes(0))
          ? line + ' < ' + format(high)
          : high === Infinity
            ? line + ' > ' + format(low)
            : format(low) + ' < ' + line + ' < ' + format(high);
    regions.push({
      low,
      high,
      label,
      sided: left ? (right ? 'Two-sided' : 'Left-sided') : right ? 'Right-sided' : 'Memoryless',
      causal: !left,
      stable: low < reference && reference < high,
    });
  }
  return regions;
}

function verify(spec: RationalSpec) {
  if (
    !['dt', 'ct'].includes(spec.domain) ||
    !Array.isArray(spec.poles) ||
    !Array.isArray(spec.zeros) ||
    spec.poles.length < 1 ||
    spec.poles.length > 2 ||
    spec.zeros.length > spec.poles.length - 1
  )
    throw new Error('Choose one or two poles and fewer adjustable zeros than poles.');
  for (const roots of [spec.poles, spec.zeros]) {
    if (roots.some((p) => !p || !Number.isFinite(p.re) || !Number.isFinite(p.im)))
      throw new Error('Pole and zero coordinates must be finite.');
    if (roots.some((p) => p.im !== 0 && !roots.some((q) => q.re === p.re && q.im === -p.im)))
      throw new Error('Complex roots require their conjugates for a real impulse response.');
  }
  if (!Number.isFinite(spec.gain ?? 1) || spec.gain === 0)
    throw new Error('Choose a finite nonzero gain.');
}

function inverseTerm(pole: Complex, order: 1 | 2, domain: Domain) {
  const ct = domain === 'ct';
  const envelope = makeGenerator('exponential', 'ct', { amplitude: 1, rate: pole.re });
  const radius = magnitude(pole),
    angle = Math.atan2(pole.im, pole.re) / (2 * Math.PI);
  return (x: number, right: boolean): Complex => {
    if (ct) {
      if (x >= 0 !== right) return real(0);
      return polar(
        (right ? 1 : -1) * (order === 2 ? x : 1) * envelope(x),
        (pole.im * x) / (2 * Math.PI),
      );
    }
    // z-domain partial fractions use (z-p)^(-k), including their k-sample delay.
    if (right ? x < order : x > 0) return real(0);
    const m = x - order,
      factor = (right ? 1 : -1) * (order === 2 ? x - 1 : 1);
    if (radius === 0) return real(m === 0 ? factor : 0);
    return polar(factor * radius ** m, m * angle);
  };
}

export function denominatorRoots(a1: number, a0?: number): Complex[] {
  if (!Number.isFinite(a1) || (a0 !== undefined && !Number.isFinite(a0)))
    throw new Error('Enter finite denominator coefficients.');
  if (a0 === undefined) return [real(-a1)];
  const center = -a1 / 2,
    delta = center * center - a0;
  if (delta < 0)
    return [
      { re: center, im: Math.sqrt(-delta) },
      { re: center, im: -Math.sqrt(-delta) },
    ];
  // Recover the smaller root by the product relation when the roots have very different sizes.
  const far = center + (center < 0 ? -1 : 1) * Math.sqrt(delta);
  return [real(far), real(far === 0 ? 0 : a0 / far)];
}

function polynomialText(coefficients: number[], terms: string[]): string {
  return (
    coefficients.reduce((text, c, i) => {
      if (c === 0) return text;
      const sign = c < 0 ? '−' : '+',
        abs = Math.abs(c);
      const term = (abs === 1 ? '' : complexText(real(abs)) + ' ') + terms[i];
      return text ? text + ' ' + sign + ' ' + term : (c < 0 ? '−' : '') + term;
    }, '') || '0'
  );
}

export function rationalSystem(spec: RationalSpec) {
  verify(spec);
  const { domain } = spec,
    gain = spec.gain ?? 1;
  const poles = spec.poles.map((p) => ({ ...p }));
  const zeros = spec.zeros.map((p) => ({ ...p }));
  if (domain === 'dt') {
    // Each (1 − q z⁻¹)/(1 − p z⁻¹) representation also has these structural zeros in z.
    while (zeros.length < poles.length) zeros.push(real(0));
  }
  const cancelled: Complex[] = [];
  for (let i = poles.length - 1; i >= 0; i--) {
    const k = zeros.findIndex((z) => same(z, poles[i]));
    if (k >= 0) {
      cancelled.push(poles[i]);
      poles.splice(i, 1);
      zeros.splice(k, 1);
    }
  }
  const repeated = poles.length === 2 && same(poles[0], poles[1]);
  const terms: { threshold: number; residue: Complex; inverse: ReturnType<typeof inverseTerm> }[] = [];
  const term = (p: Complex, k: 1 | 2, c: Complex) =>
    terms.push({
      threshold: domain === 'ct' ? p.re : magnitude(p),
      residue: c,
      inverse: inverseTerm(p, k, domain),
    });
  if (repeated) {
    const p = poles[0];
    term(p, 1, derivative(zeros, p, gain));
    term(p, 2, polynomial(zeros, p, gain));
  } else {
    for (let i = 0; i < poles.length; i++) {
      const p = poles[i],
        other = poles.filter((_, j) => i !== j);
      term(p, 1, div(polynomial(zeros, p, gain), polynomial(other, p)));
    }
  }
  const regions = makeRegions(poles, domain);
  const direct = domain === 'dt' && zeros.length === poles.length ? gain : 0;
  const delta = makeGenerator('impulse', 'dt', { amplitude: direct, center: 0 });
  function impulse(x: number, region: Region): number {
    if (!Number.isFinite(x) || (domain === 'dt' && !Number.isSafeInteger(x))) return NaN;
    let result = domain === 'dt' ? delta(x) : 0;
    for (const t of terms) {
      if (t.residue.re === 0 && t.residue.im === 0) continue;
      const mode = t.inverse(x, t.threshold <= region.low);
      result += t.residue.re * mode.re - t.residue.im * mode.im;
    }
    return result;
  }
  function at(point: Complex): Complex | null {
    if (poles.some((p) => same(p, point))) return null;
    return div(polynomial(zeros, point, gain), polynomial(poles, point));
  }
  function frequency(omega: number, region: Region): Complex | null {
    if (!region.stable) return null;
    return at(domain === 'ct' ? { re: 0, im: omega } : polar(1, omega / (2 * Math.PI)));
  }
  /** Wrapped phase ∠H in radians, or null without a Fourier response or at a zero of H. */
  function phase(omega: number, region: Region): number | null {
    const value = frequency(omega, region);
    if (!value || (value.re === 0 && value.im === 0)) return null;
    return Math.atan2(value.im, value.re);
  }
  /**
   * Group delay τ(ω) = −dφ/dω in seconds (CT) or samples (DT). Each factor (e − r),
   * with e = jω or e^(jω), contributes d arg(e − r)/dω = Im(e′/(e − r)), so poles add
   * and zeros subtract. The sum is exact; no numerical differentiation is involved.
   */
  function groupDelay(omega: number, region: Region): number | null {
    if (!region.stable || !Number.isFinite(omega)) return null;
    const e = domain === 'ct' ? { re: 0, im: omega } : polar(1, omega / (2 * Math.PI));
    const slope = domain === 'ct' ? { re: 0, im: 1 } : { re: -e.im, im: e.re };
    let delay = 0;
    for (const [roots, sign] of [
      [poles, 1],
      [zeros, -1],
    ] as const)
      for (const r of roots) {
        const d = sub(e, r);
        if (d.re === 0 && d.im === 0) return null;
        delay += sign * div(slope, d).im;
      }
    return delay;
  }
  const v = domain === 'ct' ? 's' : 'z';
  const factor = (p: Complex) =>
    p.im === 0
      ? p.re === 0
        ? v
        : '(' + v + (p.re > 0 ? ' − ' : ' + ') + complexText(real(Math.abs(p.re))) + ')'
      : '(' + v + ' − (' + complexText(p) + '))';
  const numerator = (gain === 1 ? '' : complexText(real(gain)) + ' ') + zeros.map(factor).join(' ');
  const denominator = poles.map(factor).join(' ');
  const formula =
    'H(' +
    v +
    ') = ' +
    (numerator.trim() || '1') +
    (poles.length ? ' / ' + (poles.length > 1 ? '[' + denominator + ']' : denominator) : '');
  const input = spec.poles,
    first = -input.reduce((sum, p) => sum + p.re, 0);
  const coefficients = input.length === 1 ? [1, first] : [1, first, mul(input[0], input[1]).re];
  const secondOrder = input.length === 2;
  const lhs = polynomialText(
    coefficients,
    domain === 'dt'
      ? ['y[n]', 'y[n−1]', 'y[n−2]']
      : secondOrder
        ? ['y″(t)', 'y′(t)', 'y(t)']
        : ['y′(t)', 'y(t)'],
  );
  const rhs = spec.zeros.length
    ? polynomialText(
        [gain, -gain * spec.zeros[0].re],
        domain === 'dt' ? ['x[n]', 'x[n−1]'] : ['x′(t)', 'x(t)'],
      )
    : polynomialText([gain], [domain === 'dt' ? 'x[n]' : 'x(t)']);
  const dynamics = lhs + ' = ' + rhs;
  const pair =
    input.length === 2 && input[0].im !== 0
      ? {
          decay: input[0].re,
          dampedFrequency: Math.abs(input[0].im),
          naturalFrequency: magnitude(input[0]),
          dampingRatio: -input[0].re / magnitude(input[0]),
          radius: magnitude(input[0]),
          angle: Math.abs(Math.atan2(input[0].im, input[0].re)),
        }
      : null;
  return {
    domain,
    poles,
    zeros,
    cancelled,
    regions,
    formula,
    dynamics,
    coefficients,
    pair,
    at,
    impulse,
    frequency,
    phase,
    groupDelay,
  };
}
