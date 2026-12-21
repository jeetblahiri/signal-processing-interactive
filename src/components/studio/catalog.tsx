import { advancedNames } from '../../lib/signal-engine/advanced.ts';
import type { Domain, Generator, SignalNode, UnaryOp, BinaryOp } from '../../lib/signal-engine/types';

export const catalog: { id: Generator; label: string; path: string }[] = [
  { id: 'sine', label: 'Sine', path: 'M2 16 C7 16 7 4 13 4 S20 27 27 27 S34 15 39 15' },
  { id: 'cosine', label: 'Cosine', path: 'M2 6 C8 6 8 26 16 26 S25 5 32 5 Q36 5 39 13' },
  { id: 'exponential', label: 'Exponential', path: 'M3 26 C13 26 19 25 24 21 S33 10 38 3' },
  { id: 'step', label: 'Step', path: 'M2 24 H19 V7 H39' },
  { id: 'impulse', label: 'Impulse', path: 'M2 25 H20 V4 M15 10 L20 4 L25 10 M20 25 H39' },
  { id: 'ramp', label: 'Ramp', path: 'M2 25 H12 L37 5' },
  { id: 'rectangle', label: 'Rectangular', path: 'M2 25 H10 V7 H31 V25 H39' },
  { id: 'triangle', label: 'Triangular', path: 'M2 25 H7 L20 5 L33 25 H39' },
  { id: 'gaussian', label: 'Gaussian', path: 'M2 25 C13 25 12 5 20 5 S28 25 39 25' },
  { id: 'chirp', label: 'Chirp', path: 'M2 16 Q10 -5 16 16 T25 16 T31 16 T36 16 T40 16' },
  {
    id: 'quadChirp',
    label: 'Quadratic chirp',
    path: 'M2 16 Q9 -7 15 16 T25 16 T31 16 T35 16 T38 16 T40 16',
  },
  { id: 'piecewise', label: 'Piecewise', path: 'M2 24 H11 M12 17 L22 6 M24 22 H38' },
  { id: 'sequence', label: 'Sequence', path: 'M6 25 V15 M14 25 V6 M22 25 V12 M30 25 V19 M38 25 V9' },
  { id: 'constant', label: 'Constant', path: 'M2 12 H39' },
  { id: 'parabolic', label: 'Parabolic ramp', path: 'M2 26 H12 Q28 26 39 3' },
  { id: 'signum', label: 'Signum', path: 'M2 24 H19 M22 7 H39 M19 16 h2' },
  {
    id: 'sinc',
    label: 'Sinc',
    path: 'M2 20 Q5 14 8 20 T14 20 C17 18 17 5 21 5 S25 17 28 20 Q31 25 34 20 T40 20',
  },
  { id: 'pulseTrain', label: 'Pulse train', path: 'M2 25 H5 V8 H12 V25 H19 V8 H26 V25 H33 V8 H40' },
  {
    id: 'uniformNoise',
    label: 'Uniform noise',
    path: 'M2 16 H6 V9 H10 V21 H14 V10 H18 V24 H22 V14 H26 V6 H30 V20 H34 V13 H40',
  },
  {
    id: 'gaussianNoise',
    label: 'Gaussian noise',
    path: 'M2 16 H6 V15 H10 V20 H14 V14 H18 V4 H22 V17 H26 V23 H30 V13 H34 V17 H40',
  },
  { id: 'squareWave', label: 'Square wave', path: 'M2 8 H10 V25 H19 V8 H28 V25 H37 V8 H40' },
  { id: 'sawtooth', label: 'Sawtooth', path: 'M2 25 L13 6 V25 L25 6 V25 L37 6 V25 H40' },
  { id: 'triangleWave', label: 'Triangle wave', path: 'M1 25 L10 5 L19 25 L28 5 L37 25 L41 16' },
  {
    id: 'dampedSine',
    label: 'Damped sine',
    path: 'M1 17 H5 C7 -4 11 0 14 17 S18 29 21 17 S25 8 28 17 S32 22 35 17 S38 13 41 17',
  },
  {
    id: 'twoTone',
    label: 'Two-tone',
    path: 'M1 16 Q4 13 7 16 T13 16 Q16 1 19 16 T25 16 Q28 -2 31 16 T37 16 Q39 13 41 16',
  },
  {
    id: 'wavePacket',
    label: 'Wave packet',
    path: 'M1 16 Q4 17 7 16 Q9 12 11 16 T15 16 Q18 -5 20 16 T25 16 Q28 4 30 16 T35 16 Q38 14 41 16',
  },
  { id: 'hann', label: 'Hann window', path: 'M2 25 H5 C12 25 14 5 21 5 S30 25 37 25 H40' },
  { id: 'hamming', label: 'Hamming window', path: 'M2 25 H5 V22 C12 22 14 5 21 5 S30 22 37 22 V25 H40' },
];
export const generatorLabel = (g: Generator) => catalog.find((v) => v.id === g)!.label;
export const opLabels: Record<UnaryOp | BinaryOp, string> = {
  ...advancedNames,
  gain: 'Amplitude scaling',
  offset: 'Amplitude offset',
  shift: 'Time shift',
  reverse: 'Time reversal',
  scale: 'Time scaling',
  expand: 'Zero-insert expansion',
  even: 'Even component',
  odd: 'Odd component',
  add: 'Addition',
  subtract: 'Subtraction',
  multiply: 'Multiplication',
};
export const operationLabel = (op: UnaryOp | BinaryOp, domain: Domain) =>
  op === 'scale' && domain === 'dt' ? 'Decimation / reversal' : opLabels[op];
export function nodeType(n: SignalNode) {
  return n.expression.kind === 'source'
    ? generatorLabel(n.expression.generator)
    : operationLabel(n.expression.op, n.domain);
}
export function WaveGlyph({ generator, className = '' }: { generator: Generator; className?: string }) {
  const item = catalog.find((x) => x.id === generator)!;
  return (
    <svg className={className} viewBox="0 0 42 32" fill="none" aria-hidden="true">
      <path
        d="M1 25.5H41"
        stroke="currentColor"
        strokeOpacity=".22"
        strokeWidth=".75"
        strokeDasharray="1.5 2"
      />
      <path
        d={item.path}
        stroke="currentColor"
        strokeWidth="1.9"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}
