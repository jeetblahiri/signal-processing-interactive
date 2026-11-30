import { indexGraph } from './graph.ts';
import type { Segment, SignalNode } from './types.ts';

/** Map breakpoints and narrow peaks through affine time operations into observation coordinates. */
export function featureCoordinates(
  nodes: SignalNode[],
  id: string,
  min: number,
  max: number,
  nesting = 0,
): number[] {
  const byId = indexGraph(nodes);
  const locations = new Set<number>();
  function walk(key: string, scale: number, offset: number) {
    const node = byId.get(key);
    if (!node || node.domain === 'dt' || locations.size >= 8192) return;
    const e = node.expression;
    const addMapped = (value: number) => {
      const t = (value - offset) / scale;
      if (t >= min && t <= max && locations.size < 8192) locations.add(t);
    };
    if (e.kind === 'binary') {
      if (e.op === 'convolve') {
        const w = e.window!,
          step = (w.max - w.min) / w.cells;
        for (let i = 0; i <= 2 * w.cells; i++) addMapped(2 * w.min + i * step);
        return;
      }
      walk(e.left, scale, offset);
      if (e.left !== e.right) walk(e.right, scale, offset);
    } else if (e.kind === 'unary') {
      switch (e.op) {
        case 'periodize': {
          const origin = e.origin ?? 0,
            period = e.value,
            ends = [min * scale + offset, max * scale + offset];
          const first = Math.floor((Math.min(...ends) - origin) / period),
            last = Math.floor((Math.max(...ends) - origin) / period);
          if (!Number.isSafeInteger(first) || !Number.isSafeInteger(last) || last - first > 512) return;
          const features =
            nesting < 3 ? featureCoordinates(nodes, e.input, origin, origin + period, nesting + 1) : [];
          for (let k = first; k <= last && locations.size < 8192; k++) {
            addMapped(origin + k * period);
            for (const feature of features) {
              if (locations.size >= 8192) break;
              addMapped(feature + k * period);
            }
          }
          return;
        }
        case 'integral': {
          const w = e.window!,
            step = (w.max - w.min) / w.cells;
          for (let i = 0; i <= w.cells; i++) addMapped(w.min + i * step);
          return;
        }
        case 'derivative':
          walk(e.input, scale, offset + e.value);
          walk(e.input, scale, offset - e.value);
          break;
        case 'scale':
          walk(e.input, e.value * scale, e.value * offset);
          break;
        case 'shift':
          walk(e.input, scale, offset - e.value);
          break;
        case 'reverse':
          walk(e.input, -scale, -offset);
          break;
        case 'even':
        case 'odd':
          walk(e.input, scale, offset);
          walk(e.input, -scale, -offset);
          break;
        default:
          walk(e.input, scale, offset);
      }
    } else {
      const add = (location: number) => {
        const mapped = (location - offset) / scale;
        if (mapped >= min && mapped <= max) locations.add(mapped);
      };
      const p = e.params as Record<string, number>;
      const grid = (start: number, step: number) => {
        // Bound feature extraction for windows spanning billions of periods.
        const ends = [scale * min + offset, scale * max + offset];
        const first = Math.ceil((Math.min(...ends) - start) / step);
        const last = Math.floor((Math.max(...ends) - start) / step);
        if (!Number.isSafeInteger(first) || !Number.isSafeInteger(last) || last - first > 2048) return;
        for (let k = first; k <= last && locations.size < 8192; k++) add(start + k * step);
      };
      switch (e.generator) {
        case 'parabolic':
        case 'signum':
          add(p.center);
          break;
        case 'sinc':
          add(p.center);
          grid(p.center, p.width / 2);
          break;
        case 'sawtooth':
          grid(p.center, p.period);
          break;
        case 'triangleWave':
          grid(p.center, p.period / 2);
          break;
        case 'twoTone':
          if (p.frequency !== 0) grid(-p.phase / (360 * p.frequency), 1 / (4 * Math.abs(p.frequency)));
          if (p.frequency2 !== 0)
            grid(-p.phase2 / (360 * p.frequency2), 1 / (4 * Math.abs(p.frequency2)));
          break;
        case 'dampedSine':
          if (p.frequency !== 0)
            grid(p.center - p.phase / (360 * p.frequency), 1 / (4 * Math.abs(p.frequency)));
          add(p.center);
          if (p.decay > 0)
            for (const factor of [0.25, 0.5, 1, 2, 4, 8, 16, 32]) add(p.center + factor / p.decay);
          break;
        case 'squareWave':
        case 'pulseTrain':
          if (p.duty > 0 && p.duty < 1) {
            grid(p.center, p.period);
            grid(p.center + p.period * p.duty, p.period);
          }
          break;
        case 'uniformNoise':
        case 'gaussianNoise':
          grid(0, p.hold);
          break;
        case 'step':
        case 'ramp':
          add(p.center);
          break;
        case 'hann':
        case 'hamming':
        case 'impulse':
        case 'rectangle':
        case 'triangle':
          add(p.center);
          add(p.center - p.width / 2);
          add(p.center + p.width / 2);
          break;
        case 'wavePacket':
        case 'gaussian':
          for (const factor of [-10, -6, -4, -3, -2, -1, -0.5, 0, 0.5, 1, 2, 3, 4, 6, 10])
            add(p.center + factor * p.sigma);
          break;
        case 'piecewise':
          for (const segment of e.params.segments as Segment[]) {
            add(segment.start);
            add(segment.end);
          }
          break;
      }
    }
  }
  walk(id, 1, 0);
  return [...locations].sort((a, b) => a - b);
}
