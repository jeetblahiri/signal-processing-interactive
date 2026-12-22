import type { Domain, Experiment } from '../signal-engine/types.ts';
import { validateFrequencySettings, type FrequencySettings } from '../transforms/studio-frequency.ts';
import { validateSamplingSettings, type SamplingSettings } from '../transforms/sampling-lab.ts';

import { examples, type ExampleId } from '../curriculum/studio-examples.ts';
import { lessons } from '../curriculum/lessons.ts';
import { isChallenge, type Challenge } from './challenge.ts';

export type CursorPair = { a: number; b: number };
export type ConvolutionOrientation = 'original' | 'flipped' | 'slide';
export type StudioInstruments = {
  example?: ExampleId;
  /** The lesson this workspace was opened from, for the link back. */
  lesson?: string;
  /** Instructor Challenge Mode: hidden parameters that a student predicts. */
  challenge?: Challenge;
  monitor?: 'time' | 'frequency' | 'chain' | 'convolution' | 'sampling';
  sampling?: SamplingSettings;
  convolutionTarget?: string;
  convolutionPosition?: number;
  convolutionMode?: 'explore' | 'predict';
  convolutionOrientation?: ConvolutionOrientation;
  chainStage?: string;
  chainMode?: 'explore' | 'predict';
  tool?: 'measure' | 'trace' | 'none';
  frequency?: FrequencySettings;
  cursors?: Partial<Record<Domain, CursorPair>>;
  probe?: Partial<Record<Domain, number>>;
};

function object(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function validCoordinate(value: unknown, domain: Domain): value is number {
  return (
    typeof value === 'number' &&
    Number.isFinite(value) &&
    Math.abs(value) <= 1e12 &&
    (domain === 'ct' || Number.isSafeInteger(value))
  );
}

export function validateInstruments(value: unknown): void {
  if (value === undefined) return;
  if (
    !object(value) ||
    (value.example !== undefined && !examples.some((e) => e.id === value.example)) ||
    (value.lesson !== undefined && !lessons.some((l) => l.id === value.lesson)) ||
    (value.challenge !== undefined && !isChallenge(value.challenge)) ||
    (value.monitor !== undefined &&
      value.monitor !== 'time' &&
      value.monitor !== 'frequency' &&
      value.monitor !== 'chain' &&
      value.monitor !== 'convolution' &&
      value.monitor !== 'sampling') ||
    (value.sampling !== undefined && !validateSamplingSettings(value.sampling)) ||
    (value.convolutionMode !== undefined &&
      value.convolutionMode !== 'explore' &&
      value.convolutionMode !== 'predict') ||
    (value.convolutionOrientation !== undefined &&
      value.convolutionOrientation !== 'original' &&
      value.convolutionOrientation !== 'flipped' &&
      value.convolutionOrientation !== 'slide') ||
    (value.convolutionPosition !== undefined &&
      (typeof value.convolutionPosition !== 'number' ||
        !Number.isFinite(value.convolutionPosition) ||
        Math.abs(value.convolutionPosition) > 2e12)) ||
    (value.convolutionTarget !== undefined &&
      (typeof value.convolutionTarget !== 'string' ||
        !value.convolutionTarget.trim() ||
        value.convolutionTarget.length > 96)) ||
    (value.chainMode !== undefined && value.chainMode !== 'explore' && value.chainMode !== 'predict') ||
    (value.chainStage !== undefined &&
      (typeof value.chainStage !== 'string' ||
        !value.chainStage.trim() ||
        value.chainStage.length > 96)) ||
    (value.tool !== undefined &&
      value.tool !== 'measure' &&
      value.tool !== 'trace' &&
      value.tool !== 'none') ||
    (value.frequency !== undefined && !validateFrequencySettings(value.frequency))
  ) {
    throw new Error('The experiment contains invalid instrument settings.');
  }
  for (const key of ['probe', 'cursors'] as const) {
    const entries = value[key];
    if (entries === undefined) continue;
    if (!object(entries)) throw new Error('Invalid cursor settings.');
    for (const [domain, v] of Object.entries(entries)) {
      if (domain !== 'ct' && domain !== 'dt') throw new Error('Invalid cursor domain.');
      const coords = key === 'probe' ? [v] : object(v) ? [v.a, v.b] : [undefined];
      if (!coords.every((x) => validCoordinate(x, domain)))
        throw new Error('Invalid cursor coordinate.');
    }
  }
}

export function defaultCursors(exp: Experiment): CursorPair {
  const v = exp.view;
  const span = v.xMax - v.xMin;
  if (exp.domain === 'ct') return { a: v.xMin + span * 0.25, b: v.xMin + span * 0.75 };
  const lo = Math.ceil(v.xMin),
    hi = Math.floor(v.xMax);
  if (hi < lo) return { a: lo, b: lo };
  return { a: Math.round(lo + (hi - lo) * 0.25), b: Math.round(lo + (hi - lo) * 0.75) };
}

export function currentCursors(exp: Experiment): CursorPair {
  return exp.instruments?.cursors?.[exp.domain] ?? defaultCursors(exp);
}
