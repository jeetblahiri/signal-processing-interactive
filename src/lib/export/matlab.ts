import { generatorNames } from '../workspace/model.ts';
import type { Segment, SignalNode } from '../signal-engine/types.ts';
import { comment, dependencies, factor, identifiers, num } from './graph.ts';
import { sourceExpression, wrapNumbers, type Dialect, type Helper } from './expressions.ts';
import type { AnalysisPlan } from './plan.ts';

/**
 * MATLAB code from base functions only, so no toolbox is needed. Signals are anonymous
 * functions of a row vector, defined in dependency order.
 */
const dialect: Dialect = {
  times: ' .* ',
  power: '.^',
  pi: 'pi',
  fn: (name) => name,
  sinc: 'normalized_sinc',
  mod: (x, m) => `mod(${x}, ${m})`,
  atLeastZero: (x) => `max(${x}, 0)`,
  zeros: (v) => `zeros(size(${v}))`,
  ones: (v) => `ones(size(${v}))`,
  piecewise: (v, segments: Segment[]) =>
    segments
      .map(
        (s) =>
          `(${v} >= ${num(s.start)} & ${v} < ${num(s.end)}) .* (${num(s.slope)} * ${v} + ${factor(s.intercept)})`,
      )
      .join(' ...\n    + '),
  sequence: (v, start, data) => `take(${data}, ${v} - ${factor(start)})`,
};

const helpers: Record<Helper, string> = {
  sinc: `% sin(pi u) / (pi u), with the limit 1 at u = 0.
normalized_sinc = @(u) (u == 0) + (u ~= 0) .* sin(pi * u) ./ (pi * u + (u == 0));
`,
  rect: `% 1 inside |x| < width/2, one half on the edges, 0 outside.
rect = @(x, width) (abs(x) < width / 2) + 0.5 * (abs(x) == width / 2);
`,
  take: `% Entry k (counted from 0) of a finite record, and 0 outside it.
padded = @(values, index) values(index);
take = @(values, k) padded([0, values, 0], min(max(round(k) + 2, 1), numel(values) + 2));
`,
  noise: `% Phaseform's counter-based generator: the seed and index fix each value.
mask = uint64(4294967295);
times32 = @(a, b) bitand(a .* uint64(b), mask);
mix1 = @(w) times32(bitxor(w, bitshift(w, -16)), 569420461);
mix2 = @(w) times32(bitxor(w, bitshift(w, -15)), 1935289751);
mix3 = @(w) bitxor(w, bitshift(w, -15));
mix = @(w) mix3(mix2(mix1(w)));
low32 = @(v) uint64(mod(v, 4294967296));
uniform01 = @(seed, k, stream) (double(mix(bitxor(low32(k), bitxor( ...
    mix(bitxor(low32(floor(k / 4294967296)), uint64(seed))), ...
    mix(low32(stream + seed)))))) + 0.5) / 4294967296;
uniform_noise = @(seed, k) 2 * uniform01(seed, k, 1) - 1;
gaussian_noise = @(seed, k) sqrt(-2 * log(uniform01(seed, k, 1))) ...
    .* cos(2 * pi * uniform01(seed, k, 2));
`,
};

