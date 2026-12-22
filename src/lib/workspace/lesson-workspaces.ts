import { lessons } from '../curriculum/lessons.ts';
import { foundationDefaults, foundationExperiment } from '../curriculum/foundations.ts';
import type {
  Domain,
  Experiment,
  Generator,
  OperationWindow,
  Params,
  Viewport,
} from '../signal-engine/types.ts';
import { defaultFrequencySettings } from '../transforms/studio-frequency.ts';
import { defaultSamplingSettings } from '../transforms/sampling-lab.ts';
import { configureConvolution } from './convolution.ts';
import type { StudioInstruments } from './instruments.ts';
import {
  applyBinary,
  applyUnary,
  createComplexPair,
  createSource,
  selectSignal,
  updateParams,
} from './model.ts';

/**
 * "Experiment in Studio": a ready-made workspace for every lesson, with one thing to try.
 * Each uses ordinary editable signals, so a student can keep building from it.
 */
type Setup = { task: string; build: () => Experiment };

const view = (xMin: number, xMax: number, yMin: number, yMax: number): Viewport => ({
  xMin,
  xMax,
  yMin,
  yMax,
});
const empty = (domain: Domain, v: Viewport): Experiment => ({
  version: 1,
  title: 'Lesson experiment',
  nodes: [],
  selected: null,
  domain,
  view: v,
});
const name = (exp: Experiment, title: string): Experiment => ({
  ...exp,
  nodes: exp.nodes.map((n) => (n.id === exp.selected ? { ...n, name: title } : n)),
});
function source(exp: Experiment, g: Generator, params: Params, title: string) {
  const next = createSource(exp, g, exp.domain);
  return name(updateParams(next, next.selected!, params), title);
}
const show = (exp: Experiment, ...ids: (string | null)[]): Experiment => ({
  ...exp,
  nodes: exp.nodes.map((n) => ({ ...n, visible: ids.includes(n.id) })),
});
const use = (exp: Experiment, instruments: StudioInstruments): Experiment => ({ ...exp, instruments });
const spectrum = (patch: Partial<typeof defaultFrequencySettings> = {}): StudioInstruments => ({
  monitor: 'frequency',
  frequency: { ...defaultFrequencySettings, ...patch },
});
/** rⁿu[n], or its continuous counterpart, as a causal exponential with an optional carrier. */
const causal = (decay: number, frequency = 0): Params => ({
  amplitude: 1,
  frequency,
  phase: 90,
  decay,
  center: 0,
});

