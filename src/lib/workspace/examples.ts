import { applyBinary, applyUnary, createSource, selectSignal, updateParams } from './model.ts';
import { defaultFrequencySettings } from '../transforms/studio-frequency.ts';
import type { BinaryOp, Experiment, Generator, Params, Viewport } from '../signal-engine/types.ts';

import { examples, type ExampleId } from '../curriculum/studio-examples.ts';
export { examples, type ExampleId };
export {
  exampleCategories,
  type ExampleCategory,
  type StudioExample,
} from '../curriculum/studio-examples.ts';
const view = (xMin: number, xMax: number, yMin: number, yMax: number): Viewport => ({
  xMin,
  xMax,
  yMin,
  yMax,
});
function named(exp: Experiment, name: string): Experiment {
  return { ...exp, nodes: exp.nodes.map((n) => (n.id === exp.selected ? { ...n, name } : n)) };
}
function source(exp: Experiment, g: Generator, params: Params, name: string) {
  const next = createSource(exp, g, exp.domain);
  return named(updateParams(next, next.selected!, params), name);
}
/** Combine several nodes left to right with one operation and name the result. */
function combine(exp: Experiment, op: BinaryOp, ids: string[], name: string) {
  let next = selectSignal(exp, ids[0]);
  for (const id of ids.slice(1)) next = applyBinary(next, op, id);
  return named(next, name);
}
/** Show only the listed nodes. */
function only(exp: Experiment, ids: (string | null)[]): Experiment {
  return { ...exp, nodes: exp.nodes.map((n) => ({ ...n, visible: ids.includes(n.id) })) };
}
/** Add sources one after another and return the experiment with the new node ids. */
function sources(exp: Experiment, list: [Generator, Params, string][]) {
  const ids: string[] = [];
  for (const [g, params, name] of list) {
    exp = source(exp, g, params, name);
    ids.push(exp.selected!);
  }
  return { exp, ids };
}
const spectrogramSettings = (patch: Partial<typeof defaultFrequencySettings>) => ({
  ...defaultFrequencySettings,
  mode: 'spectrogram' as const,
  scale: 'db' as const,
  window: 'hann' as const,
  ...patch,
});

