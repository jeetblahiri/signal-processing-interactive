import { seededSample } from '../signal-engine/noise.ts';
import type { Point } from '../signal-engine/types.ts';
import {
  hopFor,
  stft,
  windowFunction,
  type StftWindow,
  type TimeFrequencyMap,
} from '../transforms/stft.ts';

/**
 * Test signals for the time–frequency lesson. Each is sampled at 1,000 Hz for 2 s and
 * carries its true instantaneous frequencies and event times, so the lab can overlay
 * what the spectrogram should show. A −60 dB noise floor makes dynamic range visible.
 */
export const TF_RATE = 1000;
export const TF_DURATION = 2;
export const TF_LENGTHS = [16, 32, 64, 128, 256, 512] as const;
export type TfLength = (typeof TF_LENGTHS)[number];
const NOISE = 1e-3;

export type TfScenario = 'linear' | 'quadratic' | 'close' | 'bursts';
export const tfScenarios: {
  id: TfScenario;
  label: string;
  about: string;
  /** Frequency span in Hz that frames the features; the lab can zoom its axis to it. */
  zoom?: readonly [number, number];
}[] = [
  {
    id: 'linear',
    label: 'Linear chirp',
    about: 'The frequency rises steadily from 50 Hz to 450 Hz: f(t) = 50 + 200t.',
  },
  {
    id: 'quadratic',
    label: 'Quadratic chirp',
    about: 'The sweep starts slowly and speeds up: f(t) = 50 + 100t², reaching 450 Hz at 2 s.',
  },
  {
    id: 'close',
    label: 'Two close tones and two clicks',
    about: 'Tones at 150 Hz and 165 Hz play throughout. Two clicks 40 ms apart arrive at t = 1 s.',
    zoom: [100, 220],
  },
  {
    id: 'bursts',
    label: 'Tone bursts and a click',
    about:
      'A steady 100 Hz tone, a 200 ms burst at 300 Hz, a 20 ms blip at 250 Hz, a 400 Hz tone from 1.3 s and a click at 1.6 s.',
  },
];

export type TfTruth = {
  /** True instantaneous frequencies in Hz against time in s. */
  tracks: Point[][];
  /** Times of impulsive events in s. */
  events: number[];
};

const tau = 2 * Math.PI;
const between = (t: number, a: number, b: number) => (t >= a && t < b ? 1 : 0);

/** One sample of a scenario at time t (s). Clicks are added by `tfRecord`, not here. */
function scenarioValue(id: TfScenario, t: number) {
  switch (id) {
    case 'linear':
      return Math.sin(tau * (50 * t + 100 * t * t));
    case 'quadratic':
      return Math.sin(tau * (50 * t + (100 * t * t * t) / 3));
    case 'close':
      return 0.5 * Math.cos(tau * 150 * t) + 0.5 * Math.cos(tau * 165 * t);
    case 'bursts':
      return (
        0.4 * Math.sin(tau * 100 * t) +
        0.6 * between(t, 0.4, 0.6) * Math.sin(tau * 300 * t) +
        0.8 * between(t, 1, 1.02) * Math.sin(tau * 250 * t) +
        0.5 * between(t, 1.3, TF_DURATION) * Math.sin(tau * 400 * t)
      );
  }
}

export function tfTruth(id: TfScenario): TfTruth {
  const curve = (f: (t: number) => number) =>
    Array.from({ length: 81 }, (_, i) => {
      const t = (i * TF_DURATION) / 80;
      return { x: t, y: f(t) };
    });
  const line = (f: number, a = 0, b = TF_DURATION) => [
    { x: a, y: f },
    { x: b, y: f },
  ];
  switch (id) {
    case 'linear':
      return { tracks: [curve((t) => 50 + 200 * t)], events: [] };
    case 'quadratic':
      return { tracks: [curve((t) => 50 + 100 * t * t)], events: [] };
    case 'close':
      return { tracks: [line(150), line(165)], events: [1, 1.04] };
    case 'bursts':
      return {
        tracks: [line(100), line(300, 0.4, 0.6), line(250, 1, 1.02), line(400, 1.3)],
        events: [1.6],
      };
  }
}

/** The sampled record: 2,000 samples from t = 0, with clicks of height 3 and the noise floor. */
export function tfRecord(id: TfScenario): number[] {
  const count = TF_RATE * TF_DURATION;
  const samples = Array.from(
    { length: count },
    (_, n) => scenarioValue(id, n / TF_RATE) + NOISE * seededSample(7, n, true),
  );
  for (const t of tfTruth(id).events) samples[Math.round(t * TF_RATE)] += 3;
  return samples;
}

export type TfSettings = {
  scenario: TfScenario;
  window: StftWindow;
  length: TfLength;
  overlap: number;
  range: number;
};
export const defaultTfSettings: TfSettings = {
  scenario: 'close',
  window: 'hann',
  length: 64,
  overlap: 0.75,
  range: 80,
};

