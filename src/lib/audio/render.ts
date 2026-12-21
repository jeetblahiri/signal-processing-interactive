/**
 * Pure audio preparation. Nothing here touches the Web Audio API, so every step
 * (coordinate mapping, DC removal, joint normalisation, fades and soft clipping)
 * can be tested in Node.js. `player.ts` only schedules the prepared buffers.
 */
import type { Domain } from '../signal-engine/types.ts';

/** Every clip lasts this long in audio time. */
export const AUDIO_DURATION = 1.5;
/** Continuous-time signals are rendered at this audio sample rate. */
export const CT_AUDIO_RATE = 16_000;
/** Signal seconds that pass per audio second. 110× maps 1 Hz to 110 Hz (A₂). */
export const CT_SPEEDS = [1, 10, 55, 110, 220] as const;
export const DEFAULT_SPEED = 110;
/** Discrete-time playback rates, in samples per audio second. */
export const DT_RATES = [4000, 8000, 16000] as const;
export const DEFAULT_DT_RATE = 8000;
/** Normalised peak level: 0.5 is −6 dB below digital full scale. */
export const TARGET_PEAK = 0.5;
/** Raised-cosine fade at each end of a clip, which prevents clicks. */
export const FADE_SECONDS = 0.01;
/** The soft clipper is linear up to this level. */
export const SOFT_KNEE = 0.8;
/** Most samples one clip may hold: 1.5 s at 16,000 samples/s. */
export const MAX_CLIP_SAMPLES = 24_000;

export type PlaybackMapping =
  { domain: 'ct'; speed: number; start: number } | { domain: 'dt'; rate: number; start: number };

export type AudioRecord = { label: string; values: ArrayLike<number>; sampleRate: number };
export type PreparedClip = {
  label: string;
  samples: Float32Array;
  sampleRate: number;
  /** Gain from signal units to audio units, shared by every clip of one preparation. */
  gain: number;
  silent: boolean;
};

export class AudioRenderError extends Error {}

export function validateMapping(mapping: PlaybackMapping): void {
  if (!Number.isFinite(mapping.start) || Math.abs(mapping.start) > 1e12)
    throw new AudioRenderError('Choose a finite playback start.');
  if (mapping.domain === 'ct') {
    if (!Number.isFinite(mapping.speed) || mapping.speed <= 0 || mapping.speed > 1000)
      throw new AudioRenderError('Choose a playback speed between 0 and 1,000×.');
  } else {
    if (!Number.isSafeInteger(mapping.start))
      throw new AudioRenderError('Discrete playback starts at an integer index.');
    if (!Number.isInteger(mapping.rate) || mapping.rate < 3000 || mapping.rate > 96_000)
      throw new AudioRenderError('Choose a playback rate from 3,000 to 96,000 samples/s.');
  }
}

/** Audio sample rate of a mapping. */
export function playbackRate(mapping: PlaybackMapping): number {
  return mapping.domain === 'ct' ? CT_AUDIO_RATE : mapping.rate;
}

/** Number of audio samples in a clip of the given duration. */
export function clipLength(mapping: PlaybackMapping, duration = AUDIO_DURATION): number {
  const count = Math.round(duration * playbackRate(mapping));
  if (!Number.isFinite(duration) || duration <= 0 || count < 2 || count > MAX_CLIP_SAMPLES)
    throw new AudioRenderError('Choose a playback duration of at most 1.5 seconds.');
  return count;
}

/**
 * Signal coordinates heard at each audio sample. In continuous time audio sample k
 * plays x(start + speed·k/16,000). In discrete time it plays x[start + k].
 */
export function playbackCoordinates(mapping: PlaybackMapping, duration = AUDIO_DURATION): Float64Array {
  validateMapping(mapping);
  const count = clipLength(mapping, duration);
  const step = mapping.domain === 'ct' ? mapping.speed / CT_AUDIO_RATE : 1;
  return Float64Array.from({ length: count }, (_, k) => mapping.start + k * step);
}

/** The signal interval a clip covers, end inclusive. */
export function playbackSpan(mapping: PlaybackMapping, duration = AUDIO_DURATION) {
  const coordinates = playbackCoordinates(mapping, duration);
  return { from: coordinates[0], to: coordinates[coordinates.length - 1] };
}

/**
 * The pitch a signal frequency is heard at. Continuous frequencies are in Hz and
 * scale by the speed. Discrete frequencies are in cycles per sample and scale by
 * the playback rate, so frequencies that differ by an integer sound the same.
 */
export function audibleFrequency(mapping: PlaybackMapping, frequency: number): number {
  if (mapping.domain === 'ct') return Math.abs(frequency) * mapping.speed;
  const folded = Math.abs(frequency - Math.round(frequency));
  return folded * mapping.rate;
}

/** Linear below the knee, then a tanh curve that approaches ±1 without a corner. */
export function softClip(x: number, knee = SOFT_KNEE): number {
  if (!Number.isFinite(x)) return x > 0 ? 1 : x < 0 ? -1 : 0;
  const magnitude = Math.abs(x);
  if (magnitude <= knee) return x;
  const room = 1 - knee;
  return Math.sign(x) * (knee + room * Math.tanh((magnitude - knee) / room));
}