export function buildExample(id: ExampleId): Experiment {
  const def = examples.find((e) => e.id === id)!;
  const base: Experiment = {
    version: 1,
    title: def.title,
    nodes: [],
    selected: null,
    domain: def.domain,
    view: view(0, 4, -1.2, 1.2),
  };
  switch (id) {
    case 'beats': {
      const result = source(
        base,
        'twoTone',
        { amplitude: 0.5, frequency: 5, phase: 90, amplitude2: 0.5, frequency2: 6, phase2: 90 },
        '5 Hz + 6 Hz',
      );
      return {
        ...result,
        instruments: {
          example: id,
          monitor: 'time',
          tool: 'measure',
          cursors: { ct: { a: 0, b: 1 } },
          frequency: { ...defaultFrequencySettings, ctCount: 256 },
        },
      };
    }
    case 'sweep': {
      const result = source(base, 'chirp', { frequency: 3, rate: 4 }, 'Linear sweep');
      return {
        ...result,
        instruments: {
          example: id,
          monitor: 'frequency',
          frequency: {
            ...defaultFrequencySettings,
            mode: 'spectrogram',
            scale: 'db',
            window: 'hann',
            ctCount: 256,
            frameLength: 64,
          },
        },
      };
    }
    case 'echo': {
      const pulse = source(base, 'sequence', { start: 0, values: [0, 1, 0.4, -0.4] }, 'Input pulse');
      const shift = named(applyUnary(pulse, 'shift', 4), 'Delay by 4'),
        gain = named(applyUnary(shift, 'gain', 0.5), 'Half-strength echo');
      const result = named(
        applyBinary(selectSignal(gain, pulse.selected!), 'add', gain.selected!),
        'Input + echo',
      );
      return {
        ...result,
        view: view(-2, 10, -0.75, 1.25),
        nodes: result.nodes.map((n) => ({
          ...n,
          visible: n.id === pulse.selected || n.id === result.selected,
        })),
        instruments: { example: id, monitor: 'time', tool: 'trace', probe: { dt: 5 } },
      };
    }
    case 'leakage': {
      const tone = source(
        base,
        'cosine',
        { amplitude: 1, frequency: 7.5 / 64, phase: 0 },
        'Off-bin tone',
      );
      return {
        ...tone,
        view: view(0, 63, -1.25, 1.25),
        instruments: {
          example: id,
          monitor: 'frequency',
          frequency: { ...defaultFrequencySettings, scale: 'db' },
        },
      };
    }
    case 'smoothing': {
      const noise = source(base, 'uniformNoise', { amplitude: 1, seed: 21 }, 'Noisy input'),
        kernel = source(noise, 'sequence', { start: 0, values: Array(5).fill(0.2) }, 'Five-tap mean');
      const result = named(
        applyBinary(selectSignal(kernel, noise.selected!), 'convolve', kernel.selected!, {
          min: 0,
          max: 63,
          cells: 64,
        }),
        'Smoothed output',
      );
      return {
        ...result,
        view: view(0, 63, -1.2, 1.2),
        nodes: result.nodes.map((n) => ({ ...n, visible: n.id !== kernel.selected })),
        instruments: { example: id, monitor: 'time', tool: 'trace', probe: { dt: 4 } },
      };
    }
    case 'vowel': {
      // Formant frequencies of an adult male /ɑ/ (Peterson and Barney, 1952); decay = π·bandwidth.
      const tract = sources(base, [
        [
          'dampedSine',
          { amplitude: 1, frequency: 730, phase: 0, decay: 283, center: 0 },
          'Formant F1 · 730 Hz',
        ],
        [
          'dampedSine',
          { amplitude: 0.5, frequency: 1090, phase: 0, decay: 346, center: 0 },
          'Formant F2 · 1,090 Hz',
        ],
        [
          'dampedSine',
          { amplitude: 0.25, frequency: 2440, phase: 0, decay: 534, center: 0 },
          'Formant F3 · 2,440 Hz',
        ],
      ]);
      const response = combine(tract.exp, 'add', tract.ids, 'Vocal-tract impulse response');
      const vowel = named(
        applyUnary(response, 'periodize', 1 / 120, { origin: 0 }),
        'Vowel /a/ at 120 Hz',
      );
      return {
        ...only(vowel, [response.selected, vowel.selected]),
        view: view(0, 0.05, -1.6, 2),
        instruments: {
          example: id,
          monitor: 'frequency',
          frequency: { ...defaultFrequencySettings, scale: 'db', window: 'hann', ctCount: 1024 },
        },
      };
    }
    case 'ecg': {
      // One beat in millivolts; the R wave peaks at 0.34 s.
      const beat = sources(base, [
        ['gaussian', { amplitude: 0.15, center: 0.2, sigma: 0.025 }, 'P wave'],
        ['gaussian', { amplitude: -0.15, center: 0.31, sigma: 0.008 }, 'Q wave'],
        ['gaussian', { amplitude: 1.2, center: 0.34, sigma: 0.01 }, 'R wave'],
        ['gaussian', { amplitude: -0.3, center: 0.37, sigma: 0.009 }, 'S wave'],
        ['gaussian', { amplitude: 0.3, center: 0.6, sigma: 0.045 }, 'T wave'],
      ]);
      const one = combine(beat.exp, 'add', beat.ids, 'One heartbeat (PQRST)');
      const clean = named(applyUnary(one, 'periodize', 60 / 72, { origin: 0 }), 'Clean ECG · 72 bpm');
      const noise = sources(clean, [
        ['sine', { amplitude: 0.2, frequency: 50, phase: 0 }, 'Powerline hum · 50 Hz'],
        ['gaussianNoise', { amplitude: 0.04, seed: 7, hold: 0.0005 }, 'Electrode and amplifier noise'],
      ]);
      const recorded = combine(noise.exp, 'add', [clean.selected!, ...noise.ids], 'Recorded ECG');
      return {
        ...only(recorded, [clean.selected, recorded.selected]),
        view: view(0, 2.5, -0.8, 1.6),
        instruments: {
          example: id,
          monitor: 'frequency',
          frequency: { ...defaultFrequencySettings, scale: 'db', window: 'hann', ctCount: 4096 },
        },
      };
    }
    case 'eeg': {
      const parts = sources(base, [
        [
          'wavePacket',
          { amplitude: 40, frequency: 10, phase: 0, sigma: 0.8, center: 2 },
          'Alpha rhythm · 10 Hz',
        ],
        [
          'wavePacket',
          { amplitude: 15, frequency: 20, phase: 0, sigma: 0.6, center: 5.5 },
          'Beta rhythm · 20 Hz',
        ],
        ['gaussianNoise', { amplitude: 6, seed: 11, hold: 0.002 }, 'Background activity'],
      ]);
      const eeg = combine(parts.exp, 'add', parts.ids, 'EEG channel (µV)');
      return {
        ...only(eeg, [eeg.selected]),
        view: view(0, 8, -70, 70),
        instruments: {
          example: id,
          monitor: 'frequency',
          frequency: spectrogramSettings({ ctCount: 2048, frameLength: 256, overlap: 0.875, range: 60 }),
        },
      };
    }
    case 'fm': {
      const sweeps = sources(base, [
        ['chirp', { amplitude: 1, frequency: 50, rate: 300, phase: 0 }, 'Linear FM · 50 + 300t Hz'],
        [
          'quadChirp',
          { amplitude: 1, frequency: 50, rate: 150, phase: 0 },
          'Quadratic FM · 50 + 150t² Hz',
        ],
      ]);
      return {
        ...only(sweeps.exp, [sweeps.ids[1]]),
        view: view(0, 2, -1.2, 1.2),
        instruments: {
          example: id,
          monitor: 'frequency',
          frequency: spectrogramSettings({ ctCount: 4096, frameLength: 128, overlap: 0.875 }),
        },
      };
    }
    case 'room': {
      // Pulses 0.25 ms wide; an impulse's parameter is its area, so area = height × width.
      const w = 0.00025;
      const paths = sources(base, [
        ['impulse', { amplitude: w, center: 0.001, width: w }, 'Direct sound'],
        ['impulse', { amplitude: 0.6 * w, center: 0.0051, width: w }, 'Reflection · floor'],
        ['impulse', { amplitude: -0.45 * w, center: 0.0077, width: w }, 'Reflection · side wall'],
        ['impulse', { amplitude: 0.35 * w, center: 0.0103, width: w }, 'Reflection · ceiling'],
        ['impulse', { amplitude: -0.3 * w, center: 0.0148, width: w }, 'Reflection · back wall'],
      ]);
      const early = combine(paths.exp, 'add', paths.ids, 'Direct sound and early reflections');
      // RT60 = 0.5 s: the amplitude falls by 10³ (60 dB) when e^(rate·0.5) = 10⁻³.
      const tail = sources(early, [
        ['gaussianNoise', { amplitude: 0.2, seed: 5, hold: 0.0001 }, 'Diffuse sound'],
        ['exponential', { amplitude: 1, rate: -13.8 }, 'Decay · RT60 = 0.5 s'],
        ['step', { amplitude: 1, center: 0.015 }, 'Late reverberation onset'],
      ]);
      const late = combine(tail.exp, 'multiply', tail.ids, 'Late reverberation');
      const room = combine(late, 'add', [early.selected!, late.selected!], 'Room impulse response');
      return {
        ...only(room, [room.selected]),
        view: view(-0.01, 0.6, -0.8, 1.1),
        instruments: {
          example: id,
          monitor: 'frequency',
          frequency: spectrogramSettings({ ctCount: 4096, frameLength: 128, overlap: 0.875, range: 80 }),
        },
      };
    }
    case 'ringdown': {
      const result = source(
        base,
        'dampedSine',
        { amplitude: 1, center: 0, decay: 1.3, frequency: 2, phase: 90 },
        'Ringdown',
      );
      return {
        ...result,
        view: view(-0.5, 3, -1.15, 1.15),
        instruments: {
          example: id,
          monitor: 'time',
          tool: 'measure',
          cursors: { ct: { a: 0, b: 0.5 } },
        },
      };
    }
  }
}
