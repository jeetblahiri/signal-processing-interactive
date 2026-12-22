import { makeGenerator, paramSpecs, validateParams } from '../signal-engine/generators.ts';
import { sample } from '../signal-engine/numerical.ts';
import { validateGraph } from '../signal-engine/graph.ts';
import type {
  Domain,
  Experiment,
  Generator,
  Params,
  ParamSpec,
  SignalNode,
  Source,
} from '../signal-engine/types.ts';
import { createSource, updateParams } from './model.ts';

/**
 * Instructor Challenge Mode. An instructor hides some parameters of one source signal and
 * shares the workspace. The student measures the plots, predicts the hidden values and
 * submits, which reveals and grades them. Everything here is plain data and pure functions.
 *
 * The hidden values travel inside the experiment. They are kept out of the interface, not
 * encrypted, so this suits teaching rather than examinations.
 */
export type Challenge = {
  /** The source node whose parameters are hidden. */
  target: string;
  /** The parameter keys to predict. */
  hidden: string[];
  /** The instructor's question. */
  prompt: string;
  /** Accepted relative error, such as 0.05 for 5%. */
  tolerance: number;
  /** The target's own name, restored when the values are revealed. */
  name: string;
  /** The submitted prediction. Present once the values are revealed; empty when skipped. */
  answers?: Record<string, number>;
};

export const CHALLENGE_NAME = 'Mystery signal';
export const CHALLENGE_TOLERANCES = [0.02, 0.05, 0.1, 0.2] as const;
export const MAX_PROMPT = 280;

type SourceNode = SignalNode & { expression: Source };
const isSource = (node?: SignalNode): node is SourceNode => node?.expression.kind === 'source';
/** Free-form data and random seeds cannot be read back from a plot. */
const unsupported: Generator[] = ['sequence', 'piecewise', 'uniformNoise', 'gaussianNoise'];
const periodic: Generator[] = ['squareWave', 'pulseTrain', 'sawtooth', 'triangleWave'];
const phased: Generator[] = ['sine', 'cosine', 'dampedSine', 'wavePacket', 'chirp', 'quadChirp'];

const object = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);
const text = (v: unknown, max: number): v is string =>
  typeof v === 'string' &&
  v.trim().length > 0 &&
  v.length <= max &&
  !/[\uD800-\uDFFF]/u.test(v) &&
  !Array.from(v).some((c) => c.charCodeAt(0) < 32);

/** Checks the stored record on its own; validateChallenge checks it against the signals. */
export function isChallenge(value: unknown): value is Challenge {
  return (
    object(value) &&
    Object.keys(value).every((k) =>
      ['target', 'hidden', 'prompt', 'tolerance', 'name', 'answers'].includes(k),
    ) &&
    text(value.target, 96) &&
    text(value.name, 160) &&
    text(value.prompt, MAX_PROMPT) &&
    typeof value.tolerance === 'number' &&
    value.tolerance > 0 &&
    value.tolerance <= 0.5 &&
    Array.isArray(value.hidden) &&
    value.hidden.length > 0 &&
    value.hidden.length <= 6 &&
    new Set(value.hidden).size === value.hidden.length &&
    value.hidden.every((k) => text(k, 32)) &&
    (value.answers === undefined ||
      (object(value.answers) &&
        Object.entries(value.answers).every(
          ([k, v]) => (value.hidden as string[]).includes(k) && Number.isFinite(v),
        )))
  );
}

/** The challenge is still open: its target's values must stay hidden. */
export function openChallenge(exp: Experiment): Challenge | undefined {
  const c = exp.instruments?.challenge;
  return c && c.answers === undefined ? c : undefined;
}

export function challengeTarget(exp: Experiment): SourceNode | undefined {
  const node = exp.nodes.find((n) => n.id === exp.instruments?.challenge?.target);
  return isSource(node) ? node : undefined;
}

const numeric = (params: Params) => params as Record<string, number>;

/**
 * Parameters a student can recover from the signal itself. A silent signal shows nothing,
 * and a frequency outside the slider's range has an alias that looks the same.
 */
export function challengeParams(node: SignalNode | undefined): ParamSpec[] {
  if (!isSource(node)) return [];
  const { generator } = node.expression;
  if (unsupported.includes(generator)) return [];
  const p = numeric(node.expression.params),
    dt = node.domain === 'dt';
  if (p.amplitude === 0) return [];
  const top = dt ? 0.5 : Infinity;
  const ambiguous = (f: number) => !(f > 0 && f < top);
  if (p.frequency !== undefined && ambiguous(p.frequency)) return [];
  if (
    generator === 'twoTone' &&
    (p.amplitude2 === 0 || ambiguous(p.frequency2) || p.frequency === p.frequency2)
  )
    return [];
  // A wave that never switches level has no visible cycle.
  if (p.duty === 0 || p.duty === 1) return [];
  return paramSpecs(generator, node.domain);
}

export const challengeSources = (exp: Experiment) =>
  exp.nodes.filter((n) => n.domain === exp.domain && challengeParams(n).length > 0);

