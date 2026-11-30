import type { Experiment, Domain, Generator, Params } from '../signal-engine/types.ts';
import {
  applyBinary,
  applyUnary,
  createSource,
  createComplexPair,
  defaultView,
  initialExperiment,
  selectSignal,
  updateParams,
} from '../workspace/model.ts';
import { sample, compile } from '../signal-engine/index.ts';
import { chainStages } from '../signal-engine/chain.ts';

export type FoundationSettings = {
  domain: Domain;
  amplitude: number;
  frequency: number;
  phase: number;
  delay: number;
  scale: number;
  center: number;
  cursor: number;
  generator: Generator;
  reverseFirst: boolean;
  preset: TransformationPreset;
  width: number;
  gain: number;
  offset: number;
  gainFirst: boolean;
  decimation: number;
  expansion: number;
  decimateFirst: boolean;
  start: number;
  values: number[];
};
export type TransformationPreset = 'order' | 'scale' | 'amplitude' | 'resampling';

export function foundationDefaults(
  lesson: string,
  domain: Domain = lesson === 'representations' ? 'dt' : 'ct',
): FoundationSettings {
  const dt = domain === 'dt';
  return {
    domain,
    amplitude: 1,
    frequency: dt ? 0.125 : 1,
    phase: 0,
    delay: dt ? 2 : 0.5,
    scale: 1,
    center: lesson === 'transformations' ? 0 : dt ? 2 : 0.35,
    cursor: 0,
    generator: 'sine',
    reverseFirst: false,
    preset: 'order',
    width: dt ? 3 : 1,
    gain: -1.5,
    offset: 0.5,
    gainFirst: true,
    decimation: 2,
    expansion: 3,
    decimateFirst: true,
    start: -2,
    values: [0.25, 1, -0.5, 0.75, -0.25, 0.5],
  };
}
export function transformationSettings(
  preset: TransformationPreset,
  domain: Domain,
): FoundationSettings {
  const settings = foundationDefaults('transformations', domain);
  if (preset === 'resampling' && domain !== 'dt')
    throw new Error('Decimation and zero insertion require a discrete-time sequence.');
  if (preset === 'scale')
    return {
      ...settings,
      preset,
      scale: domain === 'dt' ? -2 : -1.5,
      center: domain === 'dt' ? 1 : 0.75,
    };
  return { ...settings, preset };
}

export function studioPracticeOutputs(exp: Experiment) {
  return exp.nodes.filter((n) => n.domain === exp.domain && n.expression.kind !== 'source');
}

function resolveChainStage(exp: Experiment, stageId?: string): string {
  const stages = chainStages(exp.nodes, exp.selected!);
  return (
    stages.find((s) => s.node.id === stageId)?.node.id ??
    stages.find((s) => s.node.expression.kind !== 'source')?.node.id ??
    stages[0].node.id
  );
}

export function defaultChainStage(exp: Experiment): string {
  return resolveChainStage(exp);
}

export function chainLessonHandoff(
  exp: Experiment,
  stageId: string | undefined,
  mode: 'predict' | 'explore',
): Experiment {
  const chainStage = resolveChainStage(exp, stageId);
  return { ...exp, instruments: { ...exp.instruments, monitor: 'chain', chainStage, chainMode: mode } };
}

/** Practice owns its graph, viewport and instruments until the learner explicitly opens that experiment in Studio. */
export function startStudioPractice(current: Experiment): Experiment | null {
  const outputs = studioPracticeOutputs(current);
  const target = outputs.find((n) => n.id === current.selected) ?? outputs.at(-1);
  if (!target) return null;
  const copy = structuredClone(current);
  const priorStage =
    target.id === current.selected && current.instruments?.monitor === 'chain'
      ? current.instruments.chainStage
      : undefined;
  return chainLessonHandoff({ ...copy, selected: target.id }, priorStage, 'predict');
}

