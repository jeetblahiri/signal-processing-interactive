import type { Domain, Segment, SignalNode, Source } from './types.ts';

const num = (v: number) => String(Object.is(v, -0) ? 0 : v).replace(/-/g, '−');
const signed = (v: number) => (v < 0 ? ' − ' + num(-v) : ' + ' + num(v));
function coeff(v: number, expr: string) {
  if (v === 0) return '0';
  return v === 1 ? expr : v === -1 ? '−' + expr : num(v) + ' · ' + expr;
}
function shifted(variable: string, center: number) {
  return center === 0 ? variable : variable + signed(-center);
}
function signalCall(symbol: string, domain: Domain, arg: string) {
  return domain === 'ct' ? symbol + '(' + arg + ')' : symbol + '[' + arg + ']';
}
function phaseTerm(degrees: number) {
  if (degrees === 0) return '';
  return (degrees < 0 ? ' − ' : ' + ') + num(Math.abs(degrees)) + 'π/180';
}

function sourceEquation(source: Source, domain: Domain, v: string): string {
  const p = source.params as Record<string, number>;
  const center = shifted(v, p.center);
  const a = p.amplitude;
  const linear = '2π · ' + coeff(p.frequency, v);
  const cycle = () => '((' + center + ') mod ' + num(p.period) + ')/' + num(p.period);
  const angle = (frequency: number, phase: number, coordinate: string) =>
    '2π · ' + coeff(frequency, coordinate) + phaseTerm(phase);
  switch (source.generator) {
    case 'squareWave':
      return coeff(a, '(2𝟙{' + cycle() + ' < ' + num(p.duty) + '} − 1)');
    case 'sawtooth':
      return coeff(a, '(2 · ' + cycle() + ' − 1)');
    case 'triangleWave':
      return coeff(a, '(1 − 4|' + cycle() + ' − ½|)');
    case 'dampedSine':
      return coeff(
        a,
        'exp(' +
          coeff(-p.decay, '(' + center + ')') +
          ') · sin(' +
          angle(p.frequency, p.phase, '(' + center + ')') +
          ') · ' +
          signalCall('u', domain, center),
      );
    case 'twoTone': {
      const first = coeff(a, 'sin(' + angle(p.frequency, p.phase, v) + ')');
      const second = coeff(Math.abs(p.amplitude2), 'sin(' + angle(p.frequency2, p.phase2, v) + ')');
      return first + (p.amplitude2 < 0 ? ' − ' : ' + ') + second;
    }
    case 'wavePacket':
      return coeff(
        a,
        'exp(−½((' +
          center +
          ')/' +
          num(p.sigma) +
          ')²) · cos(' +
          angle(p.frequency, p.phase, '(' + center + ')') +
          ')',
      );
    case 'hann':
    case 'hamming': {
      const alpha = source.generator === 'hann' ? '0.5' : '0.54';
      const beta = source.generator === 'hann' ? '0.5' : '0.46';
      if (domain === 'ct')
        return coeff(
          a,
          '(' +
            alpha +
            ' + ' +
            beta +
            ' cos(2π(' +
            center +
            ')/' +
            num(p.width) +
            ')) · 𝟙{|' +
            center +
            '| ≤ ' +
            num(p.width / 2) +
            '}',
        );
      const k = shifted('n', p.start);
      if (p.length === 1) return coeff(a, 'δ[' + k + ']');
      return coeff(
        a,
        '(' +
          alpha +
          ' − ' +
          beta +
          ' cos(2π(' +
          k +
          ')/' +
          num(p.length - 1) +
          ')) · 𝟙{' +
          num(p.start) +
          ' ≤ n < ' +
          num(p.start + p.length) +
          '}',
      );
    }
    case 'sine':
    case 'cosine':
      return coeff(
        a,
        (source.generator === 'sine' ? 'sin' : 'cos') + '(' + linear + phaseTerm(p.phase) + ')',
      );
    case 'constant':
      return num(a);
    case 'parabolic':
      return coeff(a / 2, 'max(0, ' + center + ')²');
    case 'signum':
      return coeff(a, 'sgn(' + center + ')');
    case 'sinc':
      return coeff(a, 'sinc((' + center + ')/' + num(p.width) + ')');
    case 'pulseTrain':
      return coeff(
        a,
        '𝟙{((' + center + ') mod ' + num(p.period) + ') < ' + num(p.duty * p.period) + '}',
      );
    case 'uniformNoise':
    case 'gaussianNoise': {
      const index = domain === 'dt' ? 'n' : '⌊t/' + num(p.hold) + '⌋';
      return coeff(
        a,
        (source.generator === 'gaussianNoise' ? 'G' : 'U') + '(seed ' + num(p.seed) + ', ' + index + ')',
      );
    }
    case 'exponential':
      return coeff(a, 'exp(' + coeff(p.rate, v) + ')');
    case 'impulse':
      return domain === 'dt'
        ? coeff(a, 'δ[' + center + ']')
        : '(' + num(a) + '/' + num(p.width) + ') · rect((' + center + ')/' + num(p.width) + ')';
    case 'step':
      return coeff(a, signalCall('u', domain, center));
    case 'ramp':
      return coeff(a, 'max(0, ' + center + ')');
    case 'rectangle':
      if (domain === 'dt') return coeff(a, '𝟙{|' + center + '| ≤ ' + num(p.width / 2) + '}');
      return coeff(a, 'rect((' + center + ')/' + num(p.width) + ')');
    case 'triangle':
      return coeff(a, 'max(0, 1 − 2|' + center + '|/' + num(p.width) + ')');
    case 'gaussian':
      return coeff(a, 'exp(−½((' + center + ')/' + num(p.sigma) + ')²)');
    case 'chirp':
      return coeff(
        a,
        'sin(2π(' + coeff(p.frequency, v) + signed(p.rate / 2) + v + '²)' + phaseTerm(p.phase) + ')',
      );
    case 'quadChirp':
      return coeff(
        a,
        'sin(2π(' + coeff(p.frequency, v) + signed(p.rate) + v + '³/3)' + phaseTerm(p.phase) + ')',
      );
    case 'piecewise': {
      const parts = (source.params.segments as Segment[]).map((s) => {
        const line =
          s.slope === 0
            ? num(s.intercept)
            : coeff(s.slope, v) + (s.intercept === 0 ? '' : signed(s.intercept));
        return line + ' for ' + num(s.start) + ' ≤ ' + v + ' < ' + num(s.end);
      });
      return '{ ' + [...parts, '0 elsewhere'].join('  |  ') + ' }';
    }
    case 'sequence':
      return (
        '[' +
        (source.params.values as number[]).map(num).join(', ') +
        '] from n = ' +
        num(p.start) +
        ', 0 elsewhere'
      );
  }
}

