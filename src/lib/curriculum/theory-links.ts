import type { BinaryOp, Domain, Generator, SignalNode, UnaryOp } from '../signal-engine/types.ts';
import { theory } from './theory.ts';

/**
 * "Learn the math": the exact lesson concept behind each Studio view, tool, generator and
 * operation. A test checks that every concept named here exists.
 */
export type TheoryRef = { lesson: string; concept: string };
const ref = (lesson: string, concept: string): TheoryRef => ({ lesson, concept });

const sinusoid = {
  ct: ref('fundamentals', 'Period and frequency'),
  dt: ref('representations', 'Discrete frequency lives on a circle'),
};
const impulses = {
  ct: ref('convolution-ct', 'From impulses to convolution'),
  dt: ref('convolution-dt', 'The sum'),
};
const readArgument = ref('transformations', 'Read the argument');
const causality = ref('systems', 'Causality, memory, stability, invertibility');
const harmonics = ref('series', 'Harmonics');
const growth = {
  ct: ref('equations', 'The continuous-time counterpart'),
  dt: ref('equations', 'Recursion is memory'),
};

type ByDomain = TheoryRef | Record<Domain, TheoryRef>;
const pick = (r: ByDomain, domain: Domain): TheoryRef => ('lesson' in r ? r : r[domain]);

export const generatorTheory: Record<Generator, ByDomain> = {
  sine: sinusoid,
  cosine: sinusoid,
  constant: ref('ctft', 'DC is the area'),
  exponential: growth,
  impulse: impulses,
  step: causality,
  ramp: readArgument,
  parabolic: readArgument,
  signum: ref('classification', 'Even and odd parts'),
  rectangle: ref('ctft', 'Time–frequency duality'),
  triangle: ref('convolution-ct', 'Support and smoothing'),
  sinc: ref('sampling', 'Reconstruction'),
  gaussian: ref('ctft', 'Time–frequency duality'),
  pulseTrain: harmonics,
  squareWave: ref('series', 'Shape lives in the coefficients'),
  sawtooth: ref('series', 'Shape lives in the coefficients'),
  triangleWave: ref('series', 'Shape lives in the coefficients'),
  dampedSine: ref('poles', 'Poles set the natural response'),
  twoTone: ref('stft', 'Two tones or one beating tone'),
  wavePacket: ref('stft', 'The resolution trade-off'),
  chirp: ref('stft', 'Frames and hops'),
  quadChirp: ref('stft', 'Frames and hops'),
  hann: ref('stft', 'Window shape and dynamic range'),
  hamming: ref('stft', 'Window shape and dynamic range'),
  uniformNoise: ref('classification', 'Energy signals and power signals'),
  gaussianNoise: ref('classification', 'Energy signals and power signals'),
  piecewise: readArgument,
  sequence: ref('representations', 'Indices, not seconds'),
};

export const operationTheory: Record<UnaryOp | BinaryOp, ByDomain> = {
  gain: ref('transformations', 'Amplitude operations also have an order'),
  offset: ref('transformations', 'Amplitude operations also have an order'),
  shift: readArgument,
  reverse: readArgument,
  scale: {
    ct: ref('transformations', 'Order matters'),
    dt: ref('transformations', 'Discrete scaling removes or inserts samples'),
  },
  expand: ref('transformations', 'Discrete scaling removes or inserts samples'),
  even: ref('classification', 'Even and odd parts'),
  odd: ref('classification', 'Even and odd parts'),
  derivative: growth,
  difference: growth,
  integral: ref('convolution-ct', 'From impulses to convolution'),
  accumulate: growth,
  periodize: harmonics,
  add: ref('systems', 'Linearity means superposition'),
  subtract: ref('systems', 'Linearity means superposition'),
  multiply: ref('modulation', 'Product to sum'),
  convolve: {
    ct: ref('convolution-ct', 'Flip, slide, multiply, integrate'),
    dt: ref('convolution-dt', 'The sum'),
  },
};

/** The concept behind the selected signal: its generator or the operation that made it. */
export function signalTheory(node: SignalNode): TheoryRef {
  const e = node.expression;
  return pick(e.kind === 'source' ? generatorTheory[e.generator] : operationTheory[e.op], node.domain);
}

/** The concept behind a Studio view and its active tool. */
export function monitorTheory(monitor: string, tool: string, domain: Domain): TheoryRef {
  if (monitor === 'frequency')
    return tool === 'spectrogram' ? ref('stft', 'Frames and hops') : ref('dft', 'Bins');
  if (monitor === 'chain') return ref('transformations', 'Order matters');
  if (monitor === 'convolution') return pick(operationTheory.convolve, domain);
  if (monitor === 'sampling') return ref('sampling', 'Folding');
  if (tool === 'measure') return ref('classification', 'Energy signals and power signals');
  if (tool === 'trace') return ref('systems', 'Time invariance');
  return domain === 'dt' ? ref('representations', 'Indices, not seconds') : sinusoid.ct;
}

/** The element id of a concept on its lesson page. */
export const conceptAnchor = (index: number) => 'concept-' + index;
export function findConcept(r: TheoryRef): number {
  return theory[r.lesson]?.concepts.findIndex((c) => c.title === r.concept) ?? -1;
}
