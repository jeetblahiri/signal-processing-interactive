/**
 * Tagged symbols link lesson text to the experiment. Write `[[id:text]]` in a theory
 * string: `text` renders as usual, and hovering it highlights feature `id` in the
 * lesson's plots. Brackets inside `text` must balance, so `[[kernel:h[n − k]]]` works.
 */
export type SymbolPart = { text: string; tag?: string };

const OPEN = /\[\[([a-z][a-z-]*):/y;

export function parseSymbols(text: string): SymbolPart[] {
  const parts: SymbolPart[] = [];
  let plain = '',
    i = 0;
  while (i < text.length) {
    OPEN.lastIndex = i;
    const open = text.startsWith('[[', i) ? OPEN.exec(text) : null;
    const end = open ? closing(text, OPEN.lastIndex) : -1;
    if (!open || end < 0) {
      plain += text[i++];
      continue;
    }
    if (plain) parts.push({ text: plain });
    plain = '';
    parts.push({ tag: open[1], text: text.slice(OPEN.lastIndex, end) });
    i = end + 2;
  }
  if (plain) parts.push({ text: plain });
  return parts;
}

/** Index of the `]]` that closes a tag whose content starts at `from`, or −1. */
function closing(text: string, from: number) {
  let depth = 0;
  for (let i = from; i < text.length; i++) {
    if (text[i] === '[') depth++;
    else if (text[i] === ']') {
      if (depth === 0) return text[i + 1] === ']' ? i : -1;
      depth--;
    }
  }
  return -1;
}

/** The text a reader sees, with every tag removed. Use it for labels and search. */
export const stripSymbols = (text: string) =>
  parseSymbols(text)
    .map((p) => p.text)
    .join('');

export const symbolTags = (text: string) => parseSymbols(text).flatMap((p) => (p.tag ? [p.tag] : []));

/** What each tag highlights, read aloud and shown as a tooltip. */
export const symbolLabels: Record<string, string> = {
  amplitude: 'Peak amplitude A, marked on the waveform',
  period: 'One period T = 1/f, shaded on the waveform',
  phase: 'The time shift that the phase φ produces',
  rms: 'The RMS level A/√2',
  input: 'The input trace in the convolution plots',
  kernel: 'The flipped, shifted kernel',
  product: 'The pointwise product that the sum or integral adds up',
  output: 'The output and the position being computed',
  pole: 'The poles on the complex plane',
  zero: 'The zeros on the complex plane',
  probe: 'The frequency probe on the imaginary axis or unit circle',
  gain: 'The magnitude response',
  impulse: 'The impulse response',
  boundary: 'The stability boundary',
  roc: 'The region of convergence',
  window: 'The analysis window w[n] and the frame it covers',
  spectrogram: 'The spectrogram |X(m, k)|',
};

/** Tags each lesson's experiment can show. Theory text may use only these. */
export const lessonSymbols: Record<string, readonly string[]> = {
  fundamentals: ['amplitude', 'period', 'phase', 'rms'],
  'convolution-ct': ['input', 'kernel', 'product', 'output'],
  'convolution-dt': ['input', 'kernel', 'product', 'output'],
  poles: ['pole', 'zero', 'probe', 'gain', 'impulse', 'boundary'],
  laplace: ['pole', 'roc', 'boundary', 'impulse'],
  ztransform: ['pole', 'roc', 'boundary', 'impulse'],
  equations: ['pole', 'impulse', 'boundary'],
  stft: ['window', 'spectrogram'],
};

export type SinusoidFeatures = {
  /** Time of the reference feature: a rising zero crossing (sine) or a crest (cosine). */
  reference: number;
  /** One full period, starting at the reference. */
  period: [number, number];
  /** From the shifted reference to where it sits with zero phase, t = 0. */
  shift: [number, number];
  peak: number;
  rms: number;
};

/**
 * Where A, T and φ appear on x(t) = A·g(2πft + φ), g = sin or cos, phase in degrees.
 * The phase is wrapped to (−180°, 180°], so the marked shift is the one nearest t = 0.
 */
export function sinusoidFeatures(amplitude: number, frequency: number, phaseDegrees: number) {
  if (!Number.isFinite(amplitude) || !Number.isFinite(phaseDegrees) || !(frequency > 0)) return null;
  const wrapped = phaseDegrees - 360 * Math.ceil((phaseDegrees - 180) / 360);
  const reference = -wrapped / (360 * frequency) || 0;
  const peak = Math.abs(amplitude);
  return {
    reference,
    period: [reference, reference + 1 / frequency],
    shift: [Math.min(reference, 0), Math.max(reference, 0)],
    peak,
    rms: peak / Math.SQRT2,
  } satisfies SinusoidFeatures;
}