export function foundationExperiment(lesson: string, settings: Partial<FoundationSettings>): Experiment {
  const s = { ...foundationDefaults(lesson, settings.domain), ...settings };
  const domain = s.domain,
    view = defaultView(domain);
  let exp: Experiment = {
    ...initialExperiment(),
    title:
      {
        fundamentals: 'Reading a sinusoid',
        representations: 'Sampling the index axis',
        complex: 'Quadrature projections',
        transformations: 'Order of time operations',
        classification: 'Even and odd decomposition',
      }[lesson] ?? lesson,
    nodes: [],
    selected: null,
    domain,
    view,
  };
  const source = (generator: Generator, params: Params, name: string) => {
    exp = createSource(exp, generator, domain);
    exp = updateParams(exp, exp.selected!, params);
    exp = { ...exp, nodes: exp.nodes.map((n) => (n.id === exp.selected ? { ...n, name } : n)) };
    return exp.selected!;
  };
  if (lesson === 'transformations') {
    const dt = domain === 'dt';
    if (dt) source('sequence', { start: s.start, values: s.values }, 'Original sequence');
    else
      source('triangle', { center: s.center, amplitude: s.amplitude, width: s.width }, 'Original pulse');
    switch (s.preset) {
      case 'order':
        if (s.reverseFirst) {
          exp = applyUnary(exp, 'reverse', 1);
          exp = applyUnary(exp, 'shift', s.delay);
        } else {
          exp = applyUnary(exp, 'shift', s.delay);
          exp = applyUnary(exp, 'reverse', 1);
        }
        // Older foundation settings could also append a final time scale.
        if (s.scale !== 1) exp = applyUnary(exp, 'scale', s.scale);
        break;
      case 'scale':
        exp = applyUnary(exp, 'scale', s.scale);
        break;
      case 'amplitude':
        if (s.gainFirst) {
          exp = applyUnary(exp, 'gain', s.gain);
          exp = applyUnary(exp, 'offset', s.offset);
        } else {
          exp = applyUnary(exp, 'offset', s.offset);
          exp = applyUnary(exp, 'gain', s.gain);
        }
        break;
      case 'resampling':
        if (!dt) throw new Error('Decimation and zero insertion require a discrete-time sequence.');
        if (s.decimateFirst) {
          exp = applyUnary(exp, 'scale', s.decimation);
          exp = applyUnary(exp, 'expand', s.expansion);
        } else {
          exp = applyUnary(exp, 'expand', s.expansion);
          exp = applyUnary(exp, 'scale', s.decimation);
        }
        break;
    }
    const extent = dt
      ? Math.min(
          8191,
          Math.max(
            9,
            Math.ceil(
              (Math.max(Math.abs(s.start), Math.abs(s.start + s.values.length - 1)) +
                (s.preset === 'order' ? Math.abs(s.delay) : 0) +
                1) *
                (s.preset === 'resampling' ? s.expansion : 1),
            ),
          ),
        )
      : Math.max(
          2.5,
          ((Math.abs(s.center) + s.width / 2 + (s.preset === 'order' ? Math.abs(s.delay) : 0)) /
            Math.min(1, Math.abs(s.scale))) *
            1.2,
        );
    exp.view = { ...view, xMin: -extent, xMax: extent };
    exp.title = {
      order: 'Order of time operations',
      scale: 'Signed time scaling',
      amplitude: 'Gain and offset',
      resampling: 'Discrete rate changes',
    }[s.preset];
  } else if (lesson === 'classification') {
    const id = source(
      'rectangle',
      { center: s.center, width: s.width, amplitude: s.amplitude },
      'Original pulse',
    );
    exp = applyUnary(exp, 'even', 1);
    const even = exp.selected!;
    exp = applyUnary(selectSignal(exp, id), 'odd', 1);
    const odd = exp.selected!;
    const sum = applyBinary(selectSignal(exp, even), 'add', odd);
    const extent = Math.max(domain === 'dt' ? 8 : 2, Math.abs(s.center) + s.width / 2 + 0.5);
    exp = {
      ...sum,
      nodes: sum.nodes.map((n) => (n.id === sum.selected ? { ...n, name: 'Reconstruction' } : n)),
      view: { ...view, xMin: -extent, xMax: extent },
    };
  } else if (lesson === 'complex') {
    exp = createComplexPair(exp, 0, s.frequency, domain, s.amplitude, s.phase);
  } else {
    source(
      s.generator,
      { amplitude: s.amplitude, frequency: s.frequency, phase: s.phase },
      s.generator === 'cosine' ? 'Cosine' : 'Sine',
    );
  }
  let amplitude = Math.abs(s.amplitude);
  if (lesson === 'transformations') {
    if (domain === 'dt') amplitude = s.values.reduce((peak, v) => Math.max(peak, Math.abs(v)), 0);
    if (s.preset === 'amplitude')
      amplitude = Math.max(
        amplitude,
        (amplitude + Math.abs(s.offset)) * Math.max(1, Math.abs(s.gain)),
        amplitude * Math.abs(s.gain) + Math.abs(s.offset),
      );
  }
  const extent = Math.min(1e12, Math.max(1.5, amplitude * 1.25));
  exp.view = { ...exp.view, yMin: -extent, yMax: extent };
  return exp;
}
export function phasor(exp: Experiment, t: number) {
  const [a, b] = exp.nodes,
    one = sample(exp.nodes, a.id, 0, 1, 161);
  const imag = compile(exp.nodes, b.id),
    real = compile(exp.nodes, a.id);
  const points = one.map((p) => ({ x: p.y, y: imag(p.x) }));
  return { points, tip: { x: real(t), y: imag(t) } };
}
