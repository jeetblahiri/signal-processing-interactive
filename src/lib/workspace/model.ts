import { advancedNames } from '../signal-engine/advanced.ts';
import type {
  OperationWindow,
  Unary,
  BinaryOp,
  Domain,
  Experiment,
  Generator,
  Params,
  SignalNode,
  UnaryOp,
  Viewport,
} from '../signal-engine/types.ts';
import { defaultParams, validateGraph } from '../signal-engine/index.ts';

export const generatorNames: Record<Generator, string> = {
  sine: 'Sine',
  cosine: 'Cosine',
  exponential: 'Exponential',
  impulse: 'Impulse',
  step: 'Step',
  ramp: 'Ramp',
  rectangle: 'Rectangular pulse',
  triangle: 'Triangular pulse',
  constant: 'Constant',
  parabolic: 'Parabolic ramp',
  signum: 'Signum',
  sinc: 'Sinc',
  pulseTrain: 'Pulse train',
  uniformNoise: 'Seeded uniform noise',
  gaussianNoise: 'Seeded Gaussian noise',
  gaussian: 'Gaussian',
  chirp: 'Chirp',
  quadChirp: 'Quadratic chirp',
  piecewise: 'Piecewise',
  sequence: 'Sequence',
  squareWave: 'Square wave',
  sawtooth: 'Sawtooth',
  triangleWave: 'Triangle wave',
  dampedSine: 'Damped sine',
  twoTone: 'Two-tone',
  wavePacket: 'Wave packet',
  hann: 'Hann window',
  hamming: 'Hamming window',
};
const operationNames: Record<UnaryOp | BinaryOp, string> = {
  ...advancedNames,
  gain: 'Amplitude scaling',
  offset: 'Amplitude shift',
  shift: 'Time shift',
  reverse: 'Time reversal',
  scale: 'Time scaling',
  expand: 'Expansion',
  even: 'Even component',
  odd: 'Odd component',
  add: 'Sum',
  subtract: 'Difference',
  multiply: 'Product',
};
const colors = ['#aa92ff', '#50d5c2', '#ffb56a', '#f991bb', '#76bbff', '#d7df71', '#ed89ff', '#78e098'];
const subscripts = '₀₁₂₃₄₅₆₇₈₉';
function symbol(index: number) {
  return (
    'x' +
    String(index)
      .split('')
      .map((digit) => subscripts[Number(digit)])
      .join('')
  );
}

export function defaultView(domain: Domain): Viewport {
  return { xMin: domain === 'ct' ? -1.5 : -12, xMax: domain === 'ct' ? 1.5 : 12, yMin: -1.5, yMax: 1.5 };
}

/** A saved stage belongs to the output being walked. Preserve older experiments without instrument settings. */
function withChainStage(exp: Experiment, stage?: string): Experiment {
  if (!exp.instruments || exp.instruments.chainStage === stage) return exp;
  const instruments = { ...exp.instruments };
  if (stage === undefined) delete instruments.chainStage;
  else instruments.chainStage = stage;
  return { ...exp, instruments };
}

function followSamplingSelection(exp: Experiment): Experiment {
  const settings = exp.instruments?.sampling;
  if (exp.instruments?.monitor !== 'sampling' || !settings || exp.domain !== 'ct' || !exp.selected)
    return exp;
  const source = 'signal:' + exp.selected;
  return source === settings.source
    ? exp
    : { ...exp, instruments: { ...exp.instruments, sampling: { ...settings, source } } };
}

function addNode(
  exp: Experiment,
  domain: Domain,
  name: string,
  expression: SignalNode['expression'],
): Experiment {
  const occupiedIds = new Set(exp.nodes.map((node) => node.id));
  const occupiedSymbols = new Set(exp.nodes.map((node) => node.symbol));
  let index = 1;
  while (occupiedIds.has('s' + index) || occupiedSymbols.has(symbol(index))) index++;
  const node: SignalNode = {
    id: 's' + index,
    symbol: symbol(index),
    name,
    color: colors[(index - 1) % colors.length],
    visible: true,
    domain,
    expression,
  };
  const nodes = [...exp.nodes, node];
  validateGraph(nodes);
  const next = withChainStage(
    {
      ...exp,
      domain,
      view: exp.domain === domain ? exp.view : defaultView(domain),
      nodes,
      selected: node.id,
    },
    exp.instruments?.monitor === 'chain' ? node.id : undefined,
  );
  return exp.instruments?.sampling?.source === 'tone' ? next : followSamplingSelection(next);
}

