/**
 * Audio records for the Studio and the labs. Each function reads the same
 * engine the plots use (compiled graphs, the sampling lab's reconstruction and
 * the equation solvers), so what you hear matches what you see.
 */
import { compile } from '../signal-engine/graph.ts';
import { seededSample } from '../signal-engine/noise.ts';
import type { Evaluator } from '../signal-engine/generators.ts';
import type { SignalNode, Viewport } from '../signal-engine/types.ts';
import {
  continuousResponse,
  discreteResponse,
  equationProbe,
  type EquationModel,
} from '../systems/lti.ts';
import { reconstructor, samplingSource, type SamplingSettings } from '../transforms/sampling-lab.ts';
import {
  AUDIO_DURATION,
  AudioRenderError,
  CT_AUDIO_RATE,
  evaluatorRecord,
  playbackCoordinates,
  playbackRate,
  type AudioRecord,
  type PlaybackMapping,
} from './render.ts';

/** Studio playback starts at the left edge of the view and continues the signal past it. */
export function studioMapping(
  domain: 'ct' | 'dt',
  view: Viewport,
  choice: { speed: number; rate: number },
): PlaybackMapping {
  return domain === 'ct'
    ? { domain, speed: choice.speed, start: view.xMin }
    : { domain, rate: choice.rate, start: Math.ceil(view.xMin) };
}

export function graphRecord(
  nodes: SignalNode[],
  id: string,
  mapping: PlaybackMapping,
  label: string,
  duration = AUDIO_DURATION,
): AudioRecord {
  const node = nodes.find((n) => n.id === id);
  if (!node) throw new AudioRenderError('Choose an available signal to play.');
  if (node.domain !== mapping.domain)
    throw new AudioRenderError('The signal and the playback mapping use different time domains.');
  return evaluatorRecord(label, compile(nodes, id), mapping, duration);
}

/**
 * The sampling lab heard at speed S: the analog input, and the reconstruction from
 * its samples. The sample rate scales by S too, so an alias sounds at S times its
 * folded frequency, exactly as the plot predicts. Playback starts at t = 0 and
 * keeps sampling past the plotted record.
 */
export function samplingRecords(
  nodes: SignalNode[],
  settings: SamplingSettings,
  speed: number,
  duration = AUDIO_DURATION,
): { input: AudioRecord; reconstruction: AudioRecord } {
  const mapping: PlaybackMapping = { domain: 'ct', speed, start: 0 };
  const times = playbackCoordinates(mapping, duration);
  const { input, harmonicSample } = samplingSource(nodes, settings);
  const { rate, radius, method } = settings;
  const margin = method === 'sinc' ? radius : 0;
  const end = times[times.length - 1] * rate;
  const first = -margin,
    last = Math.ceil(end) + 1 + margin;
  const captured = Array.from({ length: last - first + 1 }, (_, i) => harmonicSample(i + first));
  const reconstructAt = reconstructor(captured, first, { rate, radius, method });
  const original = new Float64Array(times.length),
    rebuilt = new Float64Array(times.length);
  for (let k = 0; k < times.length; k++) {
    original[k] = input(times[k]);
    rebuilt[k] = reconstructAt(times[k]);
  }
  return {
    input: { label: 'Input', values: original, sampleRate: CT_AUDIO_RATE },
    reconstruction: { label: 'Reconstruction', values: rebuilt, sampleRate: CT_AUDIO_RATE },
  };
}

export type AuditionInput = 'drive' | 'buzz' | 'noise';
export const auditionLabels: Record<AuditionInput, string> = {
  drive: 'Driving input',
  buzz: 'Buzz (sawtooth)',
  noise: 'White noise',
};

/** Buzz fundamental: 1 Hz in continuous time, or the cycles/sample that sound at 110 Hz. */
export function buzzFundamental(mapping: PlaybackMapping): number {
  return mapping.domain === 'ct' ? 1 : 110 / mapping.rate;
}

/**
 * A band-limited sawtooth. Only harmonics that stay below 45% of the audio rate
 * after the speed-up are summed, so the buzz itself never aliases.
 */
export function buzzInput(mapping: PlaybackMapping): Evaluator {
  const f0 = buzzFundamental(mapping);
  const audibleF0 = mapping.domain === 'ct' ? f0 * mapping.speed : f0 * mapping.rate;
  const harmonics = Math.max(1, Math.floor((0.45 * playbackRate(mapping)) / audibleF0));
  return (x) => {
    let sum = 0;
    for (let k = 1; k <= harmonics; k++) sum += Math.sin(2 * Math.PI * k * f0 * x) / k;
    return (2 / Math.PI) * sum;
  };
}

/** Uniform white noise, held for one audio sample in continuous time. */
export function noiseInput(mapping: PlaybackMapping, seed = 2024): Evaluator {
  if (mapping.domain === 'dt') return (n) => seededSample(seed, n, false);
  const hold = mapping.speed / CT_AUDIO_RATE;
  return (t) => seededSample(seed, Math.floor(t / hold + 1e-9), false);
}

/** Whether a system's output can be played: it must be BIBO stable. */
export function equationPlayable(system: EquationModel): boolean {
  return equationProbe(system, 0) !== null;
}

/**
 * Input and zero-state output of a lab equation over one clip, starting at t = 0
 * or n = 0. Continuous models use the lab's fourth-order Runge–Kutta solver with
 * one step per audio sample. Discrete models run the lab's recurrence.
 */
export function equationRecords(
  system: EquationModel,
  x: Evaluator,
  choice: { speed: number; rate: number },
  duration = AUDIO_DURATION,
): { input: AudioRecord; output: AudioRecord } {
  if (!equationPlayable(system))
    throw new AudioRenderError(
      'This system is not BIBO stable, so its output can grow without bound. Move the poles inside the stable region to listen.',
    );
  if (system.domain === 'ct') {
    const mapping: PlaybackMapping = { domain: 'ct', speed: choice.speed, start: 0 };
    const times = playbackCoordinates(mapping, duration);
    const steps = times.length - 1;
    const response = continuousResponse(system.model, x, times[steps], steps);
    return {
      input: {
        label: 'Input',
        values: Float64Array.from(times, (t) => x(t)),
        sampleRate: CT_AUDIO_RATE,
      },
      output: {
        label: 'Output',
        values: Float64Array.from(response, (p) => p.y),
        sampleRate: CT_AUDIO_RATE,
      },
    };
  }
  const mapping: PlaybackMapping = { domain: 'dt', rate: choice.rate, start: 0 };
  const count = playbackCoordinates(mapping, duration).length;
  const pole2 = system.order === 2 ? system.b : 0;
  const output = new Float64Array(count);
  // The lab recurrence accepts at most 8,192 samples, so run it in blocks and carry the state.
  let previous = 0,
    older = 0;
  for (let start = 0; start < count; start += 4096) {
    const length = Math.min(4096, count - start);
    const block = discreteResponse(system.a, pole2, (n) => x(n + start), length, previous, older);
    block.forEach((p, i) => (output[start + i] = p.y));
    const carried = previous;
    previous = output[start + length - 1];
    older = length > 1 ? output[start + length - 2] : carried;
  }
  return {
    input: {
      label: 'Input',
      values: Float64Array.from({ length: count }, (_, n) => x(n)),
      sampleRate: choice.rate,
    },
    output: { label: 'Output', values: output, sampleRate: choice.rate },
  };
}