export function validateChallenge(exp: Experiment): void {
  const c = exp.instruments?.challenge;
  if (!c) return;
  const allowed = challengeParams(exp.nodes.find((n) => n.id === c.target)).map((s) => s.key);
  if (!c.hidden.every((k) => allowed.includes(k)))
    throw new Error('The challenge does not match the signals in this experiment.');
}

const rename = (exp: Experiment, id: string, name: string): Experiment => ({
  ...exp,
  nodes: exp.nodes.map((n) => (n.id === id ? { ...n, name } : n)),
});

export function createChallenge(
  exp: Experiment,
  options: { target: string; hidden: string[]; prompt: string; tolerance?: number },
): Experiment {
  const node = exp.nodes.find((n) => n.id === options.target);
  const specs = challengeParams(node);
  if (!node || !specs.length)
    throw new Error('Choose a source signal whose parameters can be read from its plot.');
  const hidden = specs.map((s) => s.key).filter((k) => options.hidden.includes(k));
  if (!hidden.length) throw new Error('Hide at least one parameter for the student to predict.');
  const challenge: Challenge = {
    target: node.id,
    hidden,
    prompt: options.prompt.replace(/\s+/g, ' ').trim(),
    tolerance: options.tolerance ?? 0.05,
    name: node.name,
  };
  if (!isChallenge(challenge))
    throw new Error('Write a question of 1–' + MAX_PROMPT + ' characters for the student.');
  const current = exp.instruments ?? {};
  // Keep only settings that work without the answer; an example guide could give it away.
  return {
    ...exp,
    nodes: exp.nodes.map((n) => (n.id === node.id ? { ...n, name: CHALLENGE_NAME, visible: true } : n)),
    domain: node.domain,
    selected: node.id,
    instruments: {
      monitor: current.monitor === 'frequency' ? 'frequency' : 'time',
      ...(current.tool === 'measure' ? { tool: 'measure' as const } : {}),
      ...(current.frequency ? { frequency: current.frequency } : {}),
      ...(current.cursors ? { cursors: current.cursors } : {}),
      challenge,
    },
  };
}

export type ChallengeResult = {
  key: string;
  label: string;
  unit: string;
  actual: number;
  /** Undefined when the student asked for the answer instead. */
  predicted?: number;
  correct: boolean;
};

const mod = (x: number, m: number) => ((x % m) + m) % m;
/** Distance between two points on a circle of circumference m. */
const around = (a: number, b: number, m: number) => {
  const d = mod(a - b, m);
  return Math.min(d, m - d);
};
const wrapPhase = (degrees: number) => {
  const p = mod(degrees, 360);
  return p > 180 ? p - 360 : p;
};
/** Samples per cycle at the high level of a discrete pulse wave. */
const highCount = (duty: number, period: number) => Math.ceil(duty * period - 1e-9);

/** Parameter sets that draw exactly the same signal as `p`. */
function equivalents(generator: Generator, domain: Domain, p: Record<string, number>) {
  const out = [p];
  const flip = (q: Record<string, number>, a: string, phase: string) => ({
    ...q,
    [a]: -q[a],
    [phase]: wrapPhase(q[phase] + 180),
  });
  if (phased.includes(generator)) out.push(flip(p, 'amplitude', 'phase'));
  if (generator === 'triangleWave') {
    const half = p.period / 2;
    if (domain === 'ct' || Number.isInteger(half))
      out.push({ ...p, amplitude: -p.amplitude, center: p.center + half });
  }
  if (generator === 'squareWave') {
    const high = domain === 'dt' ? highCount(p.duty, p.period) : p.duty * p.period;
    if (high > 0 && high < p.period)
      out.push({
        ...p,
        amplitude: -p.amplitude,
        duty: 1 - high / p.period,
        center: p.center + high,
      });
  }
  if (generator === 'twoTone') {
    const swap = (q: Record<string, number>) => ({
      amplitude: q.amplitude2,
      frequency: q.frequency2,
      phase: q.phase2,
      amplitude2: q.amplitude,
      frequency2: q.frequency,
      phase2: q.phase,
    });
    out.push(flip(p, 'amplitude', 'phase'), flip(p, 'amplitude2', 'phase2'));
    out.push(flip(out[1], 'amplitude2', 'phase2'));
    out.push(...out.map(swap));
  }
  return out;
}

function accepts(
  spec: ParamSpec,
  node: SourceNode,
  actual: Record<string, number>,
  predicted: number,
  tolerance: number,
): boolean {
  const { generator } = node.expression,
    { key } = spec,
    dt = node.domain === 'dt',
    value = actual[key];
  if (key === 'phase' || key === 'phase2')
    return around(predicted, value, 360) <= Math.max(spec.step, 180 * tolerance) + 1e-9;
  if (dt && generator === 'rectangle' && key === 'width')
    return predicted > 0 && Math.floor(predicted / 2) === Math.floor(value / 2);
  if (dt && key === 'duty')
    return highCount(predicted, actual.period) === highCount(value, actual.period);
  const cyclic = key === 'center' && periodic.includes(generator);
  const error = cyclic ? around(predicted, value, actual.period) : Math.abs(predicted - value);
  // A sample index or count is either right or wrong.
  if (dt && spec.step === 1 && spec.unit === 'samples') return error < 1e-9;
  const scale = cyclic ? actual.period / 2 : Math.abs(value);
  return error <= Math.max(spec.step, tolerance * scale) + 1e-9;
}