/**
 * The lab's spectrogram. Every frame is zero-padded to 1,024 points (bins about 1 Hz apart)
 * so short windows draw smooth blobs and the zoomed views stay smooth; the padding
 * interpolates the display without improving resolution.
 */
export function tfMap(samples: number[], s: Omit<TfSettings, 'scenario' | 'range'>): TimeFrequencyMap {
  return stft(samples, {
    rate: TF_RATE,
    start: 0,
    window: s.window,
    length: s.length,
    hop: hopFor(s.length, s.overlap),
    fftSize: 1024,
  });
}

/** A frame spectrum in dB re 1, floored at `range` dB below the map's strongest cell. */
export function frameDb(map: TimeFrequencyMap, index: number, range: number): Point[] {
  const frame = map.frames[Math.max(0, Math.min(map.frames.length - 1, index))];
  const top = map.maximum > 0 ? 20 * Math.log10(map.maximum) : 0,
    floor = top - range;
  return frame.amplitudes.map((a, k) => ({
    x: k * map.binSpacing,
    y: Math.max(floor, a > 0 ? 20 * Math.log10(a) : -Infinity),
  }));
}

/** Count separate peaks above `floor` dB in a frame spectrum between f₁ and f₂ Hz. */
export function peaksBetween(points: Point[], f1: number, f2: number, floor: number): number {
  let count = 0;
  for (let i = 1; i < points.length - 1; i++) {
    const p = points[i];
    if (p.x < f1 || p.x > f2 || p.y < floor) continue;
    if (p.y > points[i - 1].y && p.y >= points[i + 1].y) count++;
  }
  return count;
}

/**
 * Broadband energy of each frame, summed over every bin, against frame centre time.
 * Clicks show up as separate bumps only when the window is shorter than their spacing.
 */
export function frameEnergy(map: TimeFrequencyMap): Point[] {
  return map.frames.map((f) => ({ x: f.center, y: f.amplitudes.reduce((a, b) => a + b * b, 0) }));
}

/** The window drawn over its frame on the record strip, scaled to `height`. */
export function windowOverlay(map: TimeFrequencyMap, index: number, height = 1): Point[] {
  const frame = map.frames[Math.max(0, Math.min(map.frames.length - 1, index))];
  const step = map.frameDuration / map.frameLength;
  return windowFunction(map.window, map.frameLength).map((v, i) => ({
    x: frame.start + i * step,
    y: v * height,
  }));
}

/**
 * Plain statements of what the current window can and cannot separate in a scenario.
 * `separation` is the main-lobe half-width in Hz and `duration` the frame length in s.
 */
export function tfVerdicts(id: TfScenario, separation: number, duration: number): string[] {
  const ms = (s: number) => Math.round(s * 1000) + ' ms',
    hz = (f: number) => (f < 10 ? f.toFixed(1) : Math.round(f).toString()) + ' Hz';
  switch (id) {
    case 'close':
      return [
        separation < 15
          ? `The tones are 15 Hz apart, more than this window's ${hz(separation)} main lobe, so they appear as two lines.`
          : `The tones are 15 Hz apart, inside this window's ${hz(separation)} main lobe, so they merge into one band that pulses 15 times a second: the beats.`,
        duration < 0.04
          ? `The clicks are 40 ms apart, longer than the ${ms(duration)} frame, so they appear as two stripes.`
          : `The clicks are 40 ms apart, shorter than the ${ms(duration)} frame, so they blur into one stripe.`,
      ];
    case 'linear':
    case 'quadratic': {
      // Fastest rate of change of frequency in the record, in Hz per second.
      const slope = id === 'linear' ? 200 : 400;
      const drift = slope * duration;
      // The ridge is sharpest when the sweep during one frame matches the main lobe:
      // slope·L/fₛ = k·fₛ/L, where k = separation·duration is the lobe width in bins.
      const best = Math.round(TF_RATE * Math.sqrt((separation * duration) / slope));
      return [
        `During one ${ms(duration)} frame the sweep moves up to ${hz(drift)}; this window's main lobe is ${hz(separation)} wide.`,
        drift > separation
          ? 'The sweep outruns the main lobe, so the ridge smears across frequency. A shorter window tracks it more tightly.'
          : 'The main lobe is wider than the sweep within a frame, so the window sets the ridge width. A longer window makes it thinner.',
        `For this sweep and window shape, about ${best} samples balances the two.`,
      ];
    }
    case 'bursts':
      return [
        duration > 0.02
          ? `The 250 Hz blip lasts 20 ms, shorter than the ${ms(duration)} frame, so it is diluted and smeared in time.`
          : `The ${ms(duration)} frame is shorter than the 20 ms blip at 250 Hz, so its start and end are sharp.`,
        `Tones closer than about ${hz(separation)} would merge with this window.`,
      ];
  }
}