export function initialExperiment(): Experiment {
  const domain = 'ct';
  const empty: Experiment = {
    version: 1,
    title: 'Harmonic study',
    nodes: [],
    domain,
    view: defaultView(domain),
    selected: null,
  };
  const carrier = addNode(empty, domain, 'Carrier', {
    kind: 'source',
    generator: 'sine',
    params: { amplitude: 1, frequency: 1, phase: 0 },
  });
  const experiment = addNode(carrier, domain, 'Reference', {
    kind: 'source',
    generator: 'cosine',
    params: { amplitude: 0.65, frequency: 0.5, phase: 0 },
  });
  return { ...experiment, selected: carrier.selected };
}

export function createSource(exp: Experiment, generator: Generator, domain: Domain): Experiment {
  const target = generator === 'sequence' ? 'dt' : domain;
  return addNode(exp, target, generatorNames[generator], {
    kind: 'source',
    generator,
    params: defaultParams(generator, target),
  });
}

/**
 * Build the real and imaginary projections of A exp((growth + j 2π f)x + jφ).
 * A common real envelope becomes a shared ancestor when the growth rate is nonzero.
 */
export function createComplexPair(
  exp: Experiment,
  growth = 0,
  frequency?: number,
  domain: Domain = exp.domain,
  amplitude = 1,
  phase = 0,
): Experiment {
  const params = { amplitude, frequency: frequency ?? (domain === 'ct' ? 1 : 0.125), phase };
  const realPart = addNode(exp, domain, growth === 0 ? 'Real projection' : 'Cosine component', {
    kind: 'source',
    generator: 'cosine',
    params: { ...params },
  });
  const imaginary = addNode(realPart, domain, growth === 0 ? 'Imaginary projection' : 'Sine component', {
    kind: 'source',
    generator: 'sine',
    params: { ...params },
  });
  if (growth === 0) return { ...imaginary, selected: realPart.selected };
  const envelope = addNode(imaginary, domain, 'Exponential envelope', {
    kind: 'source',
    generator: 'exponential',
    params: { amplitude: 1, rate: growth },
  });
  const realProjection = addNode(envelope, domain, 'Real projection', {
    kind: 'binary',
    op: 'multiply',
    left: envelope.selected!,
    right: realPart.selected!,
  });
  const result = addNode(realProjection, domain, 'Imaginary projection', {
    kind: 'binary',
    op: 'multiply',
    left: envelope.selected!,
    right: imaginary.selected!,
  });
  const intermediates = new Set([envelope.selected, realPart.selected, imaginary.selected]);
  return {
    ...result,
    selected: realProjection.selected,
    nodes: result.nodes.map((n) => (intermediates.has(n.id) ? { ...n, visible: false } : n)),
  };
}

function findNode(exp: Experiment, id: string | null): SignalNode {
  const node = exp.nodes.find((item) => item.id === id);
  if (!node) throw new Error('Select a signal in the workspace first.');
  return node;
}

export function applyUnary(
  exp: Experiment,
  op: UnaryOp,
  value: number,
  details: Pick<Unary, 'origin' | 'window'> = {},
): Experiment {
  const parent = findNode(exp, exp.selected);
  return addNode(exp, parent.domain, operationNames[op], {
    kind: 'unary',
    op,
    input: parent.id,
    value,
    ...details,
  });
}

export function applyBinary(
  exp: Experiment,
  op: BinaryOp,
  rightId: string,
  window?: OperationWindow,
): Experiment {
  const left = findNode(exp, exp.selected);
  const right = findNode(exp, rightId);
  if (left.domain !== right.domain) throw new Error('Choose two signals in the same time domain.');
  return addNode(exp, left.domain, operationNames[op], {
    kind: 'binary',
    op,
    left: left.id,
    right: right.id,
    ...(window ? { window } : {}),
  });
}

