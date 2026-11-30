import type { ConvolutionOrientation } from '../workspace/instruments.ts';
import type {
  Domain,
  Experiment,
  Generator,
  OperationWindow,
  Params,
  SignalNode,
} from '../signal-engine/types.ts';
import type { FiniteSequence } from '../systems/finite.ts';
import { applyBinary, createSource, selectSignal, updateParams } from '../workspace/model.ts';
import {
  convolutionPosition,
  isConvolutionNode,
  showConvolution,
  type ConvolutionNode,
} from '../workspace/convolution.ts';

export const convolutionPresets: Record<string, string> = {
  bipolar: 'Biphasic pulse',
  rectangle: 'Rectangular pulse',
  triangle: 'Triangular pulse',
  decay: 'Causal exponential',
  sine: 'Sine wave',
  impulse: 'Impulse',
  gaussian: 'Gaussian',
  step: 'Unit step',
};
export const defaultConvolutionSequences = {
  x: { start: -1, values: [1, 2, -1] },
  h: { start: 0, values: [1, -0.5] },
};
export type ConvolutionMode = 'predict' | 'explore';
export type { ConvolutionOrientation } from '../workspace/instruments.ts';

function empty(domain: Domain, window: OperationWindow, nodes: SignalNode[] = []): Experiment {
  const low = 2 * window.min,
    high = 2 * window.max;
  return {
    version: 1,
    title: domain === 'ct' ? 'Continuous convolution' : 'Discrete convolution',
    nodes,
    selected: null,
    domain,
    view: {
      xMin: low === high ? low - 1 : low,
      xMax: low === high ? high + 1 : high,
      yMin: -2.5,
      yMax: 2.5,
    },
  };
}
function named(exp: Experiment, name: string): Experiment {
  return { ...exp, nodes: exp.nodes.map((n) => (n.id === exp.selected ? { ...n, name } : n)) };
}
function source(exp: Experiment, generator: Generator, params: Params, name: string) {
  const next = createSource(exp, generator, exp.domain);
  return named(updateParams(next, next.selected!, params), name);
}
/** Retain the original graph references for selected live operands, including their intermediate stages. */
function referencedNodes(nodes: SignalNode[], keys: string[]) {
  const byId = new Map(nodes.map((n) => [n.id, n])),
    keep = new Set<string>();
  function collect(id: string) {
    const node = byId.get(id);
    if (!node || node.domain !== 'ct')
      throw new Error('Choose an available continuous-time Studio signal.');
    if (keep.has(id)) return;
    keep.add(id);
    const e = node.expression;
    if (e.kind === 'unary') collect(e.input);
    if (e.kind === 'binary') {
      collect(e.left);
      collect(e.right);
    }
  }
  for (const key of keys) if (key.startsWith('signal:')) collect(key.slice(7));
  return nodes.filter((n) => keep.has(n.id));
}
function continuousOperand(exp: Experiment, key: string, role: string): Experiment {
  if (key.startsWith('signal:')) return selectSignal(exp, key.slice(7));
  if (!Object.hasOwn(convolutionPresets, key))
    throw new Error('Choose an available convolution preset.');
  const name = role + ' · ' + convolutionPresets[key];
  if (key === 'bipolar')
    return source(
      exp,
      'piecewise',
      {
        segments: [
          { start: -1, end: 0, slope: 0, intercept: -0.5 },
          { start: 0, end: 1, slope: 0, intercept: 1 },
        ],
      },
      name,
    );
  // The causal envelope at zero carrier frequency and 90° phase equals exp(−t)u(t) at every finite input.
  if (key === 'decay')
    return source(
      exp,
      'dampedSine',
      { amplitude: 1, frequency: 0, phase: 90, center: 0, decay: 1 },
      name,
    );
  const p: Params = {};
  if (key === 'rectangle') {
    p.width = 1;
    p.center = 0.5;
  }
  if (key === 'sine') p.frequency = 0.5;
  return source(exp, key as Generator, p, name);
}

function connect(leftId: string, right: Experiment, window: OperationWindow): Experiment {
  const rightId = right.selected!;
  const result = named(
    applyBinary(selectSignal(right, leftId), 'convolve', rightId, window),
    'Convolution output',
  );
  return {
    ...result,
    nodes: result.nodes.map((n) => ({
      ...n,
      visible: [leftId, rightId, result.selected].includes(n.id),
    })),
  };
}

export function ctConvolutionLesson(
  nodes: SignalNode[],
  xKey: string,
  hKey: string,
  window: OperationWindow,
): Experiment {
  const base = empty('ct', window, referencedNodes(nodes, [xKey, hKey]));
  const x = continuousOperand(base, xKey, 'Input');
  const h = continuousOperand(x, hKey, 'Kernel');
  return connect(x.selected!, h, window);
}

export function dtConvolutionLesson(x: FiniteSequence, h: FiniteSequence): Experiment {
  const min = Math.min(x.start, h.start),
    max = Math.max(x.start + x.values.length - 1, h.start + h.values.length - 1);
  const window = { min, max, cells: max - min + 1 },
    base = empty('dt', window);
  const first = source(base, 'sequence', { start: x.start, values: x.values }, 'Input sequence');
  const second = source(first, 'sequence', { start: h.start, values: h.values }, 'Kernel sequence');
  return connect(first.selected!, second, window);
}

function outputNode(exp: Experiment): ConvolutionNode {
  const node = exp.nodes.find((n) => n.id === exp.selected);
  if (!isConvolutionNode(node))
    throw new Error('Select the convolution output before opening this experiment.');
  return node;
}
export function convolutionLessonPosition(exp: Experiment, position: number): number {
  const target = outputNode(exp);
  return convolutionPosition(
    target.expression.window,
    target.domain,
    Number.isFinite(position) ? position : undefined,
  );
}
export function convolutionHandoff(
  exp: Experiment,
  position: number,
  mode: ConvolutionMode,
  orientation: ConvolutionOrientation = 'slide',
): Experiment {
  const next = showConvolution(exp, outputNode(exp), Number.isFinite(position) ? position : undefined);
  return {
    ...next,
    instruments: { ...next.instruments, convolutionMode: mode, convolutionOrientation: orientation },
  };
}

/** A ready-to-inspect signed overlap, with both operands and the result stored as editable graph nodes. */
export function workedConvolution(domain: Domain): Experiment {
  const model =
    domain === 'ct'
      ? ctConvolutionLesson([], 'rectangle', 'bipolar', { min: -2, max: 2, cells: 120 })
      : dtConvolutionLesson(defaultConvolutionSequences.x, defaultConvolutionSequences.h);
  return convolutionHandoff(model, domain === 'ct' ? 0.5 : 0, 'predict');
}
