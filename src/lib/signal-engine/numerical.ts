import type { Domain, Point, SignalNode } from './types.ts';
import type { Evaluator } from './generators.ts';
import { compile } from './graph.ts';

export function validateWindow(min: number, max: number, domain: Domain): void {
  if (!Number.isFinite(min) || !Number.isFinite(max) || !Number.isFinite(max - min) || max <= min) {
    throw new Error('The observation window requires two finite, increasing bounds.');
  }
  if (
    domain === 'dt' &&
    (!Number.isSafeInteger(Math.ceil(min)) ||
      !Number.isSafeInteger(Math.floor(max)) ||
      Math.floor(max) - Math.ceil(min) + 1 > 16384)
  )
    throw new Error('Choose a discrete observation window of up to 16,384 samples.');
}

export function sampleFunction(
  fn: Evaluator,
  domain: Domain,
  min: number,
  max: number,
  count: number,
): Point[] {
  validateWindow(min, max, domain);
  if (domain === 'dt') {
    const start = Math.ceil(min),
      length = Math.floor(max) - start + 1;
    return Array.from({ length }, (_, i) => ({ x: start + i, y: fn(start + i) }));
  }
  if (!Number.isSafeInteger(count) || count < 2 || count > 65536)
    throw new Error('Select between 2 and 65,536 continuous plot samples.');
  return Array.from({ length: count }, (_, i) => {
    const x = i === count - 1 ? max : min + (i / (count - 1)) * (max - min);
    return { x, y: fn(x) };
  });
}

export function sample(
  nodes: SignalNode[],
  id: string,
  xMin: number,
  xMax: number,
  count = 1025,
): Point[] {
  const node = nodes.find((n) => n.id === id);
  if (!node) throw new Error('Select an existing signal to sample.');
  return sampleFunction(compile(nodes, id), node.domain, xMin, xMax, count);
}

/** Compensated summation delays loss of small contributions to positive energy sums. */
export function sumSquares(points: Point[], trapezoidal: boolean): number {
  let total = 0,
    correction = 0;
  for (let i = 0; i < points.length; i++) {
    const square = points[i].y ** 2;
    const weight = trapezoidal && (i === 0 || i === points.length - 1) ? 0.5 : 1;
    if (!Number.isFinite(square)) return square;
    const adjusted = weight * square - correction;
    const next = total + adjusted;
    if (!Number.isFinite(next)) return next;
    correction = next - total - adjusted;
    total = next;
  }
  return total;
}

/** Two-node Gaussian quadrature on each open subinterval avoids weighting arbitrary values at a jump. */
export function integrateFeatureEnergy(
  fn: Evaluator,
  min: number,
  max: number,
  features: number[],
): number {
  const boundaries = [min, ...features, max];
  let total = 0,
    correction = 0;
  for (let i = 1; i < boundaries.length; i++) {
    const low = boundaries[i - 1],
      high = boundaries[i];
    if (high <= low) continue;
    const panels = Math.max(4, Math.ceil(((high - low) / (max - min)) * 2048));
    const width = (high - low) / panels;
    for (let j = 0; j < panels; j++) {
      const middle = low + (j + 0.5) * width;
      const delta = width / (2 * Math.sqrt(3));
      const left = fn(middle - delta),
        right = fn(middle + delta);
      const contribution = (left ** 2 / 2 + right ** 2 / 2) * width;
      if (!Number.isFinite(contribution)) return contribution;
      const adjusted = contribution - correction;
      const next = total + adjusted;
      if (!Number.isFinite(next)) return next;
      correction = next - total - adjusted;
      total = next;
    }
  }
  return total;
}
