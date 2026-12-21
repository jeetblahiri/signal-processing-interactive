import type { Experiment } from '../signal-engine/types.ts';
import { createSource, updateParams, applyBinary } from '../workspace/model.ts';
import { grid, seriesAt, type Coefficient } from './spectral.ts';
import { evaluatorRecord, type AudioRecord } from '../audio/render.ts';

export type MixerHarmonic = { order: number; amplitude: number; phase: number; muted: boolean };
export type MixerPreset = 'pure' | 'square' | 'triangle' | 'pair';
export const mixerPresets: Record<MixerPreset, string> = {
  pure: 'Pure tone',
  square: 'Square partial sum',
  triangle: 'Triangle partial sum',
  pair: 'Two cosines',
};

export function presetHarmonics(preset: MixerPreset): MixerHarmonic[] {
  return Array.from({ length: 7 }, (_, index) => {
    const order = index + 1;
    let amplitude = 0;
    let phase = 0;
    if (preset === 'square' && order % 2 === 1) {
      amplitude = 4 / (Math.PI * order);
      phase = -90;
    } else if (preset === 'triangle' && order % 2 === 1) {
      amplitude = 8 / (Math.PI * order) ** 2;
      phase = order % 4 === 1 ? -90 : 90;
    } else if (preset === 'pair' && order === 2) {
      amplitude = 0.5;
    } else if ((preset === 'pure' || preset === 'pair') && order === 1) {
      amplitude = 1;
    }
    return { order, amplitude, phase, muted: false };
  });
}

export function activeHarmonics(harmonics: MixerHarmonic[], solo: number | null) {
  return harmonics.filter((h) => !h.muted && h.amplitude > 0 && (solo === null || h.order === solo));
}

/** A real cosine has one conjugate pair of half-amplitude complex coefficients. */
export function mixerCoefficients(harmonics: MixerHarmonic[]): Coefficient[] {
  return harmonics.flatMap(({ order, amplitude, phase }) => {
    const radians = (Math.PI * phase) / 180;
    const re = (amplitude / 2) * Math.cos(radians);
    const im = (amplitude / 2) * Math.sin(radians);
    return [
      { x: order, re, im },
      { x: -order, re, im: -im },
    ];
  });
}

export function mixerTraces(components: Coefficient[], mix: Coefficient[], fundamental: number) {
  const period = 1 / fundamental;
  const times = grid(0, 2, 801);
  return {
    component: times.map((x) => ({ x, y: seriesAt(components, x, period) })),
    mix: times.map((x) => ({ x, y: seriesAt(mix, x, period) })),
  };
}

/** One periodic buffer, endpoint excluded. Use the same headroom for the mix and its fundamental. */
export function mixerAudioCycle(harmonics: MixerHarmonic[], configured: MixerHarmonic[]) {
  const coefficients = mixerCoefficients(harmonics);
  const bound = configured.reduce((sum, { amplitude }) => sum + amplitude, 0);
  const gain = 0.2 / Math.max(1, bound);
  const frames = 2048;
  return Float32Array.from({ length: frames }, (_, i) => gain * seriesAt(coefficients, i / frames, 1));
}

/**
 * The fundamental and the mix as audio records, played `speed` times faster from
 * t = 0. A 1 Hz fundamental at 110× sounds at 110 Hz. `which` lists the tracks to render.
 */
export function mixerAudioRecords(
  harmonics: MixerHarmonic[],
  active: MixerHarmonic[],
  fundamental: number,
  which: ('fundamental' | 'mix')[],
  speed = 110,
): AudioRecord[] {
  const period = 1 / fundamental;
  const mapping = { domain: 'ct', speed, start: 0 } as const;
  return which.map((track) => {
    const coefficients = mixerCoefficients(track === 'mix' ? active : [harmonics[0]]);
    return evaluatorRecord(track, (t) => seriesAt(coefficients, t, period), mapping);
  });
}

export function mixerExperiment(
  harmonics: MixerHarmonic[],
  fundamental: number,
  solo: number | null,
): Experiment {
  const active = activeHarmonics(harmonics, solo);
  const bound =
    Math.max(
      1,
      active.reduce((sum, h) => sum + h.amplitude, 0),
    ) * 1.08;
  let exp: Experiment = {
    version: 1,
    title: 'Harmonic mix',
    domain: 'ct',
    selected: null,
    nodes: [],
    view: { xMin: 0, xMax: 2, yMin: -bound, yMax: bound },
  };
  const sources: string[] = [];
  for (const h of active) {
    exp = createSource(exp, 'cosine', 'ct');
    const id = exp.selected!;
    exp = updateParams(exp, id, {
      amplitude: h.amplitude,
      frequency: h.order * fundamental,
      phase: h.phase,
    });
    exp = {
      ...exp,
      nodes: exp.nodes.map((n) => (n.id === id ? { ...n, name: 'Harmonic ' + h.order } : n)),
    };
    sources.push(id);
  }
  if (sources.length === 0) {
    exp = createSource(exp, 'constant', 'ct');
    exp = updateParams(exp, exp.selected!, { amplitude: 0 });
  } else {
    exp = { ...exp, selected: sources[0] };
    for (const id of sources.slice(1)) exp = applyBinary(exp, 'add', id);
  }
  return {
    ...exp,
    nodes: exp.nodes.map((n) => ({
      ...n,
      visible: n.id === exp.selected,
      name: n.id === exp.selected && sources.length !== 1 ? 'Harmonic mix' : n.name,
    })),
  };
}
