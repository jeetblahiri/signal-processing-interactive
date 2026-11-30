import type { Point, Domain } from './types.ts';
import type { Evaluator } from './generators.ts';

export type PairReading = { at: number; positive: number; negative: number };
export type ParityEvidence = {
  tested: number;
  finite: number;
  maxMagnitude: number;
  tolerance: number;
  peak: number;
  representative: PairReading | null;
  even: PairReading | null;
  odd: PairReading | null;
  evenResidual: number;
  oddResidual: number;
  negativeCount: number;
  negativeMin: number | null;
  negativeMax: number | null;
  negativeWitness: Point | null;
};
export type EnergyMethod = 'tone' | 'twoTone' | 'dampedSine' | 'gauss' | 'trapezoid' | 'sum';
export type WindowEvidence = {
  domain: Domain;
  min: number;
  max: number;
  denominator: number;
  method: EnergyMethod;
  energyEvaluations: number;
  baseCount: number;
  energyFeatures: number;
  sourceSupportRule: string | null;
  parityConstruction: 'even' | 'odd' | null;
  pairs: ParityEvidence;
};

/** Evaluate each coordinate and its reflection, retaining finite counterexamples even if another pair overflows. */
export function inspectPairs(points: Point[], fn: Evaluator): ParityEvidence {
  let finite = 0,
    peak = points.length ? 0 : NaN,
    maxMagnitude = 0,
    evenResidual = 0,
    oddResidual = 0,
    representativeScale = -1;
  let even: PairReading | null = null,
    odd: PairReading | null = null,
    representative: PairReading | null = null;
  let negativeWitness: Point | null = null,
    negativeCount = 0,
    negativeMin: number | null = null,
    negativeMax: number | null = null;
  for (const { x, y } of points) {
    peak = Math.max(peak, Math.abs(y));
    const reflected = fn(-x),
      at = Math.abs(x),
      positive = x >= 0 ? y : reflected,
      negative = x >= 0 ? reflected : y;
    if (at !== 0) {
      negativeCount++;
      const n = -at;
      negativeMin = negativeMin === null ? n : Math.min(negativeMin, n);
      negativeMax = negativeMax === null ? n : Math.max(negativeMax, n);
      if (
        Number.isFinite(negative) &&
        negative !== 0 &&
        (!negativeWitness || Math.abs(negative) > Math.abs(negativeWitness.y))
      )
        negativeWitness = { x: n, y: negative };
    }
    if (Number.isFinite(positive)) maxMagnitude = Math.max(maxMagnitude, Math.abs(positive));
    if (Number.isFinite(negative)) maxMagnitude = Math.max(maxMagnitude, Math.abs(negative));
    if (!Number.isFinite(positive) || !Number.isFinite(negative)) continue;
    finite++;
    const scale = Math.max(Math.abs(positive), Math.abs(negative));
    if (
      scale > representativeScale ||
      (scale === representativeScale && at > 0 && representative?.at === 0)
    ) {
      representative = { at, positive, negative };
      representativeScale = scale;
    }
    const diff = Math.abs(positive - negative),
      sum = Math.abs(positive + negative);
    if (even === null || diff > evenResidual) {
      evenResidual = diff;
      even = { at, positive, negative };
    }
    if (odd === null || sum > oddResidual) {
      oddResidual = sum;
      odd = { at, positive, negative };
    }
  }
  return {
    tested: points.length,
    finite,
    peak,
    maxMagnitude,
    tolerance: 1e-8 * maxMagnitude,
    representative,
    even,
    odd,
    evenResidual,
    oddResidual,
    negativeCount,
    negativeMin,
    negativeMax,
    negativeWitness,
  };
}