/** Transfer curve for a WaveShaperNode, sampled on [−1, 1]. */
export function softClipCurve(length = 2049, knee = SOFT_KNEE): Float32Array<ArrayBuffer> {
  if (!Number.isInteger(length) || length < 3) throw new AudioRenderError('Use at least three points.');
  return Float32Array.from({ length }, (_, i) => softClip((2 * i) / (length - 1) - 1, knee));
}

/** Raised-cosine fade gain for sample k of a clip with n samples. */
export function fadeGain(k: number, n: number, fadeSamples: number): number {
  const edge = Math.min(k, n - 1 - k);
  if (fadeSamples < 1 || edge >= fadeSamples) return 1;
  return 0.5 - 0.5 * Math.cos((Math.PI * edge) / fadeSamples);
}

export function clampVolume(volume: number): number {
  return Number.isFinite(volume) ? Math.min(1, Math.max(0, volume)) : 0;
}

/**
 * Prepare one or more records for playback with a shared gain, so a filtered
 * output that is quieter than its input also sounds quieter. Each record loses
 * its mean (loudspeakers cannot reproduce a constant offset), the loudest record
 * peaks at TARGET_PEAK, both ends fade, and a soft clipper bounds every sample.
 */
export function prepareClips(
  records: AudioRecord[],
  options: { removeDC?: boolean } = {},
): PreparedClip[] {
  const removeDC = options.removeDC ?? true;
  if (!records.length) throw new AudioRenderError('Choose a signal to play.');
  let peak = 0,
    scale = 0;
  const centred = records.map(({ label, values, sampleRate }) => {
    if (!Number.isFinite(sampleRate) || sampleRate < 3000 || sampleRate > 96_000)
      throw new AudioRenderError('Audio sample rates must lie between 3,000 and 96,000 per second.');
    if (values.length < 2 || values.length > MAX_CLIP_SAMPLES)
      throw new AudioRenderError('A clip needs between 2 and 24,000 samples.');
    let sum = 0;
    for (let i = 0; i < values.length; i++) {
      const v = values[i];
      if (!Number.isFinite(v))
        throw new AudioRenderError(
          `${label} has an undefined or unbounded value during playback. Change its parameters or the start of the view.`,
        );
      sum += v;
      scale = Math.max(scale, Math.abs(v));
    }
    const mean = removeDC ? sum / values.length : 0;
    const out = new Float64Array(values.length);
    for (let i = 0; i < values.length; i++) {
      out[i] = values[i] - mean;
      peak = Math.max(peak, Math.abs(out[i]));
    }
    return { label, values: out, sampleRate };
  });
  // Rounding in the mean can leave a constant signal with residue near 1e-16.
  const silentAll = peak === 0 || peak <= 1e-12 * scale;
  const gain = silentAll ? 0 : TARGET_PEAK / peak;
  return centred.map(({ label, values, sampleRate }) => {
    const n = values.length,
      fade = Math.min(Math.floor(n / 2), Math.round(FADE_SECONDS * sampleRate));
    const samples = new Float32Array(n);
    let loudest = 0;
    for (let k = 0; k < n; k++) {
      samples[k] = softClip(values[k] * gain * fadeGain(k, n, fade));
      loudest = Math.max(loudest, Math.abs(values[k]));
    }
    return {
      label,
      samples,
      sampleRate,
      gain,
      silent: silentAll || loudest <= 1e-12 * scale,
    };
  });
}

/** Read an evaluator at the playback coordinates of a mapping. */
export function evaluatorRecord(
  label: string,
  fn: (x: number) => number,
  mapping: PlaybackMapping,
  duration = AUDIO_DURATION,
): AudioRecord {
  const coordinates = playbackCoordinates(mapping, duration);
  const values = new Float64Array(coordinates.length);
  for (let k = 0; k < coordinates.length; k++) values[k] = fn(coordinates[k]);
  return { label, values, sampleRate: playbackRate(mapping) };
}

/** Plain-language description of a mapping for the controls. */
export function describeMapping(mapping: PlaybackMapping, domain: Domain = mapping.domain): string {
  const span = playbackSpan(mapping);
  const fmt = (v: number) => String(Number(v.toPrecision(4)));
  if (domain === 'ct' && mapping.domain === 'ct')
    return mapping.speed === 1
      ? `Plays x(t) from t = ${fmt(span.from)} to ${fmt(span.to)} s in real time, so every frequency sounds at its true pitch.`
      : `Plays x(t) from t = ${fmt(span.from)} to ${fmt(span.to)} s at ${mapping.speed}× speed, so 1 Hz sounds at ${mapping.speed} Hz.`;
  const rate = mapping.domain === 'dt' ? mapping.rate : CT_AUDIO_RATE;
  return `Plays x[n] from n = ${span.from} to ${span.to} at ${rate.toLocaleString('en-US')} samples per second, so 0.25 cycles/sample sounds at ${fmt(0.25 * rate)} Hz.`;
}
