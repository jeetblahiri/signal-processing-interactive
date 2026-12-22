import type { Experiment } from '../signal-engine/types.ts';
import {
  amplitudeSpectrum,
  defaultFrequencySettings,
  frequencyRecord,
  spectrogram,
  type FrequencyWindow,
} from '../transforms/studio-frequency.ts';

/** What the exported program computes and plots, resolved from the Studio's own settings. */
export type AnalysisPlan =
  | { kind: 'waveform'; min: number; max: number; first: number; count: number }
  | (RecordPlan & { kind: 'spectrum' })
  | (RecordPlan & { kind: 'spectrogram'; frame: number; hop: number; range: number });
type RecordPlan = {
  min: number;
  max: number;
  start: number;
  count: number;
  window: FrequencyWindow;
  fftSize: number;
  decibels: boolean;
};

export function analysisPlan(exp: Experiment, id: string): AnalysisPlan {
  const node = exp.nodes.find((n) => n.id === id);
  if (!node) throw new Error('Select an existing signal to export its code.');
  const { xMin: min, xMax: max } = exp.view,
    dt = node.domain === 'dt';
  if (exp.instruments?.monitor !== 'frequency') {
    const first = Math.ceil(min) + 0;
    return {
      kind: 'waveform',
      min,
      max,
      first,
      count: dt ? Math.max(0, Math.floor(max) - first + 1) : (exp.view.samples ?? 1025),
    };
  }
  const s = exp.instruments.frequency ?? defaultFrequencySettings;
  // The engine resolves the automatic frame length, transform size and window fallback.
  const record = frequencyRecord(exp.nodes, id, exp.view, s.ctCount);
  const common = {
    min,
    max,
    start: record.start,
    count: record.samples.length,
    decibels: s.scale === 'db',
  };
  if (s.mode === 'spectrum') {
    const { window, fftSize } = amplitudeSpectrum(record, s.window, s.padding);
    return { kind: 'spectrum', ...common, window, fftSize };
  }
  const map = spectrogram(record, s.window, s.frameLength, s.overlap ?? 0.75);
  return {
    kind: 'spectrogram',
    ...common,
    window: map.window,
    fftSize: map.fftSize,
    frame: map.frameLength,
    hop: map.hop,
    range: s.range ?? 80,
  };
}
