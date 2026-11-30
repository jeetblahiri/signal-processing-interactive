import { compile } from './graph.ts';
import { harmonicComparison } from './comparison-harmonics.ts';
import { analyze } from './analysis.ts';
import { featureCoordinates } from './features.ts';
import { integrateFeatureEnergy, sampleFunction } from './numerical.ts';
import type { SignalNode, Viewport } from './types.ts';

export function measureInterval(nodes: SignalNode[], node: SignalNode, a: number, b: number) {
  if (![a, b].every(Number.isFinite) || (node.domain === 'dt' && ![a, b].every(Number.isSafeInteger))) {
    throw new Error('Cursors require finite coordinates and integer indices for discrete signals.');
  }
  const fn = compile(nodes, node.id),
    first = fn(a),
    second = fn(b);
  const deltaX = b - a,
    deltaY = second - first;
  const low = Math.min(a, b),
    high = Math.max(a, b);
  let energy: number | null = null,
    rms: number | null = null;
  const count = node.domain === 'dt' ? high - low + 1 : undefined;
  if (count === undefined || count <= 16384) {
    if (a === b) {
      energy = node.domain === 'dt' ? first ** 2 : 0;
      rms = node.domain === 'dt' ? Math.abs(first) : null;
    } else {
      const moments = analyze(nodes, node.id, low, high);
      energy = moments.energy;
      rms = moments.rms;
    }
  }
  return {
    a,
    b,
    first,
    second,
    deltaX,
    deltaY,
    secant: deltaX === 0 ? null : deltaY / deltaX,
    energy,
    rms,
    count,
  };
}

/** DT comparisons use the complete record. Every peak carries an actually evaluated coordinate. */
export function compareTraces(nodes: SignalNode[], left: SignalNode, right: SignalNode, view: Viewport) {
  if (left.domain !== right.domain)
    throw new Error('Comparison requires two signals in the same time domain.');
  const ct = left.domain === 'ct',
    min = view.xMin,
    max = view.xMax,
    duration = max - min;
  const fnLeft = compile(nodes, left.id),
    fnRight = left.id === right.id ? fnLeft : compile(nodes, right.id);
  let count = 0,
    peak = 0,
    at = ct ? min : Math.ceil(min),
    finite = true;
  function observe(x: number) {
    const a = fnLeft(x),
      b = left.id === right.id ? a : fnRight(x),
      y = b - a;
    count++;
    if (!Number.isFinite(y)) finite = false;
    if (Math.abs(y) > peak) {
      peak = Math.abs(y);
      at = x;
    }
    return y;
  }
  const values = sampleFunction(observe, left.domain, min, max, view.samples ?? 1025);
  if (!values.length || !finite) return null;
  if (!ct) {
    const power = peak === 0 ? 0 : values.reduce((sum, p) => sum + (p.y / peak) ** 2, 0) / values.length;
    return { rms: peak * Math.sqrt(power), peak, at, count };
  }
  if (left.id === right.id) return { rms: 0, peak, at, count };
  const analytic = harmonicComparison(nodes, left, right, min, max);
  for (const x of analytic?.coordinates ?? []) observe(x);
  if (!finite) return null;
  if (analytic?.rms !== undefined && Number.isFinite(analytic.rms) && (analytic.rms > 0 || peak === 0))
    return { rms: analytic.rms, peak, at, count };
  const features = [
    ...new Set([
      ...featureCoordinates(nodes, left.id, min, max),
      ...featureCoordinates(nodes, right.id, min, max),
    ]),
  ].sort((a, b) => a - b);
  const breaks = [min, ...features, max];
  // One-sided probes capture sharp edges and narrow affine pieces between the regular chart samples.
  for (let i = 0; i < breaks.length; i++) {
    const x = breaks[i];
    observe(x);
    if (i === 0 || x <= breaks[i - 1]) continue;
    const low = breaks[i - 1],
      gap = x - low;
    const inset = Math.min(
      gap / 4,
      Math.max(gap * 1e-9, Number.EPSILON * 4 * Math.max(Math.abs(low), Math.abs(x))),
    );
    observe(low + inset);
    observe(x - inset);
    observe(low + gap / 2);
  }
  if (!finite) return null;
  // Nonuniform partitions help avoid a lock between an unsupported oscillatory graph and a single quadrature grid.
  const split = [
    ...new Set([
      ...features,
      ...[0.137, 0.3819660112501051, 0.673, 0.87654321].map((f) => min + duration * f),
    ]),
  ].sort((a, b) => a - b);
  let scale = peak || 1;
  const integrate = () => integrateFeatureEnergy((x) => observe(x) / scale, min, max, split) / duration;
  let mean = integrate();
  if (!finite) return null;
  if (peak === 0) return { rms: 0, peak, at, count };
  if (!Number.isFinite(mean) || peak / scale > 1e100 || peak / scale < 1e-100) {
    scale = peak;
    mean = integrate();
  }
  const rms = scale * Math.sqrt(mean);
  return finite && Number.isFinite(rms) ? { rms, peak, at, count } : null;
}
