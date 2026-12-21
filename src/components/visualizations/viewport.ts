import type { Domain, Point, Viewport } from '../../lib/signal-engine/types.ts';

export const DT_LIMIT = 16_384;

export function checkView(view: Viewport, domain: Domain): string {
  if (![view.xMin, view.xMax, view.yMin, view.yMax].every(Number.isFinite))
    return 'Enter a finite number for each bound.';
  if ([view.xMin, view.xMax, view.yMin, view.yMax].some((n) => Math.abs(n) > 1e12))
    return 'Use axis bounds within ±1 trillion.';
  if (view.xMin >= view.xMax || view.yMin >= view.yMax) return 'Each maximum must exceed its minimum.';
  if (!Number.isFinite(view.xMax - view.xMin) || !Number.isFinite(view.yMax - view.yMin))
    return 'Choose a smaller observation window.';
  if (domain === 'dt') {
    if (!Number.isSafeInteger(Math.ceil(view.xMin)) || !Number.isSafeInteger(Math.floor(view.xMax)))
      return 'Use sample indices within the exact integer range.';
    if (view.xMax - view.xMin > DT_LIMIT - 1)
      return 'The discrete window supports up to 16,384 samples.';
  }
  return '';
}

/** A short scale of evenly spaced, human-readable ticks, stable under panning. */
export function ticks(lo: number, hi: number, target: number, integer = false): number[] {
  const rough = (hi - lo) / target;
  if (!Number.isFinite(rough) || rough <= 0) return [];
  const magnitude = 10 ** Math.floor(Math.log10(rough));
  const ratio = rough / magnitude;
  const coefficient = ratio < 1.5 ? 1 : ratio < 2.3 ? 2 : ratio < 3.5 ? 2.5 : ratio < 7.5 ? 5 : 10;
  const step = Math.max(integer ? 1 : Number.MIN_VALUE, coefficient * magnitude);
  const first = Math.ceil(lo / step - 1e-9) * step;
  const values = Array.from(
    { length: Math.min(32, Math.max(0, Math.floor((hi - first) / step + 1e-9) + 1)) },
    (_, i) => first + i * step,
  );
  return [...new Set(values)];
}

export function readable(n: number, significant = 5): string {
  if (!Number.isFinite(n)) return 'out of range';
  if (n === 0 || Object.is(n, -0)) return '0';
  const magnitude = Math.abs(n);
  const value =
    magnitude < 0.0001 || magnitude >= 1e5
      ? n.toExponential(2)
      : String(Number(n.toPrecision(significant)));
  return value.replace(/-/g, '−');
}

export function zoomView(view: Viewport, factor: number, anchorX = 0.5, anchorY = 0.5): Viewport {
  const dx = (view.xMax - view.xMin) * (1 - factor);
  const dy = (view.yMax - view.yMin) * (1 - factor);
  return {
    ...view,
    xMin: view.xMin + dx * anchorX,
    xMax: view.xMax - dx * (1 - anchorX),
    yMin: view.yMin + dy * anchorY,
    yMax: view.yMax - dy * (1 - anchorY),
  };
}

export function translate(view: Viewport, dx: number, dy: number): Viewport {
  return {
    ...view,
    xMin: view.xMin + dx,
    xMax: view.xMax + dx,
    yMin: view.yMin + dy,
    yMax: view.yMax + dy,
  };
}

/** Fit finite, currently visible samples. DT includes the zero baseline of each stem. */
export function fitAmplitudeToTraces(
  view: Viewport,
  traces: ReadonlyArray<ReadonlyArray<Point>>,
  domain: Domain,
): { view: Viewport; error?: never } | { error: string; view?: never } {
  let lo = Infinity,
    hi = -Infinity;
  for (const trace of traces)
    for (const point of trace) {
      if (
        !Number.isFinite(point.x) ||
        point.x < view.xMin ||
        point.x > view.xMax ||
        !Number.isFinite(point.y)
      )
        continue;
      lo = Math.min(lo, point.y);
      hi = Math.max(hi, point.y);
    }
  if (lo === Infinity) return { error: 'No finite samples are visible in this observation window.' };
  const limit = 1e12;
  if (lo < -limit || hi > limit)
    return { error: 'The trace exceeds the amplitude-axis limit of ±10¹². Scale the signal to fit it.' };
  if (domain === 'dt') {
    lo = Math.min(lo, 0);
    hi = Math.max(hi, 0);
  }
  const span = hi - lo;
  const margin = span > 0 ? Math.max(Number.MIN_VALUE, span * 0.08) : Math.max(0.1, Math.abs(lo) * 0.08);
  return { view: { ...view, yMin: Math.max(-limit, lo - margin), yMax: Math.min(limit, hi + margin) } };
}

export function nextCursor(
  view: Viewport,
  domain: Domain,
  current: number | null,
  direction: 1 | -1,
): number | null {
  const dt = domain === 'dt',
    first = dt ? Math.ceil(view.xMin) : view.xMin,
    last = dt ? Math.floor(view.xMax) : view.xMax;
  if (first > last) return null;
  if (current === null || current < first || current > last) return direction === 1 ? first : last;
  const step = dt ? 1 : (last - first) / 100;
  const candidate = dt ? Math.round(current) + direction : current + direction * step;
  if (candidate === current) return direction === 1 ? last : first;
  return Math.max(first, Math.min(last, candidate));
}

/** Index of the entry of an ascending list that lies nearest to x. Ties go to the lower index. */
export function nearestIndex(sorted: ArrayLike<number>, x: number): number {
  if (!sorted.length || !Number.isFinite(x)) return -1;
  let lo = 0,
    hi = sorted.length - 1;
  while (lo < hi) {
    const mid = (lo + hi) >>> 1;
    if (sorted[mid] < x) lo = mid + 1;
    else hi = mid;
  }
  return lo > 0 && Math.abs(sorted[lo - 1] - x) <= Math.abs(sorted[lo] - x) ? lo - 1 : lo;
}

/**
 * Place a cursor shared from another plot on this plot's axis. Discrete axes snap to
 * the nearest integer. A cursor outside [lo, hi] is not drawn.
 */
export function linkedCoordinate(
  x: number | null | undefined,
  lo: number,
  hi: number,
  integer = false,
): number | null {
  if (x === null || x === undefined || !Number.isFinite(x)) return null;
  const value = integer ? Math.round(x) : x;
  return value >= lo && value <= hi ? value : null;
}

/** Nearest bin of a uniform frequency grid with `count` bins spaced by `spacing`. */
export function nearestBin(frequency: number, spacing: number, count: number): number {
  if (!Number.isFinite(frequency) || !(spacing > 0) || count < 1) return 0;
  return Math.max(0, Math.min(count - 1, Math.round(frequency / spacing)));
}