function definition(node: SignalNode, names: Map<string, string>, need: (h: Helper) => void): string {
  const e = node.expression,
    dt = node.domain === 'dt',
    v = dt ? 'n' : 't',
    name = names.get(node.id)!;
  const is = (expression: string) => `${name} = @(${v}) ${expression};\n`;
  if (e.kind === 'source') {
    const data = name + '_samples';
    const values =
      e.generator === 'sequence'
        ? `${data} = [${wrapNumbers(e.params.values as number[], '    ').replaceAll('\n', ' ...\n')}];\n`
        : '';
    return values + is(sourceExpression(e, node.domain, v, dialect, need, data));
  }
  if (e.kind === 'binary') {
    const l = names.get(e.left)!,
      r = names.get(e.right)!;
    if (e.op !== 'convolve')
      return is(`${l}(${v}) ${{ add: '+', subtract: '-', multiply: '.*' }[e.op]} ${r}(${v})`);
    const w = e.window!;
    if (dt) {
      need('take');
      return (
        `${name}_k = ${num(w.min)}:${num(w.max)};\n` +
        `${name}_values = conv(${l}(${name}_k), ${r}(${name}_k));\n` +
        is(`take(${name}_values, n - ${factor(2 * w.min)})`)
      );
    }
    return (
      '% Hold each midpoint sample across its cell, then join the exact values between knots.\n' +
      `${name}_dx = (${num(w.max)} - ${factor(w.min)}) / ${w.cells};\n` +
      `${name}_tau = ${num(w.min)} + ((0:${w.cells - 1}) + 0.5) * ${name}_dx;\n` +
      `${name}_values = [0, conv(${l}(${name}_tau), ${r}(${name}_tau)) * ${name}_dx, 0];\n` +
      `${name}_knots = ${num(2 * w.min)} + (0:${2 * w.cells}) * ${name}_dx;\n` +
      is(`interp1(${name}_knots, ${name}_values, t, 'linear', 0)`)
    );
  }
  const x = names.get(e.input)!;
  const at = (arg: string) => `${x}(${arg})`;
  switch (e.op) {
    case 'gain':
      return is(e.value === 0 ? dialect.zeros(v) : `${num(e.value)} * ${at(v)}`);
    case 'offset':
      return is(`${at(v)} + ${factor(e.value)}`);
    case 'shift':
      return is(at(`${v} - ${factor(e.value)}`));
    case 'reverse':
      return is(at('-' + v));
    case 'scale':
      return is(at(`${num(e.value)} * ${v}`));
    case 'expand':
      return is(`(mod(n, ${e.value}) == 0) .* ${at(`floor(n / ${e.value})`)}`);
    case 'even':
    case 'odd':
      return is(`0.5 * ${at(v)} ${e.op === 'even' ? '+' : '-'} 0.5 * ${at('-' + v)}`);
    case 'derivative':
      return is(`(${at(`t + ${num(e.value)}`)} - ${at(`t - ${num(e.value)}`)}) / ${num(2 * e.value)}`);
    case 'difference':
      return is(`${at('n')} - ${at('n - 1')}`);
    case 'periodize': {
      const o = e.origin ?? 0;
      return is(at(`${num(o)} + mod(${v} - ${factor(o)}, ${num(e.value)})`));
    }
    case 'integral': {
      const w = e.window!;
      return (
        `${name}_dx = (${num(w.max)} - ${factor(w.min)}) / ${w.cells};\n` +
        `${name}_tau = ${num(w.min)} + ((0:${w.cells - 1}) + 0.5) * ${name}_dx;\n` +
        `${name}_edges = ${num(w.min)} + (0:${w.cells}) * ${name}_dx;\n` +
        `${name}_total = [0, cumsum(${x}(${name}_tau)) * ${name}_dx];\n` +
        `${name}_area = @(t) interp1(${name}_edges, ${name}_total, ...\n` +
        `    min(max(t, ${name}_edges(1)), ${name}_edges(end)));\n` +
        is(`${name}_area(t) - ${name}_area(${num(e.value)})`)
      );
    }
    case 'accumulate': {
      const w = e.window!;
      return (
        `${name}_total = [0, cumsum(${x}(${num(w.min)}:${num(w.max)}))];\n` +
        `${name}_sum = @(n) ${name}_total(min(max(n - ${factor(w.min)} + 1, 0), ${w.cells}) + 1);\n` +
        is(`${name}_sum(n) - ${name}_sum(${num(e.value - 1)})`)
      );
    }
  }
}

export function matlabSignals(nodes: SignalNode[], id: string) {
  const chain = dependencies(nodes, id),
    names = identifiers(chain),
    needed = new Set<Helper>();
  const functions = chain.map((node) => {
    const e = node.expression;
    const kind = e.kind === 'source' ? generatorNames[e.generator] : e.op;
    return `% ${names.get(node.id)}: ${comment(node.name)} (${kind})\n${definition(node, names, (h) => needed.add(h))}`;
  });
  const support = (['sinc', 'rect', 'take', 'noise'] as const)
    .filter((h) => needed.has(h))
    .map((h) => helpers[h]);
  return { code: [...support, ...functions].join('\n'), name: names.get(id)!, node: chain.at(-1)! };
}

const text = (s: string) => "'" + comment(s).replaceAll("'", "''") + "'";

export function matlabHeader(title: string) {
  return `% ${comment(title)}
% Exported from Phaseform. Time is in seconds and frequency in hertz; for sequences,
% the index n is an integer and frequency is in cycles per sample. Phase is in degrees.
% Uses base MATLAB functions only.
`;
}