export function updateParams(exp: Experiment, id: string, params: Params): Experiment {
  const node = findNode(exp, id);
  if (node.expression.kind !== 'source')
    throw new Error('Only source signals have generator parameters.');
  const expression = {
    ...node.expression,
    params: { ...node.expression.params, ...structuredClone(params) },
  };
  const nodes = exp.nodes.map((item) => (item.id === id ? { ...node, expression } : item));
  validateGraph(nodes);
  return { ...exp, nodes };
}

export function setDomain(exp: Experiment, domain: Domain): Experiment {
  if (domain === exp.domain) return exp;
  const selected = exp.nodes.find((item) => item.domain === domain)?.id ?? null;
  const next = withChainStage({ ...exp, domain, selected, view: defaultView(domain) });
  if (
    next.instruments?.convolutionPosition === undefined &&
    next.instruments?.convolutionTarget === undefined
  )
    return next;
  const instruments = { ...next.instruments };
  delete instruments.convolutionPosition;
  delete instruments.convolutionTarget;
  return { ...next, instruments };
}

export function selectSignal(exp: Experiment, id: string): Experiment {
  const node = findNode(exp, id);
  if (exp.selected === id && exp.domain === node.domain) return followSamplingSelection(exp);
  return followSamplingSelection(withChainStage({ ...setDomain(exp, node.domain), selected: id }));
}

export function toggleVisible(exp: Experiment, id: string): Experiment {
  findNode(exp, id);
  return {
    ...exp,
    nodes: exp.nodes.map((node) => (node.id === id ? { ...node, visible: !node.visible } : node)),
  };
}

export function removeSignal(exp: Experiment, id: string): Experiment {
  findNode(exp, id);
  const dependent = exp.nodes.find(
    ({ expression }) =>
      (expression.kind === 'unary' && expression.input === id) ||
      (expression.kind === 'binary' && (expression.left === id || expression.right === id)),
  );
  if (dependent)
    throw new Error(
      'Remove ' + dependent.symbol + ' (' + dependent.name + ') before removing its input.',
    );
  const nodes = exp.nodes.filter((node) => node.id !== id);
  const selected =
    exp.selected === id ? (nodes.find((node) => node.domain === exp.domain)?.id ?? null) : exp.selected;
  const next = { ...exp, nodes, selected };
  if (next.instruments?.sampling?.source === 'signal:' + id) {
    next.instruments = {
      ...next.instruments,
      sampling: { ...next.instruments.sampling, source: 'tone' },
    };
  }
  if (next.instruments?.convolutionTarget === id) {
    next.instruments = { ...next.instruments };
    delete next.instruments.convolutionTarget;
    delete next.instruments.convolutionPosition;
  }
  return exp.instruments?.chainStage === id || exp.selected !== selected ? withChainStage(next) : next;
}

export type History = { past: Experiment[]; present: Experiment; future: Experiment[]; group?: string };
export type HistoryAction =
  | { type: 'commit'; next: Experiment; group?: string }
  | { type: 'reset'; next: Experiment }
  | { type: 'undo' | 'redo' | 'finish' };

export function createHistory(exp: Experiment): History {
  return { present: exp, past: [], future: [] };
}

export function historyReducer(history: History, action: HistoryAction): History {
  switch (action.type) {
    case 'reset':
      return createHistory(action.next);
    case 'finish':
      return history.group === undefined ? history : { ...history, group: undefined };
    case 'undo': {
      const previous = history.past.at(-1);
      if (!previous) return history;
      return {
        present: previous,
        past: history.past.slice(0, -1),
        future: [history.present, ...history.future],
      };
    }
    case 'redo': {
      const next = history.future[0];
      if (!next) return history;
      return {
        present: next,
        past: [...history.past, history.present],
        future: history.future.slice(1),
      };
    }
    case 'commit': {
      if (action.next === history.present) return history;
      const coalesce = action.group !== undefined && history.group === action.group;
      return {
        present: action.next,
        past: coalesce ? history.past : [...history.past.slice(-99), history.present],
        future: [],
        group: action.group,
      };
    }
  }
}
