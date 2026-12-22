import type { Domain, Params, Segment, Source } from '../signal-engine/types.ts';
import { factor, num } from './graph.ts';

/**
 * One-line array expressions for every generator, written once for both languages so that
 * Python and MATLAB follow the same conventions as the engine: half-height edges on a
 * continuous rectangle, inclusive discrete edges, x ≥ c for steps and symmetric windows.
 */
export type Dialect = {
  /** Elementwise product of two arrays. */
  times: string;
  /** Elementwise power operator. */
  power: string;
  pi: string;
  fn: (name: 'sin' | 'cos' | 'exp' | 'abs' | 'sign' | 'floor') => string;
  sinc: string;
  mod: (x: string, m: string) => string;
  atLeastZero: (x: string) => string;
  zeros: (v: string) => string;
  ones: (v: string) => string;
  piecewise: (v: string, segments: Segment[]) => string;
  sequence: (v: string, start: number, name: string) => string;
};
/** Helper functions that a program must define for an expression to run. */
export type Helper = 'rect' | 'take' | 'noise' | 'sinc';

const scaled = (a: number, body: string) =>
  a === 1 ? body : a === -1 ? '-' + body : num(a) + ' * ' + body;
/** A condition as numbers: NumPy refuses to subtract or negate boolean arrays. */
const gated = (a: number, condition: string) => num(a) + ' * (' + condition + ')';
const minus = (v: string, c: number) =>
  c === 0 ? v : c < 0 ? '(' + v + ' + ' + num(-c) + ')' : '(' + v + ' - ' + num(c) + ')';

