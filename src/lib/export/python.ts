import { generatorNames } from '../workspace/model.ts';
import type { Segment, SignalNode } from '../signal-engine/types.ts';
import { comment, dependencies, factor, identifiers, num } from './graph.ts';
import { sourceExpression, wrapNumbers, type Dialect, type Helper } from './expressions.ts';
import type { AnalysisPlan } from './plan.ts';

const dialect: Dialect = {
  times: ' * ',
  power: ' ** ',
  pi: 'np.pi',
  fn: (name) => 'np.' + name,
  sinc: 'np.sinc',
  mod: (x, m) => `np.mod(${x}, ${m})`,
  atLeastZero: (x) => `np.maximum(${x}, 0)`,
  zeros: (v) => `np.zeros_like(${v})`,
  ones: (v) => `np.ones_like(${v})`,
  piecewise: (v, segments: Segment[]) =>
    'np.select(\n        [\n' +
    segments.map((s) => `            (${v} >= ${num(s.start)}) & (${v} < ${num(s.end)}),\n`).join('') +
    '        ],\n        [\n' +
    segments.map((s) => `            ${num(s.slope)} * ${v} + ${factor(s.intercept)},\n`).join('') +
    '        ],\n        default=0.0,\n    )',
  sequence: (v, start, data) => `take(${data}, ${v}, ${num(start)})`,
};

const helpers: Record<Helper, string> = {
  sinc: '',
  rect: `def rect(x, width):
    """1 inside |x| < width/2, one half on the edges, 0 outside."""
    d = np.abs(x)
    return np.where(d < width / 2, 1.0, np.where(d == width / 2, 0.5, 0.0))
`,
  take: `def take(values, n, start):
    """Sample n of a finite record whose first index is start; 0 outside it."""
    k = np.round(n - start).astype(int)
    inside = (k >= 0) & (k < len(values))
    return np.where(inside, values[np.clip(k, 0, len(values) - 1)], 0.0)
`,
  noise: `def _mix(w):
    mask = np.uint64(0xFFFFFFFF)
    w = ((w ^ (w >> np.uint64(16))) * np.uint64(0x21F0AAAD)) & mask
    w = ((w ^ (w >> np.uint64(15))) * np.uint64(0x735A2D97)) & mask
    return w ^ (w >> np.uint64(15))


def _uniform(seed, index, stream):
    """Phaseform's counter-based generator: the seed and index fix each value."""
    index = np.atleast_1d(np.asarray(index, dtype=np.int64))
    low = (index & 0xFFFFFFFF).astype(np.uint64)
    high = ((index >> 32) & 0xFFFFFFFF).astype(np.uint64)
    streams = np.full_like(low, (stream + seed) & 0xFFFFFFFF)
    key = _mix(high ^ np.uint64(seed)) ^ _mix(streams)
    return (_mix(low ^ key) + 0.5) / 2.0**32


def uniform_noise(seed, index):
    return 2 * _uniform(seed, index, 1) - 1


def gaussian_noise(seed, index):
    radius = np.sqrt(-2 * np.log(_uniform(seed, index, 1)))
    return radius * np.cos(2 * np.pi * _uniform(seed, index, 2))
`,
};

