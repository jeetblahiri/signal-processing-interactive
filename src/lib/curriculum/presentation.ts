import { chainStages } from '../signal-engine/chain.ts';
import type { Experiment } from '../signal-engine/types.ts';
import { openChallenge } from '../workspace/challenge.ts';
import { convolutionPosition, currentConvolution } from '../workspace/convolution.ts';
import type { StudioInstruments } from '../workspace/instruments.ts';
import { selectSignal } from '../workspace/model.ts';
import { studioSamplingSettings } from '../workspace/sampling.ts';
import { lessons } from './lessons.ts';
import { theory, type LessonTheory } from './theory.ts';

/**
 * Presentation mode: what each arrow key does and what each slide holds. Left and right move
 * through the material; up and down change the Studio view or the lesson.
 */
export type Step = { dx: -1 | 0 | 1; dy: -1 | 0 | 1 };
/** Page Up and Page Down are the keys that handheld presenters send. */
export function presentationStep(key: string): Step | null {
  switch (key) {
    case 'ArrowRight':
    case 'PageDown':
      return { dx: 1, dy: 0 };
    case 'ArrowLeft':
    case 'PageUp':
      return { dx: -1, dy: 0 };
    case 'ArrowDown':
      return { dx: 0, dy: 1 };
    case 'ArrowUp':
      return { dx: 0, dy: -1 };
    default:
      return null;
  }
}

type Monitor = NonNullable<StudioInstruments['monitor']>;
export const viewNames: Record<Monitor, string> = {
  time: 'Waveform',
  frequency: 'Frequency',
  chain: 'Chain',
  convolution: 'Convolution',
  sampling: 'Sampling',
};
/** The views that apply now. An open challenge keeps only those that do not print its answer. */
export function presentationViews(exp: Experiment): Monitor[] {
  if (openChallenge(exp)) return ['time', 'frequency'];
  return [
    'time',
    'frequency',
    'chain',
    'convolution',
    ...(exp.domain === 'ct' ? ['sampling' as const] : []),
  ];
}

/** Signals on screen, plus the selected one if it is hidden. */
const shown = (exp: Experiment) =>
  exp.nodes.filter((n) => n.domain === exp.domain && (n.visible || n.id === exp.selected));

/** The item that left and right step through, counted from 1. */
export type Position = { label: string; index: number; count: number };
export function studioPosition(exp: Experiment): Position | null {
  if (exp.instruments?.monitor === 'chain' && exp.selected) {
    const stages = chainStages(exp.nodes, exp.selected),
      i = stages.findIndex((s) => s.node.id === exp.instruments?.chainStage);
    return { label: 'Stage', index: Math.max(0, i) + 1, count: stages.length };
  }
  const list = shown(exp),
    i = list.findIndex((n) => n.id === exp.selected);
  return i < 0 ? null : { label: 'Signal', index: i + 1, count: list.length };
}

/** One arrow press in the Studio. Returns the same experiment at either end. */
export function stepStudio(exp: Experiment, { dx, dy }: Step): Experiment {
  const config = exp.instruments ?? {},
    monitor = config.monitor ?? 'time';
  if (dy) {
    const views = presentationViews(exp),
      next = views[views.indexOf(monitor) + dy];
    if (!next) return exp;
    return {
      ...exp,
      instruments: {
        ...config,
        monitor: next,
        ...(next === 'sampling' ? { sampling: studioSamplingSettings(exp) } : {}),
      },
    };
  }
  if (monitor === 'chain' && exp.selected) {
    const stages = chainStages(exp.nodes, exp.selected);
    const i = Math.max(
      0,
      stages.findIndex((s) => s.node.id === config.chainStage),
    );
    const next = stages[i + dx];
    return next ? { ...exp, instruments: { ...config, chainStage: next.node.id } } : exp;
  }
  const output = monitor === 'convolution' ? currentConvolution(exp) : undefined;
  if (output) {
    const w = output.expression.window,
      at = convolutionPosition(w, output.domain, config.convolutionPosition);
    // Forty presses cross the whole output, or one press per sample.
    const move = output.domain === 'dt' ? 1 : (w.max - w.min) / 20;
    const position = convolutionPosition(w, output.domain, Number((at + dx * move).toPrecision(12)));
    if (position === at && config.convolutionOrientation === 'slide') return exp;
    return {
      ...exp,
      instruments: {
        ...config,
        convolutionTarget: output.id,
        convolutionPosition: position,
        convolutionOrientation: 'slide',
      },
    };
  }
  const list = shown(exp),
    next = list[list.findIndex((n) => n.id === exp.selected) + dx];
  return next && next.id !== exp.selected ? selectSignal(exp, next.id) : exp;
}

export type Slide =
  | { kind: 'title'; heading: string; text: string }
  | { kind: 'concept'; heading: string; text: string }
  | { kind: 'equations'; heading: string; equations: LessonTheory['equations'] }
  | { kind: 'experiment'; heading: string }
  | { kind: 'example'; heading: string; text: string }
  | {
      kind: 'question';
      heading: string;
      text: string;
      options: string[];
      correct: number;
      answer: string;
    }
  | { kind: 'takeaways'; heading: string; items: string[] };

/** A lesson as slides, in the order of its page. */
export function lessonSlides(id: string): Slide[] {
  const lesson = lessons.find((l) => l.id === id),
    t = theory[id];
  if (!lesson || !t) throw new Error('Choose a lesson from the course.');
  return [
    { kind: 'title', heading: lesson.title, text: t.bigIdea },
    ...t.concepts.map((c): Slide => ({ kind: 'concept', heading: c.title, text: c.body })),
    { kind: 'equations', heading: 'Key equations', equations: t.equations },
    { kind: 'experiment', heading: 'Interactive experiment' },
    { kind: 'example', heading: 'Worked example', text: lesson.example },
    {
      kind: 'question',
      heading: 'Knowledge check',
      text: lesson.question,
      options: [...lesson.options],
      correct: lesson.correct,
      answer: lesson.rationale,
    },
    { kind: 'takeaways', heading: 'Key takeaways', items: t.takeaways },
  ];
}

export type SlidePosition = { lesson: string; slide: number };
/** Left and right run on into the neighbouring lesson; up and down jump to its first slide. */
export function stepSlide(at: SlidePosition, { dx, dy }: Step): SlidePosition {
  const i = lessons.findIndex((l) => l.id === at.lesson);
  if (dy) {
    const next = lessons[i + dy];
    return next ? { lesson: next.id, slide: 0 } : at;
  }
  const slide = at.slide + dx;
  if (slide >= 0 && slide < lessonSlides(at.lesson).length) return { ...at, slide };
  const next = lessons[i + dx];
  if (!next) return at;
  return { lesson: next.id, slide: dx > 0 ? 0 : lessonSlides(next.id).length - 1 };
}