/** Compare a prediction with the hidden values, accepting any description of the same signal. */
export function gradeChallenge(
  exp: Experiment,
  answers: Record<string, number> | undefined = exp.instruments?.challenge?.answers,
): ChallengeResult[] {
  const c = exp.instruments?.challenge,
    node = challengeTarget(exp);
  if (!c || !node) throw new Error('This experiment has no challenge to grade.');
  const p = numeric(node.expression.params);
  const specs = challengeParams(node).filter((s) => c.hidden.includes(s.key));
  const given = answers ?? {};
  // An equivalent description must agree with the values the student could already see.
  const candidates = equivalents(node.expression.generator, node.domain, p).filter((q) =>
    Object.keys(p).every((k) => c.hidden.includes(k) || Math.abs(q[k] - p[k]) < 1e-9),
  );
  const mark = (actual: Record<string, number>): ChallengeResult[] =>
    specs.map((spec) => {
      const predicted: number | undefined = given[spec.key];
      return {
        key: spec.key,
        label: spec.label,
        unit: spec.unit,
        actual: Number(actual[spec.key].toPrecision(12)),
        predicted,
        correct: predicted !== undefined && accepts(spec, node, actual, predicted, c.tolerance),
      };
    });
  const score = (r: ChallengeResult[]) => r.filter((x) => x.correct).length;
  return candidates.map(mark).reduce((best, r) => (score(r) > score(best) ? r : best));
}

/** Reveal the values and record the prediction. An empty prediction means "show the answer". */
export function submitChallenge(exp: Experiment, answers: Record<string, number>): Experiment {
  const c = openChallenge(exp),
    node = challengeTarget(exp);
  if (!c || !node) throw new Error('This experiment has no open challenge.');
  const keys = Object.keys(answers);
  if (keys.length && !c.hidden.every((k) => Number.isFinite(answers[k])))
    throw new Error('Enter a number for every hidden value.');
  if (keys.length)
    validateParams(node.expression.generator, node.domain, { ...node.expression.params, ...answers });
  return {
    ...rename(exp, node.id, c.name),
    instruments: { ...exp.instruments, challenge: { ...c, answers } },
  };
}

/** Remove a finished challenge and keep the revealed workspace. */
export function closeChallenge(exp: Experiment): Experiment {
  if (openChallenge(exp)) throw new Error('Submit a prediction or show the answer first.');
  const instruments = { ...exp.instruments };
  delete instruments.challenge;
  return { ...exp, instruments };
}

function predictedParams(exp: Experiment): Params | null {
  const c = exp.instruments?.challenge,
    node = challengeTarget(exp);
  if (!c?.answers || !node || !Object.keys(c.answers).length) return null;
  return { ...node.expression.params, ...c.answers };
}

/** Root-mean-square error of the predicted waveform over the view, relative to the signal's RMS. */
export function predictionError(exp: Experiment): number | null {
  const node = challengeTarget(exp),
    params = predictedParams(exp);
  if (!node || !params) return null;
  const guess = makeGenerator(node.expression.generator, node.domain, params);
  const points = sample(exp.nodes, node.id, exp.view.xMin, exp.view.xMax, 1025);
  let error = 0,
    total = 0;
  for (const { x, y } of points) {
    error += (guess(x) - y) ** 2;
    total += y * y;
  }
  return total > 0 && Number.isFinite(error) ? Math.sqrt(error / total) : null;
}

/** Add the prediction as its own signal so both waveforms share one plot. */
export function overlayPrediction(exp: Experiment): Experiment {
  const node = challengeTarget(exp),
    params = predictedParams(exp);
  if (!node || !params) throw new Error('Submit a prediction before overlaying it.');
  const added = createSource(exp, node.expression.generator, node.domain);
  const next = updateParams(added, added.selected!, params);
  return rename({ ...next, view: exp.view, selected: node.id }, next.selected!, 'My prediction');
}

/**
 * The workspace without the hidden signal or anything built from it, for views that would
 * print its values, such as lesson input lists.
 */
export function concealChallenge(exp: Experiment): Experiment {
  const c = openChallenge(exp);
  if (!c) return exp;
  const secret = new Set([c.target]);
  // Inputs always precede the operations that use them.
  for (const { id, expression: e } of exp.nodes)
    if (
      (e.kind === 'unary' && secret.has(e.input)) ||
      (e.kind === 'binary' && (secret.has(e.left) || secret.has(e.right)))
    )
      secret.add(id);
  const nodes = exp.nodes.filter((n) => !secret.has(n.id));
  validateGraph(nodes);
  const selected =
    exp.selected && !secret.has(exp.selected)
      ? exp.selected
      : (nodes.find((n) => n.domain === exp.domain)?.id ?? null);
  return {
    version: exp.version,
    title: exp.title,
    nodes,
    domain: exp.domain,
    view: exp.view,
    selected,
  };
}