function body(node: SignalNode, names: Map<string, string>, need: (h: Helper) => void): string {
  const e = node.expression,
    dt = node.domain === 'dt',
    v = dt ? 'n' : 't';
  const line = (expression: string) => '    return ' + expression + '\n';
  if (e.kind === 'source')
    return line(
      sourceExpression(e, node.domain, v, dialect, need, names.get(node.id)!.toUpperCase() + '_SAMPLES'),
    );
  if (e.kind === 'binary') {
    const l = names.get(e.left)!,
      r = names.get(e.right)!;
    if (e.op !== 'convolve')
      return line(`${l}(${v}) ${{ add: '+', subtract: '-', multiply: '*' }[e.op]} ${r}(${v})`);
    const w = e.window!;
    if (dt) {
      need('take');
      return (
        `    k = np.arange(${num(w.min)}, ${num(w.max + 1)}, dtype=float)\n` +
        `    return take(np.convolve(${l}(k), ${r}(k)), n, ${num(2 * w.min)})\n`
      );
    }
    return (
      '    # Hold each midpoint sample across its cell, then join the exact values between knots.\n' +
      `    dx = (${num(w.max)} - ${factor(w.min)}) / ${w.cells}\n` +
      `    tau = ${num(w.min)} + (np.arange(${w.cells}) + 0.5) * dx\n` +
      `    values = np.convolve(${l}(tau), ${r}(tau)) * dx\n` +
      `    knots = ${num(2 * w.min)} + np.arange(${2 * w.cells + 1}) * dx\n` +
      '    return np.interp(t, knots, np.concatenate(([0.0], values, [0.0])), left=0.0, right=0.0)\n'
    );
  }
  const x = names.get(e.input)!;
  const at = (arg: string) => `${x}(${arg})`;
  switch (e.op) {
    case 'gain':
      return line(e.value === 0 ? dialect.zeros(v) : `${num(e.value)} * ${at(v)}`);
    case 'offset':
      return line(`${at(v)} + ${factor(e.value)}`);
    case 'shift':
      return line(at(`${v} - ${factor(e.value)}`));
    case 'reverse':
      return line(at('-' + v));
    case 'scale':
      return line(at(`${num(e.value)} * ${v}`));
    case 'expand':
      return line(`np.where(np.mod(n, ${e.value}) == 0, ${at(`np.floor(n / ${e.value})`)}, 0.0)`);
    case 'even':
    case 'odd':
      return line(`0.5 * ${at(v)} ${e.op === 'even' ? '+' : '-'} 0.5 * ${at('-' + v)}`);
    case 'derivative':
      return line(`(${at(`t + ${num(e.value)}`)} - ${at(`t - ${num(e.value)}`)}) / ${num(2 * e.value)}`);
    case 'difference':
      return line(`${at('n')} - ${at('n - 1')}`);
    case 'periodize': {
      const o = e.origin ?? 0;
      return line(at(`${num(o)} + np.mod(${v} - ${factor(o)}, ${num(e.value)})`));
    }
    case 'integral': {
      const w = e.window!;
      return (
        `    dx = (${num(w.max)} - ${factor(w.min)}) / ${w.cells}\n` +
        `    tau = ${num(w.min)} + (np.arange(${w.cells}) + 0.5) * dx\n` +
        `    edges = ${num(w.min)} + np.arange(${w.cells + 1}) * dx\n` +
        `    total = np.concatenate(([0.0], np.cumsum(${x}(tau)) * dx))\n` +
        `    return np.interp(t, edges, total) - np.interp(${num(e.value)}, edges, total)\n`
      );
    }
    case 'accumulate': {
      const w = e.window!;
      return (
        `    k = np.arange(${num(w.min)}, ${num(w.max + 1)}, dtype=float)\n` +
        `    total = np.concatenate(([0.0], np.cumsum(${x}(k))))\n` +
        `    index = np.clip(np.round(n - ${factor(w.min)} + 1).astype(int), 0, ${w.cells})\n` +
        `    return total[index] - total[${e.value - w.min}]\n`
      );
    }
  }
}

/** Function definitions for a node and its inputs, plus the name of the node's function. */
export function pythonSignals(nodes: SignalNode[], id: string) {
  const chain = dependencies(nodes, id),
    names = identifiers(chain),
    needed = new Set<Helper>();
  const need = (h: Helper) => needed.add(h);
  const functions = chain.map((node) => {
    const e = node.expression,
      name = names.get(node.id)!,
      kind = e.kind === 'source' ? generatorNames[e.generator] : e.op;
    const data =
      e.kind === 'source' && e.generator === 'sequence'
        ? `${name.toUpperCase()}_SAMPLES = np.array(\n    [${wrapNumbers(e.params.values as number[], '     ')}], dtype=float\n)\n\n\n`
        : '';
    const text = body(node, names, need);
    return `${data}def ${name}(${node.domain === 'dt' ? 'n' : 't'}):\n    # ${comment(node.name)} (${kind})\n${text}`;
  });
  const support = (['rect', 'take', 'noise'] as const)
    .filter((h) => needed.has(h))
    .map((h) => helpers[h]);
  return { code: [...support, ...functions].join('\n\n'), name: names.get(id)!, node: chain.at(-1)! };
}

const text = (s: string) => JSON.stringify(comment(s));

export function pythonHeader(title: string, scipy: boolean) {
  return `# ${comment(title)}
# Exported from Phaseform. Time is in seconds and frequency in hertz; for sequences,
# the index n is an integer and frequency is in cycles per sample. Phase is in degrees.
import matplotlib.pyplot as plt
import numpy as np
${scipy ? 'from scipy import signal\n' : ''}`;
}

