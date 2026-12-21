import { normalizedSinc, sinusoid } from './generators.ts';
import { indexGraph } from './graph.ts';
import type { SignalNode } from './types.ts';

type Harmonic = { dc: number; amplitude: number; frequency: number; phase: number };

/** Follow unary operations on a single CT tone. Phase is in turns, including cosine's quarter turn. */
export function describeHarmonic(nodes: SignalNode[], id: string): Harmonic | undefined {
  const lookup = indexGraph(nodes);
  function describe(key: string): Harmonic | undefined {
    const node = lookup.get(key);
    if (!node || node.domain !== 'ct') return;
    const e = node.expression;
    if (e.kind === 'source') {
      if (
        e.generator !== 'sine' &&
        e.generator !== 'cosine' &&
        !((e.generator === 'chirp' || e.generator === 'quadChirp') && e.params.rate === 0)
      )
        return;
      const p = e.params as Record<string, number>;
      return {
        dc: 0,
        amplitude: p.amplitude,
        frequency: p.frequency,
        phase: p.phase / 360 + (e.generator === 'cosine' ? 0.25 : 0),
      };
    }
    if (e.kind !== 'unary') return;
    const h = describe(e.input);
    if (!h) return;
    switch (e.op) {
      case 'gain':
        return { ...h, dc: h.dc * e.value, amplitude: h.amplitude * e.value };
      case 'offset':
        return { ...h, dc: h.dc + e.value };
      case 'shift':
        return { ...h, phase: ((h.phase % 1) - ((h.frequency * e.value) % 1)) % 1 };
      case 'reverse':
        return { ...h, frequency: -h.frequency };
      case 'scale':
        return { ...h, frequency: h.frequency * e.value };
      case 'even':
        return { ...h, amplitude: h.amplitude * sinusoid(h.phase), phase: 0.25 };
      case 'odd':
        return { ...h, dc: 0, amplitude: h.amplitude * sinusoid(h.phase, true), phase: 0 };
      default:
        return;
    }
  }
  return describe(id);
}

/** Integrate a real tone directly, even when the plotting grid samples only its zero crossings. */
export function harmonicStatistics(
  nodes: SignalNode[],
  id: string,
  min: number,
  max: number,
): { energy: number; peak: number } | undefined {
  const h = describeHarmonic(nodes, id);
  if (!h) return;
  const length = max - min;
  const span = h.frequency * length;
  const start = (((h.frequency * min) % 1) + (h.phase % 1)) % 1;
  const valueAt = (phase: number) => h.dc + h.amplitude * sinusoid(phase);
  if (span === 0 || h.amplitude === 0) {
    const value = h.amplitude === 0 ? h.dc : valueAt(start);
    return { energy: length * value ** 2, peak: Math.abs(value) };
  }
  // Very short arcs can lose their mean square to subtractive cancellation.
  // The regular quadrature is well-conditioned for these slow traces.
  if (Math.abs(span) < 0.125 || !Number.isFinite(span) || !Number.isFinite(start)) return;
  const midpoint = start + ((span / 2) % 1);
  const meanSin = sinusoid(midpoint) * normalizedSinc(span);
  const meanSinSquared = (1 - sinusoid(2 * midpoint, true) * normalizedSinc(2 * span)) / 2;
  const power = h.dc ** 2 + 2 * h.dc * h.amplitude * meanSin + h.amplitude ** 2 * meanSinSquared;
  const end = start + span,
    low = Math.min(start, end),
    high = Math.max(start, end);
  let peak = Math.max(Math.abs(valueAt(start)), Math.abs(valueAt(start + (span % 1))));
  if (Math.ceil(low - 0.25) <= Math.floor(high - 0.25))
    peak = Math.max(peak, Math.abs(h.dc + h.amplitude));
  if (Math.ceil(low - 0.75) <= Math.floor(high - 0.75))
    peak = Math.max(peak, Math.abs(h.dc - h.amplitude));
  return { energy: Math.max(0, power) * length, peak };
}
