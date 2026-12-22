import type { Domain, Segment, SignalNode, Source } from '../signal-engine/types.ts';
import { comment, dependencies, identifiers } from './graph.ts';
import type { AnalysisPlan } from './plan.ts';

/** LaTeX for the signal chain. The output needs only the amsmath package. */

/** A decimal number, with an exponent written as a power of ten. */
export function texNumber(v: number): string {
  const [mantissa, exponent] = String(Object.is(v, -0) ? 0 : v).split('e');
  return exponent ? `${mantissa} \\times 10^{${Number(exponent)}}` : mantissa;
}
const paren = (body: string) => `\\left(${body}\\right)`;
const scaled = (a: number, body: string) =>
  a === 0 ? '0' : a === 1 ? body : a === -1 ? '-' + body : `${texNumber(a)}\\,${body}`;
const signed = (v: number) => (v < 0 ? ' - ' : ' + ') + texNumber(Math.abs(v));
const minus = (v: string, c: number) => (c === 0 ? v : v + signed(-c));
const name = (id: string) => 'x_{' + id.slice(1) + '}';
export const texCall = (symbol: string, domain: Domain, arg: string) =>
  domain === 'dt' ? `${symbol}[${arg}]` : `${symbol}(${arg})`;
const indicator = (condition: string) => `\\mathbf{1}\\{${condition}\\}`;
const angle = (f: number, x: string, phase: number) =>
  `2\\pi \\cdot ${texNumber(f)}\\,${x}` +
  (phase === 0 ? '' : `${phase < 0 ? ' - ' : ' + '}\\tfrac{${texNumber(Math.abs(phase))}\\pi}{180}`);

function sourceTex(source: Source, domain: Domain, v: string): string {
  const p = source.params as Record<string, number>,
    a = p.amplitude,
    dt = domain === 'dt',
    c = minus(v, p.center ?? 0);
  const argument = p.center ? paren(c) : c;
  const trig = (f: 'sin' | 'cos', hz: number, phase: number, x = v) =>
    `\\${f}${paren(angle(hz, x, phase))}`;
  const cycle = () => `\\tfrac{(${c}) \\bmod ${texNumber(p.period)}}{${texNumber(p.period)}}`;
  const gaussian = () => `e^{-\\frac{1}{2}\\left(\\frac{${c}}{${texNumber(p.sigma)}}\\right)^{2}}`;
  switch (source.generator) {
    case 'sine':
      return scaled(a, trig('sin', p.frequency, p.phase));
    case 'cosine':
      return scaled(a, trig('cos', p.frequency, p.phase));
    case 'constant':
      return texNumber(a);
    case 'parabolic':
      return scaled(a / 2, `\\max(0, ${c})^{2}`);
    case 'signum':
      return scaled(a, `\\operatorname{sgn}(${c})`);
    case 'sinc':
      return scaled(a, `\\operatorname{sinc}${paren(`\\frac{${c}}{${texNumber(p.width)}}`)}`);
    case 'pulseTrain':
      return scaled(
        a,
        indicator(`(${c}) \\bmod ${texNumber(p.period)} < ${texNumber(p.duty * p.period)}`),
      );
    case 'squareWave':
      return scaled(a, paren(`2 \\cdot ${indicator(`${cycle()} < ${texNumber(p.duty)}`)} - 1`));
    case 'sawtooth':
      return scaled(a, paren(`2 \\cdot ${cycle()} - 1`));
    case 'triangleWave':
      return scaled(a, paren(`1 - 4\\left|${cycle()} - \\tfrac{1}{2}\\right|`));
    case 'dampedSine': {
      const envelope =
        p.decay === 0 ? '' : `e^{${p.decay === 1 ? '-' : texNumber(-p.decay) + '\\,'}${argument}}\\,`;
      const carrier =
        p.frequency === 0 && p.phase === 90 ? '' : trig('sin', p.frequency, p.phase, argument) + '\\,';
      return scaled(a, envelope + carrier + texCall('u', domain, c));
    }
    case 'twoTone':
      return (
        scaled(a, trig('sin', p.frequency, p.phase)) +
        (p.amplitude2 < 0 ? ' - ' : ' + ') +
        scaled(Math.abs(p.amplitude2), trig('sin', p.frequency2, p.phase2))
      );
    case 'wavePacket':
      return scaled(a, gaussian() + trig('cos', p.frequency, p.phase, argument));
    case 'gaussian':
      return scaled(a, gaussian());
    case 'hann':
    case 'hamming': {
      const [a0, a1] = source.generator === 'hann' ? ['0.5', '0.5'] : ['0.54', '0.46'];
      if (!dt)
        return scaled(
          a,
          paren(`${a0} + ${a1}\\cos\\frac{2\\pi (${c})}{${texNumber(p.width)}}`) +
            indicator(`|${c}| \\le ${texNumber(p.width / 2)}`),
        );
      const k = minus(v, p.start);
      if (p.length === 1) return scaled(a, `\\delta[${k}]`);
      return scaled(
        a,
        paren(`${a0} - ${a1}\\cos\\frac{2\\pi (${k})}{${p.length - 1}}`) +
          indicator(`${texNumber(p.start)} \\le n \\le ${texNumber(p.start + p.length - 1)}`),
      );
    }
    case 'uniformNoise':
    case 'gaussianNoise': {
      const k = dt ? 'n' : `\\lfloor t / ${texNumber(p.hold)} \\rfloor`;
      const law = source.generator === 'gaussianNoise' ? '\\mathcal{N}(0, 1)' : '\\mathcal{U}(-1, 1)';
      return `${scaled(a, `w\\left[${k}\\right]`)}, \\quad w[k] \\overset{\\text{iid}}{\\sim} ${law} \\text{ (seed ${p.seed})}`;
    }
    case 'exponential':
      return p.rate === 0
        ? texNumber(a)
        : scaled(a, `e^{${p.rate === 1 ? '' : p.rate === -1 ? '-' : texNumber(p.rate) + '\\,'}${v}}`);
    case 'impulse':
      return dt
        ? scaled(a, `\\delta[${c}]`)
        : `\\frac{${texNumber(a)}}{${texNumber(p.width)}}\\operatorname{rect}${paren(`\\frac{${c}}{${texNumber(p.width)}}`)}`;
    case 'step':
      return scaled(a, texCall('u', domain, c));
    case 'ramp':
      return scaled(a, `\\max(0, ${c})`);
    case 'rectangle':
      return dt
        ? scaled(a, indicator(`|${c}| \\le ${texNumber(p.width / 2)}`))
        : scaled(a, `\\operatorname{rect}${paren(`\\frac{${c}}{${texNumber(p.width)}}`)}`);
    case 'triangle':
      return scaled(a, `\\max\\left(0, 1 - \\frac{2|${c}|}{${texNumber(p.width)}}\\right)`);
    case 'chirp':
    case 'quadChirp': {
      const term =
        source.generator === 'chirp'
          ? `${signed(p.rate / 2)}\\,${v}^{2}`
          : `${p.rate < 0 ? ' - ' : ' + '}\\tfrac{${texNumber(Math.abs(p.rate))}}{3}\\,${v}^{3}`;
      const phase =
        p.phase === 0
          ? ''
          : `${p.phase < 0 ? ' - ' : ' + '}\\tfrac{${texNumber(Math.abs(p.phase))}\\pi}{180}`;
      return scaled(
        a,
        `\\sin\\left(2\\pi\\left(${texNumber(p.frequency)}\\,${v}${term}\\right)${phase}\\right)`,
      );
    }
    case 'piecewise':
      return `\\begin{cases} ${(source.params.segments as Segment[])
        .map((s) => {
          const line =
            s.slope === 0
              ? texNumber(s.intercept)
              : scaled(s.slope, v) + (s.intercept === 0 ? '' : signed(s.intercept));
          return `${line}, & ${texNumber(s.start)} \\le ${v} < ${texNumber(s.end)}`;
        })
        .join(' \\\\ ')} \\\\ 0, & \\text{otherwise} \\end{cases}`;
    case 'sequence': {
      const values = source.params.values as number[],
        shown = values.slice(0, 16).map(texNumber);
      return `\\{${[...shown, ...(values.length > 16 ? ['\\ldots'] : [])].join(',\\, ')}\\}_{n = ${texNumber(p.start)}}^{${texNumber(p.start + values.length - 1)}}`;
    }
  }
}

