import type { Experiment } from '../signal-engine/types.ts';
import {
  defaultSamplingSettings,
  validateSamplingSettings,
  type SamplingSettings,
} from '../transforms/sampling-lab.ts';
import { selectSignal, setDomain } from './model.ts';

function resolveSource(exp: Experiment, settings: SamplingSettings): SamplingSettings {
  if (
    settings.source === 'tone' ||
    exp.nodes.some((n) => n.domain === 'ct' && 'signal:' + n.id === settings.source)
  )
    return settings;
  return { ...settings, source: 'tone' };
}

export function studioSamplingSettings(exp: Experiment): SamplingSettings {
  if (exp.instruments?.sampling) return resolveSource(exp, exp.instruments.sampling);
  const selected = exp.nodes.find((n) => n.id === exp.selected && n.domain === 'ct');
  return selected
    ? { ...defaultSamplingSettings, source: 'signal:' + selected.id }
    : defaultSamplingSettings;
}

export function lessonSamplingSettings(exp: Experiment): SamplingSettings {
  return exp.instruments?.monitor === 'sampling' ? studioSamplingSettings(exp) : defaultSamplingSettings;
}

/** Preserve the rack and store the lesson's analog input and acquisition settings with the experiment. */
export function openSamplingInStudio(exp: Experiment, settings: SamplingSettings): Experiment {
  if (!validateSamplingSettings(settings)) throw new Error('Invalid sampling settings.');
  const sampling = resolveSource(exp, settings);
  const next =
    sampling.source === 'tone'
      ? setDomain(exp, 'ct')
      : selectSignal(exp, sampling.source.slice('signal:'.length));
  return {
    ...next,
    instruments: { ...next.instruments, monitor: 'sampling', sampling: { ...sampling } },
  };
}