/** Window weights w[k] for k = 0 … length − 1, written out so no toolbox is needed. */
function windowCode(window: string, length: string) {
  const u = `2 * pi * (0:${length} - 1) / (${length} - 1)`;
  switch (window) {
    case 'hann':
      return `w = 0.5 - 0.5 * cos(${u});\n`;
    case 'hamming':
      return `w = 0.54 - 0.46 * cos(${u});\n`;
    case 'blackman':
      return `w = 0.42 - 0.5 * cos(${u}) + 0.08 * cos(2 * ${u});\n`;
    default:
      return `w = ones(1, ${length});\n`;
  }
}

export function matlabProgram(
  nodes: SignalNode[],
  id: string,
  title: string,
  plan: AnalysisPlan,
): string {
  const { code, name, node } = matlabSignals(nodes, id),
    dt = node.domain === 'dt',
    v = dt ? 'n' : 't';
  const label = `title(${text(node.name)}, 'Interpreter', 'none');\n`;
  const parts = [matlabHeader(title), code];
  if (plan.kind === 'waveform') {
    parts.push(
      (dt
        ? `n = ${plan.first}:${plan.first + plan.count - 1};\n`
        : `t = linspace(${num(plan.min)}, ${num(plan.max)}, ${plan.count});\n`) +
        `y = ${name}(${v});\n\n` +
        (dt ? "stem(n, y, 'filled');\nxlabel('Index n');\n" : "plot(t, y);\nxlabel('Time t (s)');\n") +
        label +
        'grid on;\n',
    );
    return parts.join('\n');
  }
  const unit = dt ? 'cycles/sample' : 'Hz';
  const record =
    `N = ${plan.count};  % samples in the record\n` +
    (dt
      ? `fs = 1;  % one sample per index\nn = ${num(plan.start)} + (0:N - 1);\nx = ${name}(n);\n`
      : `fs = N / (${num(plan.max)} - ${factor(plan.min)});  % samples per second\n` +
        `t = ${num(plan.start)} + (0:N - 1) / fs;\nx = ${name}(t);\n`);
  const halves = (row: string) =>
    `amplitude(${row}1) = amplitude(${row}1) / 2;\n` +
    (plan.fftSize > 1 ? `amplitude(${row}end) = amplitude(${row}end) / 2;\n` : '');
  const last = Math.floor(plan.fftSize / 2) + 1;
  if (plan.kind === 'spectrum')
    parts.push(
      record +
        windowCode(plan.window, 'N') +
        `nfft = ${plan.fftSize};\n\n` +
        '% One-sided peak amplitude: every bin except DC and Nyquist holds half of a real tone.\n' +
        'X = fft(w .* x, nfft);\n' +
        `amplitude = 2 * abs(X(1:${last})) / sum(w);\n` +
        halves('') +
        `f = (0:${last - 1}) * fs / nfft;\n\n` +
        (plan.decibels
          ? "plot(f, 20 * log10(max(amplitude, 1e-6)));\nylabel('Amplitude (dB)');\n"
          : "plot(f, amplitude);\nylabel('Amplitude');\n") +
        `xlabel('Frequency (${unit})');\n${label}grid on;\n`,
    );
  else
    parts.push(
      record +
        `L = ${plan.frame};  % samples per frame\nhop = ${plan.hop};\nnfft = ${plan.fftSize};\n` +
        windowCode(plan.window, 'L') +
        '\n% Frames every hop samples, with one last frame that ends on the final sample.\n' +
        'starts = 0:hop:N - L;\nif starts(end) ~= N - L\n    starts(end + 1) = N - L;\nend\n' +
        `amplitude = zeros(${last}, numel(starts));\n` +
        'for m = 1:numel(starts)\n' +
        '    X = fft(w .* x(starts(m) + (1:L)), nfft);\n' +
        `    amplitude(:, m) = 2 * abs(X(1:${last})) / sum(w);\nend\n` +
        'amplitude(1, :) = amplitude(1, :) / 2;\n' +
        (plan.fftSize > 1 ? 'amplitude(end, :) = amplitude(end, :) / 2;\n' : '') +
        `f = (0:${last - 1}) * fs / nfft;\n` +
        `centers = ${num(plan.start)} + (starts + (L - 1) / 2) / fs;\n\n` +
        (plan.decibels
          ? 'level = 20 * log10(max(amplitude, 1e-6));\ntop = max(max(level(:)), -119);\n' +
            `imagesc(centers, f, level, [max(-120, top - ${plan.range}), top]);\n`
          : 'imagesc(centers, f, amplitude);\n') +
        `axis xy;\ncolorbar;\nxlabel(${dt ? "'Index n'" : "'Time t (s)'"});\nylabel('Frequency (${unit})');\n${label}`,
    );
  return parts.join('\n');
}