function nodeTex(node: SignalNode, names: Map<string, string>): string {
  const e = node.expression,
    domain = node.domain,
    v = domain === 'dt' ? 'n' : 't';
  const ref = (id: string, arg = v) => texCall(name(names.get(id)!), domain, arg);
  if (e.kind === 'source') return sourceTex(e, domain, v);
  if (e.kind === 'binary') {
    const l = ref(e.left),
      r = ref(e.right);
    if (e.op !== 'convolve') return `${l} ${{ add: '+', subtract: '-', multiply: '\\cdot' }[e.op]} ${r}`;
    const w = e.window!,
      [x, h] = [e.left, e.right];
    return domain === 'dt'
      ? `\\sum_{k} ${ref(x, 'k')}\\,${ref(h, 'n - k')}, \\quad k,\\, n - k \\in [${w.min}, ${w.max}]`
      : `\\int ${ref(x, '\\tau')}\\,${ref(h, 't - \\tau')}\\,d\\tau, \\quad \\tau,\\, t - \\tau \\in [${texNumber(w.min)}, ${texNumber(w.max)}]`;
  }
  const x = e.input;
  switch (e.op) {
    case 'gain':
      return scaled(e.value, ref(x));
    case 'offset':
      return ref(x) + signed(e.value);
    case 'shift':
      return ref(x, minus(v, e.value));
    case 'reverse':
      return ref(x, '-' + v);
    case 'scale':
      return ref(x, e.value === 1 ? v : e.value === -1 ? '-' + v : `${texNumber(e.value)}${v}`);
    case 'expand':
      return `\\begin{cases} ${ref(x, `n / ${e.value}`)}, & n \\bmod ${e.value} = 0 \\\\ 0, & \\text{otherwise} \\end{cases}`;
    case 'even':
    case 'odd':
      return `\\tfrac{1}{2}\\left(${ref(x)} ${e.op === 'even' ? '+' : '-'} ${ref(x, '-' + v)}\\right)`;
    case 'derivative':
      return `\\frac{${ref(x, 't' + signed(e.value))} - ${ref(x, 't' + signed(-e.value))}}{${texNumber(2 * e.value)}}`;
    case 'difference':
      return `${ref(x)} - ${ref(x, 'n - 1')}`;
    case 'periodize': {
      const o = e.origin ?? 0;
      return ref(
        x,
        `${o === 0 ? '' : texNumber(o) + ' + '}(${minus(v, o)}) \\bmod ${texNumber(e.value)}`,
      );
    }
    case 'integral':
      return `\\int_{${texNumber(e.value)}}^{t} ${ref(x, '\\tau')}\\,d\\tau, \\quad \\tau \\in [${texNumber(e.window!.min)}, ${texNumber(e.window!.max)}]`;
    case 'accumulate':
      // P[n] − P[m − 1] is a sum for n ≥ m and a negative sum before the anchor.
      return `P[n] - P[${texNumber(e.value - 1)}], \\quad P[n] = \\sum_{k = ${texNumber(e.window!.min)}}^{\\min(n,\\, ${texNumber(e.window!.max)})} ${ref(x, 'k')}`;
  }
}

