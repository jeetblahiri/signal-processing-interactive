import type { Point, SignalNode } from './types.ts';
import { compile } from './graph.ts';
import { featureCoordinates } from './features.ts';
import { sampleFunction } from './numerical.ts';

/** Continuous plots include one-sided values at transitions. CSV sampling stays on its uniform grid. */
export function sampleForPlot(
  nodes: SignalNode[],
  id: string,
  min: number,
  max: number,
  count = 1025,
): Point[] {
  const domain = nodes.find((node) => node.id === id)?.domain;
  if (!domain) throw new Error('Select an existing signal to plot.');
  const fn = compile(nodes, id);
  const base = sampleFunction(fn, domain, min, max, count);
  if (domain === 'dt') return base;
  const features = featureCoordinates(nodes, id, min, max);
  if (!features.length) return base;
  const extra = new Set<number>();
  const spacing = (max - min) / (count - 1);
  for (let i = 0; i < features.length; i++) {
    const x = features[i];
    const before = Math.min(spacing / 1024, (x - (features[i - 1] ?? min)) / 4);
    const after = Math.min(spacing / 1024, ((features[i + 1] ?? max) - x) / 4);
    extra.add(x - before);
    extra.add(x);
    extra.add(x + after);
  }
  const coordinates = new Set([...base.map((p) => p.x), ...extra]);
  return [...coordinates].sort((a, b) => a - b).map((x) => ({ x, y: fn(x) }));
}