const setups: Record<string, Setup> = {
  fundamentals: {
    task: 'Cursor A marks a peak of the reference and B the same peak of the shifted cosine. Set the shifted phase to 45°. Where must B move to?',
    build: () => {
      const a = source(
        empty('ct', view(-1.5, 1.5, -1.3, 1.3)),
        'cosine',
        { amplitude: 1, frequency: 1, phase: 0 },
        'Reference · 0°',
      );
      const b = source(a, 'cosine', { amplitude: 0.8, frequency: 1, phase: 90 }, 'Shifted · 90°');
      return use(b, { monitor: 'time', tool: 'measure', cursors: { ct: { a: 0, b: -0.25 } } });
    },
  },
  representations: {
    task: 'Both sequences have the same samples although their frequencies differ by 1 cycle per sample. Change 1.125 to 0.875. Why do the samples still match?',
    build: () => {
      const a = source(
        empty('dt', view(-8, 16, -1.3, 1.3)),
        'cosine',
        { amplitude: 1, frequency: 0.125, phase: 0 },
        'f = 0.125',
      );
      const b = source(a, 'cosine', { amplitude: 1, frequency: 1.125, phase: 0 }, 'f = 1.125');
      return use(b, { monitor: 'time' });
    },
  },
  complex: {
    task: 'These are the real and imaginary parts of one decaying phasor. Change the envelope rate to 0. What path does the phasor trace now?',
    build: () =>
      use({ ...createComplexPair(empty('ct', view(-0.5, 4, -1.3, 1.3)), -0.5, 1) }, { monitor: 'time' }),
  },
  transformations: {
    task: 'Step through the chain and predict each waveform before you reveal it.',
    build: () =>
      use(foundationExperiment('transformations', foundationDefaults('transformations', 'ct')), {
        monitor: 'chain',
        chainMode: 'explore',
      }),
  },
  classification: {
    task: 'The even and odd parts add up to a signal that is zero for t < 0. Add them in the inspector to check, then compare their window energies in Analysis.',
    build: () => {
      const x = source(
        empty('ct', view(-3, 3, -0.8, 1.2)),
        'dampedSine',
        causal(1),
        'Causal exponential',
      );
      const even = name(applyUnary(x, 'even', 1), 'Even part');
      return use(name(applyUnary(selectSignal(even, x.selected!), 'odd', 1), 'Odd part'), {
        monitor: 'time',
      });
    },
  },
  systems: {
    task: 'Trace the output at n = 2 back to the two input samples it averages. Then move the input center by 3. Does the output move by 3 as well?',
    build: () => {
      const x = source(
        empty('dt', view(-8, 12, -0.4, 1.3)),
        'triangle',
        { amplitude: 1, center: 2, width: 8 },
        'Input',
      );
      const delayed = name(applyUnary(x, 'shift', 1), 'Input delayed by 1');
      const sum = name(applyBinary(selectSignal(delayed, x.selected!), 'add', delayed.selected!), 'Sum');
      const y = name(applyUnary(sum, 'gain', 0.5), 'Two-point average');
      return use(show(y, x.selected, y.selected), { monitor: 'time', tool: 'trace', probe: { dt: 2 } });
    },
  },
  'convolution-ct': {
    task: 'Slide the kernel until the overlap is largest. What shape will the output have if you double the width of one pulse?',
    build: () => {
      const x = source(
        empty('ct', view(-2, 2, -0.3, 1.3)),
        'rectangle',
        { amplitude: 1, center: 0, width: 1 },
        'Input pulse',
      );
      const h = source(x, 'rectangle', { amplitude: 1, center: 0, width: 1 }, 'Kernel');
      return convolved(h, x.selected!, h.selected!, { min: -2, max: 2, cells: 240 }, 'Output', 0);
    },
  },
  'convolution-dt': {
    task: 'Predict the output at n = 2, then slide the kernel there to check. The output should have 3 + 3 − 1 = 5 samples.',
    build: () => {
      const x = source(
        empty('dt', view(-3, 8, -0.5, 4.5)),
        'sequence',
        { start: 0, values: [1, 2, 1] },
        'Input',
      );
      const h = source(x, 'sequence', { start: 0, values: [1, 1, 1] }, 'Kernel');
      return convolved(h, x.selected!, h.selected!, { min: -4, max: 8, cells: 13 }, 'Output', 1);
    },
  },
  equations: {
    task: 'The step response of y[n] = x[n] + 0.7y[n−1] settles at 1/(1 − 0.7) ≈ 3.33. Set the impulse response decay to 0.223, a pole at 0.8. Where does it settle now, and does it take longer?',
    build: () => {
      const x = source(
        empty('dt', view(-4, 30, -0.5, 5.5)),
        'step',
        { amplitude: 1, center: 0 },
        'Step input',
      );
      const h = source(
        x,
        'dampedSine',
        causal(Number((-Math.log(0.7)).toPrecision(6))),
        'Impulse response · 0.7ⁿu[n]',
      );
      const y = name(
        applyBinary(selectSignal(h, x.selected!), 'convolve', h.selected!, {
          min: -4,
          max: 60,
          cells: 65,
        }),
        'Step response',
      );
      return use(show(y, x.selected, y.selected), {
        monitor: 'time',
        tool: 'measure',
        cursors: { dt: { a: 0, b: 12 } },
      });
    },
  },
  series: {
    task: 'Three odd harmonics already resemble the square wave. Add a sine at 7 Hz with amplitude 4/(7π) ≈ 0.182. Which part of the waveform improves least?',
    build: () => {
      let exp = source(
        empty('ct', view(-1, 1, -1.5, 1.5)),
        'squareWave',
        { amplitude: 1, period: 1, duty: 0.5, center: 0 },
        'Target square wave',
      );
      const target = exp.selected,
        ids: string[] = [];
      for (const k of [1, 3, 5]) {
        exp = source(
          exp,
          'sine',
          { amplitude: Number((4 / (k * Math.PI)).toPrecision(6)), frequency: k, phase: 0 },
          'Harmonic ' + k,
        );
        ids.push(exp.selected!);
      }
      exp = applyBinary(selectSignal(exp, ids[0]), 'add', ids[1]);
      exp = name(applyBinary(exp, 'add', ids[2]), 'Harmonics 1 + 3 + 5');
      return use(show(exp, target, exp.selected), { monitor: 'time' });
    },
  },
  ctft: {
    task: 'A pulse 1 s wide has spectral nulls at 1, 2, 3 … Hz. Halve its width. Where does the first null go?',
    build: () =>
      use(
        source(
          empty('ct', view(-8, 8, -0.3, 1.3)),
          'rectangle',
          { amplitude: 1, center: 0, width: 1 },
          'Pulse · 1 s wide',
        ),
        spectrum({ ctCount: 256, window: 'rectangular' }),
      ),
  },
  dtft: {
    task: 'Two equal taps cancel at 0.5 cycles per sample. Change the values to 1, −1. Which frequency does the filter remove now?',
    build: () =>
      use(
        source(
          empty('dt', view(0, 63, -1.3, 1.3)),
          'sequence',
          { start: 0, values: [1, 1] },
          'Two taps · [1, 1]',
        ),
        spectrum({ window: 'rectangular' }),
      ),
  },
  dft: {
    task: 'The tone completes 8 cycles in 64 samples, so it fills one bin. Set its frequency to 7.5/64 ≈ 0.1172 and watch it leak. Then try a Hann window.',
    build: () =>
      use(
        source(
          empty('dt', view(0, 63, -1.3, 1.3)),
          'cosine',
          { amplitude: 1, frequency: 0.125, phase: 0 },
          'On-bin tone · 8/64',
        ),
        spectrum({ window: 'rectangular', scale: 'db' }),
      ),
  },
  stft: {
    task: 'Two packets play one after the other. Shorten the frame to 32 samples, then lengthen it to 256. Which one places them better in time, and which in frequency?',
    build: () => {
      const a = source(
        empty('ct', view(0, 4, -2, 2)),
        'wavePacket',
        { amplitude: 1, frequency: 10, phase: 0, sigma: 0.3, center: 1 },
        'Packet · 10 Hz',
      );
      const b = source(
        a,
        'wavePacket',
        { amplitude: 1, frequency: 25, phase: 0, sigma: 0.3, center: 3 },
        'Packet · 25 Hz',
      );
      const both = name(applyBinary(b, 'add', a.selected!), 'Both packets');
      return use(
        show(both, both.selected),
        spectrum({ mode: 'spectrogram', scale: 'db', window: 'hann', ctCount: 512, frameLength: 128 }),
      );
    },
  },
  response: {
    task: 'The four-point average removes the tone at 0.25 cycles per sample and keeps most of the one at 0.0625. Select the input to compare the two spectra.',
    build: () => {
      const x = source(
        empty('dt', view(8, 71, -2.2, 2.2)),
        'twoTone',
        { amplitude: 1, frequency: 0.0625, phase: 0, amplitude2: 1, frequency2: 0.25, phase2: 0 },
        'Input · two tones',
      );
      const h = source(
        x,
        'sequence',
        { start: 0, values: [0.25, 0.25, 0.25, 0.25] },
        'Four-point average',
      );
      const y = name(
        applyBinary(selectSignal(h, x.selected!), 'convolve', h.selected!, {
          min: 0,
          max: 79,
          cells: 80,
        }),
        'Filtered output',
      );
      return use(show(y, x.selected, y.selected), spectrum({ window: 'rectangular' }));
    },
  },
  sampling: {
    task: 'A 7 Hz cosine is sampled 8 times per second. Predict the frequency its samples appear to have, then raise the rate above 14 Hz.',
    build: () => {
      const x = source(
        empty('ct', view(0, 1, -1.3, 1.3)),
        'cosine',
        { amplitude: 1, frequency: 7, phase: 0 },
        'Analog input · 7 Hz',
      );
      return use(x, {
        monitor: 'sampling',
        sampling: { ...defaultSamplingSettings, source: 'signal:' + x.selected },
      });
    },
  },
  modulation: {
    task: 'Multiplying by a 10 Hz carrier moves the 1 Hz message to 9 and 11 Hz. Change the carrier to 14 Hz. Where will the two lines appear?',
    build: () => {
      const m = source(
        empty('ct', view(0, 4, -1.3, 1.3)),
        'cosine',
        { amplitude: 1, frequency: 1, phase: 0 },
        'Message · 1 Hz',
      );
      const c = source(m, 'cosine', { amplitude: 1, frequency: 10, phase: 0 }, 'Carrier · 10 Hz');
      const y = name(
        applyBinary(selectSignal(c, m.selected!), 'multiply', c.selected!),
        'Modulated signal',
      );
      return use(show(y, m.selected, y.selected), spectrum({ ctCount: 256, window: 'rectangular' }));
    },
  },
  laplace: {
    task: 'The oscillation has poles at s = −1 ± j2π, so its envelope falls by 1/e each second. Set both decay rates to 0.2. How far from the imaginary axis are the poles now?',
    build: () => {
      const e = source(
        empty('ct', view(-0.5, 5, -1.2, 1.2)),
        'dampedSine',
        causal(1),
        'Envelope · pole at −1',
      );
      const y = source(e, 'dampedSine', causal(1, 1), 'Pole pair at −1 ± j2π');
      return use(selectSignal(y, e.selected!), {
        monitor: 'time',
        tool: 'measure',
        cursors: { ct: { a: 0, b: 1 } },
      });
    },
  },
  ztransform: {
    task: 'A pole at z = 0.8 multiplies the sequence by 0.8 at every step. Set the decay to 0. Where is the pole, and does the sequence still die away?',
    build: () =>
      use(
        source(
          empty('dt', view(-4, 24, -0.3, 1.2)),
          'dampedSine',
          causal(Number((-Math.log(0.8)).toPrecision(6))),
          '0.8ⁿu[n]',
        ),
        { monitor: 'time', tool: 'measure', cursors: { dt: { a: 0, b: 1 } } },
      ),
  },
  poles: {
    task: 'This response comes from a pole pair of radius 0.9 at ±0.125 cycles per sample, so the spectrum peaks near there. Reduce the decay to 0.05. What happens to the peak?',
    build: () =>
      use(
        source(
          empty('dt', view(0, 63, -1.2, 1.2)),
          'dampedSine',
          causal(Number((-Math.log(0.9)).toPrecision(6)), 0.125),
          'Pole pair · radius 0.9',
        ),
        spectrum({ window: 'rectangular' }),
      ),
  },
};

function convolved(
  exp: Experiment,
  left: string,
  right: string,
  window: OperationWindow,
  title: string,
  position: number,
): Experiment {
  const y = name(configureConvolution(exp, left, right, window), title);
  return use(y, {
    ...y.instruments,
    convolutionPosition: position,
    convolutionMode: 'explore',
    convolutionOrientation: 'slide',
  });
}

export function lessonTask(lesson: string | undefined): string | undefined {
  return lesson !== undefined && Object.hasOwn(setups, lesson) ? setups[lesson].task : undefined;
}

export function lessonWorkspace(id: string): Experiment {
  const lesson = lessons.find((l) => l.id === id);
  if (!lesson) throw new Error('Choose a lesson from the course.');
  const exp = setups[id].build();
  return { ...exp, title: lesson.title, instruments: { ...exp.instruments, lesson: id } };
}
