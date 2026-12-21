import type { Domain, Point } from '../signal-engine/types.ts';
import { sampleFunction } from '../signal-engine/numerical.ts';
import { magnitude, rationalSystem, real, type Complex, type Region } from './rational.ts';

export type PoleShape = 'single' | 'real' | 'pair';
export type ResponseView = 'time' | 'frequency';
export type RationalSettings = {
  shape: PoleShape;
  first: number;
  second: number;
  imag: number;
  zero: number;
  hasZero: boolean;
  sided: Region['sided'];
};
export type RationalSystem = ReturnType<typeof rationalSystem>;

export function initialRationalSettings(domain: Domain, usePair = false): RationalSettings {
  return {
    shape: usePair ? 'pair' : 'single',
    first: domain === 'dt' ? 0.7 : usePair ? -0.45 : -1,
    second: domain === 'dt' ? 1.35 : 0.8,
    imag: domain === 'dt' ? 0.55 : 1.4,
    zero: domain === 'dt' ? -0.5 : -1.5,
    hasZero: false,
    sided: 'Right-sided',
  };
}

export function systemFromSettings(domain: Domain, settings: RationalSettings): RationalSystem {
  const { shape, first, second, imag, hasZero, zero } = settings;
  let poles: Complex[];
  switch (shape) {
    case 'single':
      poles = [real(first)];
      break;
    case 'real':
      poles = [real(first), real(second)];
      break;
    case 'pair':
      poles = [
        { re: first, im: imag },
        { re: first, im: -imag },
      ];
      break;
  }
  return rationalSystem({ domain, poles, zeros: hasZero && shape !== 'single' ? [real(zero)] : [] });
}

export function regionForSidedness(system: RationalSystem, sided: Region['sided']): Region {
  // A mixed ROC can disappear as the two real parts or radii become equal.
  return system.regions.find((roc) => roc.sided === sided) ?? system.regions[system.regions.length - 1];
}

function maximumFrequency(domain: Domain): number {
  return domain === 'ct' ? 7 : Math.PI;
}

// Sample the bilateral inverse on the native time domain. Both Fourier response grids use continuous angular frequency.
export function sampleRationalResponse(
  system: RationalSystem,
  region: Region,
  view: ResponseView,
): Point[] {
  if (view === 'time') {
    const extent = system.domain === 'ct' ? 3 : 8;
    return sampleFunction((x) => system.impulse(x, region), system.domain, -extent, extent, 301);
  }
  if (!region.stable) return [];
  return sampleFunction(
    (omega) => {
      const value = system.frequency(omega, region);
      return value === null ? NaN : magnitude(value);
    },
    'ct',
    0,
    maximumFrequency(system.domain),
    301,
  );
}

export function rationalFrequencyProbe(system: RationalSystem, region: Region, fraction: number) {
  if (!Number.isFinite(fraction) || fraction < 0 || fraction > 1) {
    throw new Error('Frequency probe position must lie between 0 and 1.');
  }
  const omega = fraction * maximumFrequency(system.domain);
  const value = system.frequency(omega, region);
  return {
    omega,
    value,
    magnitude: value === null ? null : magnitude(value),
    phase: system.phase(omega, region),
    delay: system.groupDelay(omega, region),
  };
}

/** Remove 2π jumps between neighbouring samples so the phase curve is continuous. */
export function unwrapPhase(points: Point[]): Point[] {
  let offset = 0,
    previous: number | null = null;
  return points.map(({ x, y }) => {
    if (!Number.isFinite(y)) {
      previous = null;
      return { x, y };
    }
    if (previous !== null) {
      const step = y + offset - previous;
      offset -= 2 * Math.PI * Math.round(step / (2 * Math.PI));
    }
    previous = y + offset;
    return { x, y: y + offset };
  });
}

/** Frequency grid shared by the magnitude, phase and group-delay plots. */
export function rationalFrequencyMax(domain: Domain): number {
  return maximumFrequency(domain);
}

/** Unwrapped phase in radians on the Fourier grid, or an empty list without a Fourier response. */
export function sampleRationalPhase(system: RationalSystem, region: Region): Point[] {
  if (!region.stable) return [];
  return unwrapPhase(
    sampleFunction(
      (omega) => system.phase(omega, region) ?? NaN,
      'ct',
      0,
      maximumFrequency(system.domain),
      301,
    ),
  );
}

/** Group delay in seconds or samples on the Fourier grid. */
export function sampleRationalDelay(system: RationalSystem, region: Region): Point[] {
  if (!region.stable) return [];
  return sampleFunction(
    (omega) => system.groupDelay(omega, region) ?? NaN,
    'ct',
    0,
    maximumFrequency(system.domain),
    301,
  );
}