/** The graph symbols refer to the equations of the input nodes, including intermediate results. */
export function equation(nodes: SignalNode[], id: string): string {
  const node = nodes.find((n) => n.id === id);
  if (!node) throw new Error('Select an existing signal to inspect its equation.');
  const variable = node.domain === 'dt' ? 'n' : 't';
  const e = node.expression;
  const ref = (id: string, arg = variable) => {
    const input = nodes.find((n) => n.id === id);
    if (!input) throw new Error('Signal input does not exist.');
    return signalCall(input.symbol, node.domain, arg);
  };
  let rhs: string;
  switch (e.kind) {
    case 'source':
      rhs = sourceEquation(e, node.domain, variable);
      break;
    case 'binary':
      if (e.op === 'convolve') {
        const w = e.window!;
        rhs =
          '(' +
          ref(e.left) +
          ' ∗ ' +
          ref(e.right) +
          ') with both inputs restricted to [' +
          num(w.min) +
          ', ' +
          num(w.max) +
          ']' +
          (node.domain === 'ct' ? ' using ' + w.cells + ' midpoint-held cells' : ' and zero extension');
      } else rhs = ref(e.left) + { add: ' + ', subtract: ' − ', multiply: ' · ' }[e.op] + ref(e.right);
      break;
    case 'unary': {
      const x = ref(e.input);
      switch (e.op) {
        case 'derivative':
          rhs =
            '(' +
            ref(e.input, 't' + signed(e.value)) +
            ' − ' +
            ref(e.input, 't' + signed(-e.value)) +
            ') / ' +
            num(2 * e.value);
          break;
        case 'difference':
          rhs = x + ' − ' + ref(e.input, 'n − 1');
          break;
        case 'periodize': {
          const o = e.origin ?? 0;
          rhs = ref(e.input, num(o) + ' + mod(' + shifted(variable, o) + ', ' + num(e.value) + ')');
          break;
        }
        case 'integral':
        case 'accumulate': {
          const w = e.window!;
          rhs =
            e.op === 'integral'
              ? '∫ from ' + num(e.value) + ' to t of ' + ref(e.input, 'τ') + ' dτ'
              : 'P[n] − P[' + num(e.value - 1) + '], P[n] = Σ over k ≤ n of ' + ref(e.input, 'k');
          rhs +=
            ' with input restricted to [' +
            num(w.min) +
            ', ' +
            num(w.max) +
            ']' +
            (e.op === 'integral' ? ' using ' + w.cells + ' midpoint-held cells' : '');
          break;
        }
        case 'gain':
          rhs = coeff(e.value, x);
          break;
        case 'offset':
          rhs = x + signed(e.value);
          break;
        case 'shift':
          rhs = ref(e.input, shifted(variable, e.value));
          break;
        case 'scale':
          rhs = ref(e.input, coeff(e.value, variable));
          break;
        case 'reverse':
          rhs = ref(e.input, '−' + variable);
          break;
        case 'expand':
          rhs =
            ref(e.input, 'n/' + num(e.value)) +
            ' if n is divisible by ' +
            num(e.value) +
            ', 0 otherwise';
          break;
        case 'even':
        case 'odd':
          rhs = '½(' + x + (e.op === 'even' ? ' + ' : ' − ') + ref(e.input, '−' + variable) + ')';
          break;
      }
      break;
    }
  }
  return signalCall(node.symbol, node.domain, variable) + ' = ' + rhs;
}