export function pythonProgram(
  nodes: SignalNode[],
  id: string,
  title: string,
  plan: AnalysisPlan,
): string {
  const { code, name, node } = pythonSignals(nodes, id),
    dt = node.domain === 'dt',
    v = dt ? 'n' : 't';
  const parts = [pythonHeader(title, plan.kind !== 'waveform'), code];
  if (plan.kind === 'waveform') {
    parts.push(
      (dt
        ? `n = np.arange(${plan.first}, ${plan.first + plan.count}, dtype=float)\n`
        : `t = np.linspace(${num(plan.min)}, ${num(plan.max)}, ${plan.count})\n`) +
        `y = ${name}(${v})\n\n` +
        (dt ? 'plt.stem(n, y)\nplt.xlabel("Index n")\n' : 'plt.plot(t, y)\nplt.xlabel("Time t (s)")\n') +
        `plt.title(${text(node.name)}, parse_math=False)\nplt.grid(True)\nplt.show()\n`,
    );
    return parts.join('\n\n');
  }
  const window = plan.window === 'rectangular' ? 'boxcar' : plan.window;
  const record =
    `N = ${plan.count}  # samples in the record\n` +
    (dt
      ? `fs = 1.0  # one sample per index\nn = ${num(plan.start)} + np.arange(N)\nx = ${name}(n)\n`
      : `fs = N / (${num(plan.max)} - ${factor(plan.min)})  # samples per second\n` +
        `t = ${num(plan.start)} + np.arange(N) / fs\nx = ${name}(t)\n`);
  const unit = dt ? 'cycles/sample' : 'Hz';
  if (plan.kind === 'spectrum')
    parts.push(
      record +
        `w = signal.windows.${window}(N, sym=True)\n` +
        `nfft = ${plan.fftSize}\n\n` +
        '# One-sided peak amplitude: every bin except DC and Nyquist holds half of a real tone.\n' +
        'X = np.fft.rfft(w * x, nfft)\n' +
        'amplitude = 2 * np.abs(X) / w.sum()\n' +
        'amplitude[0] /= 2\n' +
        (plan.fftSize > 1 ? 'amplitude[-1] /= 2\n' : '') +
        'f = np.arange(len(amplitude)) * fs / nfft\n\n' +
        (plan.decibels
          ? 'plt.plot(f, 20 * np.log10(np.maximum(amplitude, 1e-6)))\nplt.ylabel("Amplitude (dB)")\n'
          : 'plt.plot(f, amplitude)\nplt.ylabel("Amplitude")\n') +
        `plt.xlabel("Frequency (${unit})")\nplt.title(${text(node.name)}, parse_math=False)\nplt.grid(True)\nplt.show()\n`,
    );
  else
    parts.push(
      record +
        `L = ${plan.frame}  # samples per frame\nhop = ${plan.hop}\nnfft = ${plan.fftSize}\n` +
        `w = signal.windows.${window}(L, sym=True)\n\n` +
        '# Frames every hop samples, with one last frame that ends on the final sample.\n' +
        'starts = list(range(0, N - L + 1, hop))\nif starts[-1] != N - L:\n    starts.append(N - L)\n' +
        'frames = np.stack([x[s : s + L] for s in starts])\n' +
        'S = np.fft.rfft(w * frames, nfft, axis=1)\n' +
        'amplitude = 2 * np.abs(S) / w.sum()\namplitude[:, 0] /= 2\n' +
        (plan.fftSize > 1 ? 'amplitude[:, -1] /= 2\n' : '') +
        `f = np.arange(amplitude.shape[1]) * fs / nfft\n` +
        `centers = ${num(plan.start)} + (np.array(starts) + (L - 1) / 2) / fs\n\n` +
        (plan.decibels
          ? 'level = 20 * np.log10(np.maximum(amplitude, 1e-6))\n' +
            `top = max(level.max(), -119)\n` +
            `plt.pcolormesh(centers, f, level.T, vmin=max(-120, top - ${plan.range}), vmax=top, shading="nearest")\n` +
            'plt.colorbar(label="Amplitude (dB)")\n'
          : 'plt.pcolormesh(centers, f, amplitude.T, shading="nearest")\nplt.colorbar(label="Amplitude")\n') +
        `plt.xlabel(${dt ? '"Index n"' : '"Time t (s)"'})\nplt.ylabel("Frequency (${unit})")\nplt.title(${text(node.name)}, parse_math=False)\nplt.show()\n`,
    );
  return parts.join('\n\n');
}