export function sourceExpression(
  source: Source,
  domain: Domain,
  v: string,
  d: Dialect,
  need: (h: Helper) => void,
  /** Name of the sample array that the program defined for a sequence. */
  data = '',
): string {
  const p = source.params as Record<string, number>,
    a = p.amplitude,
    dt = domain === 'dt';
  if (a === 0 && source.generator !== 'twoTone') return d.zeros(v);
  const c = minus(v, p.center ?? 0);
  const phase = (degrees: number) =>
    degrees === 0
      ? ''
      : (degrees < 0 ? ' - ' : ' + ') + num(Math.abs(degrees)) + ' * ' + d.pi + ' / 180';
  const wave = (name: 'sin' | 'cos', f: number, degrees: number, x: string) =>
    d.fn(name) + '(2 * ' + d.pi + ' * ' + factor(f) + ' * ' + x + phase(degrees) + ')';
  const cycle = () => d.mod(c, num(p.period));
  const gaussian = () => d.fn('exp') + '(-0.5 * (' + c + ' / ' + num(p.sigma) + ')' + d.power + '2)';
  switch (source.generator) {
    case 'sine':
      return scaled(a, wave('sin', p.frequency, p.phase, v));
    case 'cosine':
      return scaled(a, wave('cos', p.frequency, p.phase, v));
    case 'constant':
      return scaled(a, d.ones(v));
    case 'parabolic':
      return num(0.5 * a) + ' * ' + d.atLeastZero(c) + d.power + '2';
    case 'signum':
      return scaled(a, d.fn('sign') + '(' + c + ')');
    case 'sinc':
      need('sinc');
      return scaled(a, d.sinc + '(' + c + ' / ' + num(p.width) + ')');
    case 'pulseTrain':
      return gated(a, cycle() + ' < ' + num(p.duty * p.period));
    case 'squareWave':
      return scaled(a, '(2 * (' + cycle() + ' < ' + num(p.duty * p.period) + ') - 1)');
    case 'sawtooth':
      return scaled(a, '(2 * ' + cycle() + ' / ' + num(p.period) + ' - 1)');
    case 'triangleWave':
      return scaled(a, '(1 - 4 * ' + d.fn('abs') + '(' + cycle() + ' / ' + num(p.period) + ' - 0.5))');
    case 'dampedSine': {
      const gate = d.times + '(' + v + ' >= ' + num(p.center) + ')',
        decay = d.fn('exp') + '(' + num(-p.decay) + ' * ' + d.atLeastZero(c) + ')';
      // sin(90°) = 1, so a zero-frequency carrier at 90° is a plain causal exponential.
      return p.frequency === 0 && p.phase === 90
        ? scaled(a, decay + gate)
        : scaled(a, decay + d.times + wave('sin', p.frequency, p.phase, c) + gate);
    }
    case 'twoTone':
      return (
        num(a) +
        ' * ' +
        wave('sin', p.frequency, p.phase, v) +
        ' + ' +
        factor(p.amplitude2) +
        ' * ' +
        wave('sin', p.frequency2, p.phase2, v)
      );
    case 'wavePacket':
      return scaled(a, gaussian() + d.times + wave('cos', p.frequency, p.phase, c));
    case 'gaussian':
      return scaled(a, gaussian());
    case 'hann':
    case 'hamming': {
      const [a0, a1] = source.generator === 'hann' ? ['0.5', '0.5'] : ['0.54', '0.46'];
      if (!dt)
        return scaled(
          a,
          `(${a0} + ${a1} * ${d.fn('cos')}(2 * ${d.pi} * ${c} / ${num(p.width)}))` +
            `${d.times}(${d.fn('abs')}(${c}) <= ${num(p.width / 2)})`,
        );
      const k = minus(v, p.start);
      if (p.length === 1) return gated(a, v + ' == ' + num(p.start));
      return scaled(
        a,
        `(${a0} - ${a1} * ${d.fn('cos')}(2 * ${d.pi} * ${k} / ${num(p.length - 1)}))` +
          `${d.times}(${v} >= ${num(p.start)})${d.times}(${v} < ${num(p.start + p.length)})`,
      );
    }
    case 'uniformNoise':
    case 'gaussianNoise': {
      need('noise');
      const index = dt ? v : d.fn('floor') + '(' + v + ' / ' + num(p.hold) + ')';
      const kind = source.generator === 'gaussianNoise' ? 'gaussian_noise' : 'uniform_noise';
      return scaled(a, kind + '(' + num(p.seed) + ', ' + index + ')');
    }
    case 'exponential':
      return scaled(a, d.fn('exp') + '(' + num(p.rate) + ' * ' + v + ')');
    case 'impulse':
      if (dt) return gated(a, v + ' == ' + num(p.center));
      need('rect');
      return num(a / p.width) + ' * rect(' + c + ', ' + num(p.width) + ')';
    case 'step':
      return gated(a, v + ' >= ' + num(p.center));
    case 'ramp':
      return scaled(a, d.atLeastZero(c));
    case 'rectangle':
      if (dt) return gated(a, d.fn('abs') + '(' + c + ') <= ' + num(p.width / 2));
      need('rect');
      return scaled(a, 'rect(' + c + ', ' + num(p.width) + ')');
    case 'triangle':
      return scaled(a, d.atLeastZero('1 - 2 * ' + d.fn('abs') + '(' + c + ') / ' + num(p.width)));
    case 'chirp':
    case 'quadChirp': {
      const [k, power] = source.generator === 'chirp' ? [p.rate / 2, '2'] : [p.rate, '3'];
      return scaled(
        a,
        `${d.fn('sin')}(2 * ${d.pi} * (${num(p.frequency)} * ${v} + ${factor(k)} * ${v}${d.power}${power}` +
          `${power === '3' ? ' / 3' : ''})${phase(p.phase)})`,
      );
    }
    case 'piecewise':
      return d.piecewise(v, (source.params as Params).segments as Segment[]);
    case 'sequence':
      need('take');
      return d.sequence(v, p.start, data);
  }
}

/** Break a long list of numbers over several lines. */
export function wrapNumbers(values: number[], indent: string, width = 88): string {
  const lines: string[] = [];
  let line = '';
  values.forEach((v, i) => {
    const item = num(v) + (i < values.length - 1 ? ', ' : '');
    if (line && line.length + item.length > width) {
      lines.push(line.trimEnd());
      line = '';
    }
    line += item;
  });
  lines.push(line);
  return lines.join('\n' + indent);
}
