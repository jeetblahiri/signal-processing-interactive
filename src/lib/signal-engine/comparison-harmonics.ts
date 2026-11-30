import { normalizedSinc, sinusoid, twoToneComponents } from './generators.ts';
import { describeHarmonic } from './harmonics.ts';
import type { SignalNode } from './types.ts';

type Line = { frequency: number; sine: number; cosine: number };
const constant = (value: number): Line => ({ frequency: 0, sine: 0, cosine: value });

/** Resolve supported real CT tone sums to a shared sine/cosine basis before subtracting. */
function toneLines(nodes: SignalNode[], node: SignalNode): Line[] | undefined {
  const h = describeHarmonic(nodes, node.id);
  if (h) {
    const f = Math.abs(h.frequency);
    const sign = Math.sign(h.frequency);
    return [
      constant(h.dc),
      {
        frequency: f,
        sine: sign * h.amplitude * sinusoid(h.phase, true),
        cosine: h.amplitude * sinusoid(h.phase),
      },
    ];
  }
  const e = node.expression;
  if (e.kind === 'source') {
    if (e.generator === 'constant') return [constant(e.params.amplitude as number)];
    if (e.generator === 'twoTone') return twoToneComponents(e.params, 'ct');
    return;
  }
  if (e.kind === 'binary' && (e.op === 'add' || e.op === 'subtract')) {
    const a = nodes.find((n) => n.id === e.left),
      b = nodes.find((n) => n.id === e.right);
    if (!a || !b) return;
    const l = toneLines(nodes, a),
      r = toneLines(nodes, b);
    if (!l || !r) return;
    const sign = e.op === 'add' ? 1 : -1;
    return [...l, ...r.map((line) => ({ ...line, sine: sign * line.sine, cosine: sign * line.cosine }))];
  }
}

/** Midpoint-centered sine/cosine product integrals give finite-window RMS without sampling the carrier. */
export function harmonicComparison(
  nodes: SignalNode[],
  left: SignalNode,
  right: SignalNode,
  min: number,
  max: number,
) {
  const a = toneLines(nodes, left),
    b = toneLines(nodes, right);
  if (!a || !b) return;
  const grouped = new Map<number, Line>();
  function accumulate(lines: Line[], sign: number) {
    for (const line of lines) {
      const prior = grouped.get(line.frequency) ?? { frequency: line.frequency, sine: 0, cosine: 0 };
      prior.sine += line.sine * sign;
      prior.cosine += line.cosine * sign;
      grouped.set(line.frequency, prior);
    }
  }
  accumulate(a, -1);
  accumulate(b, 1);
  const lines = [...grouped.values()].filter((line) => line.sine !== 0 || line.cosine !== 0);
  const duration = max - min,
    mid = min + duration / 2;
  const coordinates: number[] = [];
  const scale = lines.reduce((s, line) => Math.max(s, Math.abs(line.cosine), Math.abs(line.sine)), 0);
  if (scale === 0) return { rms: 0, coordinates };
  if (!Number.isFinite(scale)) return;
  const centered = lines.map((line) => {
    const f = line.frequency,
      phase = ((f * min) % 1) + (((f * duration) / 2) % 1);
    const cos = sinusoid(phase, true),
      sin = sinusoid(phase);
    const c = line.cosine / scale,
      s = line.sine / scale;
    if (f > 0) {
      const peakPhase = Math.atan2(s, c) / (2 * Math.PI);
      // Probe true graph evaluations near both extrema, from both ends and the window center.
      for (const origin of [min, mid, max])
        for (const polarity of [0, 0.5]) {
          const delta = peakPhase + polarity - ((f * origin) % 1);
          const forward = delta - Math.floor(delta);
          for (const turn of [forward, forward - 1]) {
            const t = origin + turn / f;
            if (t >= min && t <= max) coordinates.push(t);
          }
        }
    }
    return { frequency: f, cosine: c * cos + s * sin, sine: s * cos - c * sin };
  });
  let sum = 0,
    correction = 0,
    absolute = 0;
  for (let i = 0; i < centered.length; i++)
    for (let j = 0; j <= i; j++) {
      const u = centered[i],
        v = centered[j];
      const d = normalizedSinc((u.frequency - v.frequency) * duration);
      const p = normalizedSinc((u.frequency + v.frequency) * duration);
      const weight = i === j ? 0.5 : 1;
      const cc = u.cosine * v.cosine * weight,
        ss = u.sine * v.sine * weight;
      // Keep all terms in the cancellation bound, including cancellation inside the diagonal kernel.
      absolute += (Math.abs(cc) + Math.abs(ss)) * (Math.abs(d) + Math.abs(p));
      const term = cc * (d + p) + ss * (d - p);
      const adjusted = term - correction,
        next = sum + adjusted;
      correction = next - sum - adjusted;
      sum = next;
    }
  // Near-cancelling or very short arcs are better integrated by evaluating the graph difference directly.
  const rms =
    Number.isFinite(sum) && sum > 256 * Number.EPSILON * absolute ? scale * Math.sqrt(sum) : undefined;
  return { rms, coordinates };
}
