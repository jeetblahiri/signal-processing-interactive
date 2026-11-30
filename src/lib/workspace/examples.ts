import { applyBinary, applyUnary, createSource, selectSignal, updateParams } from './model.ts';
import { defaultFrequencySettings } from '../transforms/studio-frequency.ts';
import type { Experiment, Generator, Params, Viewport } from '../signal-engine/types.ts';

import { examples, type ExampleId } from '../curriculum/studio-examples.ts';
export { examples, type ExampleId };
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