const windowTex: Record<string, string> = {
  rectangular: '1',
  hann: '0.5 - 0.5\\cos\\frac{2\\pi m}{M - 1}',
  hamming: '0.54 - 0.46\\cos\\frac{2\\pi m}{M - 1}',
  blackman: '0.42 - 0.5\\cos\\frac{2\\pi m}{M - 1} + 0.08\\cos\\frac{4\\pi m}{M - 1}',
};

function analysisTex(symbol: string, domain: Domain, plan: AnalysisPlan): string[] {
  if (plan.kind === 'waveform') return [];
  const rate =
    domain === 'dt'
      ? '1'
      : `\\frac{${plan.count}}{${texNumber(plan.max)} - ${plan.min < 0 ? `(${texNumber(plan.min)})` : texNumber(plan.min)}}`;
  const instant = (m: string) =>
    domain === 'dt'
      ? texCall(symbol, domain, minus(m, -plan.start))
      : texCall(
          symbol,
          domain,
          `${plan.start === 0 ? '' : texNumber(plan.start) + ' + '}\\tfrac{${m}}{f_s}`,
        );
  const length = plan.kind === 'spectrum' ? plan.count : plan.frame;
  const gain = 'g_k = \\begin{cases} 1, & k \\in \\{0, N/2\\} \\\\ 2, & \\text{otherwise} \\end{cases}';
  const setup = [
    `f_s &= ${rate}, \\quad M = ${length}, \\quad N = ${plan.fftSize}`,
    `w[m] &= ${windowTex[plan.window]}, \\quad 0 \\le m < M`,
  ];
  return plan.kind === 'spectrum'
    ? [
        ...setup,
        `X[k] &= \\sum_{m=0}^{M-1} w[m]\\,${instant('m')}\\,e^{-j 2\\pi k m / N}`,
        `A(f_k) &= \\frac{g_k\\,|X[k]|}{\\sum_m w[m]}, \\quad f_k = \\frac{k f_s}{N}, \\quad ${gain}`,
      ]
    : [
        ...setup,
        `X[r, k] &= \\sum_{m=0}^{M-1} w[m]\\,${instant(`m + ${plan.hop} r`)}\\,e^{-j 2\\pi k m / N}`,
        `A(r, f_k) &= \\frac{g_k\\,|X[r, k]|}{\\sum_m w[m]}, \\quad f_k = \\frac{k f_s}{N}, \\quad ${gain}`,
      ];
}

/** Wrap aligned rows with a comment above each one. */
export function texAlign(rows: { note?: string; row: string }[]): string {
  return (
    '\\begin{align*}\n' +
    rows
      .map(({ note, row }, i) => {
        const line = `  ${row}${i < rows.length - 1 ? ' \\\\' : ''}\n`;
        return note ? `  % ${comment(note)}\n${line}` : line;
      })
      .join('') +
    '\\end{align*}\n'
  );
}

export function latexProgram(
  nodes: SignalNode[],
  id: string,
  title: string,
  plan: AnalysisPlan,
): string {
  const chain = dependencies(nodes, id),
    names = identifiers(chain);
  const rows = chain.map((node) => ({
    note: node.name,
    row: `${texCall(name(names.get(node.id)!), node.domain, node.domain === 'dt' ? 'n' : 't')} &= ${nodeTex(node, names)}`,
  }));
  const target = chain.at(-1)!;
  const spectral = analysisTex(name(names.get(id)!), target.domain, plan);
  return (
    `% ${comment(title)}. Exported from Phaseform. Requires \\usepackage{amsmath}.\n` +
    texAlign(rows) +
    (spectral.length ? '\n' + texAlign(spectral.map((row) => ({ row }))) : '')
  );
}
