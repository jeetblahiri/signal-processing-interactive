import type { Domain, Experiment } from '../signal-engine/types.ts';
import { presetLabels, systemNames } from '../systems/lti.ts';
import { mixerPresets } from '../transforms/harmonic-mixer.ts';
import { validateSamplingSettings } from '../transforms/sampling-lab.ts';
import { seriesPresets } from '../transforms/spectral.ts';
import { DYNAMIC_RANGES, OVERLAPS, STFT_WINDOWS } from '../transforms/stft.ts';
import { convolutionPresets } from './convolution-lab.ts';
import { foundationDefaults, foundationExperiment, type FoundationSettings } from './foundations.ts';
import { TF_DURATION, TF_LENGTHS, TF_RATE, tfScenarios } from './time-frequency.ts';

/**
 * The control settings of each lesson's lab, as they travel in a shared link. A link is
 * untrusted input, so every value is checked against the range its control allows before a
 * lab renders it. Keys that a lab does not know are rejected.
 */
export type LabSettings = Record<string, unknown>;
type Check = (value: unknown) => boolean;

const within =
  (min: number, max: number): Check =>
  (v) =>
    typeof v === 'number' && Number.isFinite(v) && v >= min && v <= max;
const whole =
  (min: number, max: number): Check =>
  (v) =>
    Number.isInteger(v) && within(min, max)(v);
const oneOf =
  (...allowed: readonly (string | number | null)[]): Check =>
  (v) =>
    allowed.includes(v as string);
const flag: Check = (v) => typeof v === 'boolean';
const list =
  (max: number): Check =>
  (v) =>
    Array.isArray(v) && v.length > 0 && v.length <= max && v.every(within(-1e6, 1e6));
const object = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);
const record =
  (fields: Record<string, Check>): Check =>
  (v) =>
    object(v) &&
    Object.keys(v).length === Object.keys(fields).length &&
    Object.entries(fields).every(([k, check]) => Object.hasOwn(v, k) && check(v[k]));

/** A preset name, or a reference to a Studio signal checked later against the experiment. */
const reference = (v: unknown) =>
  typeof v === 'string' && v.length <= 103 && /^(signal:|studio\/)./u.test(v);
const input =
  (presets: readonly string[]): Check =>
  (v) =>
    reference(v) || presets.includes(v as string);

const domain = oneOf('ct', 'dt');
const component = oneOf('Magnitude', 'Phase', 'Real', 'Imaginary');
const sequence = record({ start: whole(-32, 32), values: list(64) });
const activity = oneOf('mixer', 'explore', 'practice');

const foundation =
  (lesson: string): Check =>
  (v) => {
    if (!object(v) || !domain(v.domain)) return false;
    const defaults = foundationDefaults(lesson, v.domain as Domain);
    const fits = Object.entries(defaults).every(([key, initial]) => {
      const x = v[key];
      if (key === 'values') return list(64)(x);
      if (key === 'domain') return true;
      if (key === 'generator') return x === 'sine' || x === 'cosine';
      if (key === 'preset') return oneOf('order', 'scale', 'amplitude', 'resampling')(x);
      if (key === 'width') return within(0.05, 32)(x);
      if (key === 'decimation' || key === 'expansion') return whole(1, 4)(x);
      if (key === 'phase') return within(-180, 180)(x);
      return typeof initial === 'number' ? within(-32, 32)(x) : typeof x === typeof initial;
    });
    if (!fits || Object.keys(v).length !== Object.keys(defaults).length) return false;
    try {
      foundationExperiment(lesson, v as FoundationSettings);
      return true;
    } catch {
      return false;
    }
  };

const poles = record({
  shape: oneOf('single', 'real', 'pair'),
  first: within(-3, 3),
  second: within(-3, 3),
  imag: within(0, 3),
  zero: within(-3, 3),
  hasZero: flag,
  sided: oneOf('Right-sided', 'Left-sided', 'Two-sided', 'Memoryless'),
});
const rational = { domain, settings: poles, probe: within(0, 1) };

const harmonics: Check = (v) =>
  Array.isArray(v) &&
  v.length === 7 &&
  v.every((h, i) =>
    record({
      order: oneOf(i + 1),
      amplitude: within(0, 1.5),
      phase: within(-180, 180),
      muted: flag,
    })(h),
  );

const schemas: Record<string, Record<string, Check>> = {
  fundamentals: { settings: foundation('fundamentals') },
  representations: { settings: foundation('representations') },
  complex: { settings: foundation('complex') },
  // Both chain labs run in one component, so both report its view setting.
  transformations: { settings: foundation('transformations'), view: oneOf('chain', 'measurements') },
  classification: { settings: foundation('classification'), view: oneOf('chain', 'measurements') },
  systems: {
    system: oneOf(...Object.keys(systemNames)),
    property: oneOf('linearity', 'invariance', 'causality', 'memory', 'stability', 'inverse'),
    first: input(Object.keys(presetLabels)),
    second: input(Object.keys(presetLabels)),
    a: within(-3, 3),
    b: within(-3, 3),
    d: whole(-6, 6),
  },
  'convolution-ct': {
    x: input(Object.keys(convolutionPresets)),
    h: input(Object.keys(convolutionPresets)),
    bounds: oneOf('2', '3', '4', '5', '8', '-1,2', '0,3'),
    cells: oneOf(60, 120, 240, 480),
    position: within(-64, 64),
    mode: oneOf('predict', 'explore'),
    orientation: oneOf('original', 'flipped', 'slide'),
  },
  'convolution-dt': {
    x: sequence,
    h: sequence,
    position: within(-256, 256),
    mode: oneOf('predict', 'explore'),
    orientation: oneOf('original', 'flipped', 'slide'),
  },
  equations: {
    domain,
    order: oneOf(1, 2),
    input: input(Object.keys(presetLabels)),
    tau: within(0.05, 10),
    omega: within(0.1, 20),
    zeta: within(0, 5),
    a: within(-1.6, 1.6),
    b: within(-1.6, 1.6),
    y0: within(-2, 2),
    v0: within(-2, 2),
    probe: within(0, 2),
  },
  series: {
    activity,
    preset: oneOf(...Object.keys(mixerPresets), 'custom'),
    partials: harmonics,
    fundamental: oneOf(0.5, 1, 2, 4),
    harmonic: whole(1, 7),
    domain,
    source: input(seriesPresets),
    order: whole(0, 64),
    size: whole(4, 32),
    period: within(0.5, 4),
    selected: whole(0, 64),
    component,
  },
  ctft: {
    activity,
    source: input(['Gaussian', 'Rectangular pulse']),
    width: within(0.1, 1.5),
    shift: within(-1.5, 1.5),
    half: within(1, 6),
    band: within(5, 60),
    component,
  },
  dtft: {
    activity,
    source: input(['Manual sequence']),
    values: list(128),
    start: whole(-16, 16),
    length: whole(4, 64),
    component,
  },
  dft: {
    activity,
    source: input(['Test tone', 'Manual sequence']),
    cycles: within(1, 7),
    length: oneOf(16, 32, 64, 128),
    padding: oneOf(1, 2, 4),
    window: oneOf('rectangular', 'hann', 'hamming'),
    method: oneOf('FFT', 'Direct DFT'),
    component,
    values: list(128),
    bin: whole(0, 511),
  },
  stft: {
    settings: record({
      scenario: oneOf(...tfScenarios.map((s) => s.id)),
      window: oneOf(...STFT_WINDOWS),
      length: oneOf(...TF_LENGTHS),
      overlap: oneOf(...OVERLAPS),
      range: oneOf(...DYNAMIC_RANGES),
    }),
    compare: oneOf(0, ...TF_LENGTHS),
    truth: flag,
    zoomed: flag,
    time: within(0, TF_DURATION),
    frequency: (v) => v === null || within(0, TF_RATE / 2)(v),
  },
  response: {
    source: input(['Test tone']),
    kind: oneOf('lowpass', 'highpass', 'bandpass', 'bandstop'),
    cutoff: within(0.05, 0.35),
    length: (v) => whole(7, 63)(v) && (v as number) % 2 === 1,
    probe: within(0.01, 0.49),
    component,
  },
  sampling: { settings: validateSamplingSettings },
  modulation: {
    source: input(['Single tone', 'Two tones']),
    mode: oneOf('Suppressed carrier', 'Conventional AM'),
    frequency: within(0.5, 4),
    carrier: within(1, 16),
    amplitude: within(0.1, 2),
    depth: within(0, 1.5),
  },
  // One component serves all three, and reports its plane even where the lesson fixes it.
  laplace: rational,
  ztransform: rational,
  poles: rational,
};

const discreteLabs = ['systems', 'dtft', 'dft', 'response'];
/** The time domain of the Studio signals a lab reads; two labs choose it with a control. */
function inputDomain(lesson: string, settings: LabSettings): Domain {
  if (lesson === 'series' || lesson === 'equations') return settings.domain === 'dt' ? 'dt' : 'ct';
  return discreteLabs.includes(lesson) ? 'dt' : 'ct';
}

export const labLessons = Object.keys(schemas);

/** Every reference to a Studio signal inside a lab's settings. */
export function referencedSignals(settings: LabSettings): string[] {
  const values = Object.values(settings).flatMap((v) => (object(v) ? Object.values(v) : [v]));
  return [
    ...new Set(values.filter(reference).map((v) => (v as string).replace(/^(signal:|studio\/)/, ''))),
  ];
}

export function validateLabSettings(
  lesson: string,
  settings: unknown,
  experiment?: Experiment,
): asserts settings is LabSettings {
  const schema = Object.hasOwn(schemas, lesson) ? schemas[lesson] : undefined;
  if (!schema) throw new Error('This link points to a lesson that does not exist.');
  if (!object(settings)) throw new Error('This link has no lab settings.');
  for (const [key, value] of Object.entries(settings))
    if (!Object.hasOwn(schema, key) || !schema[key](value))
      throw new Error('This link contains a lab setting outside its range: ' + key.slice(0, 40) + '.');
  const needed = inputDomain(lesson, settings);
  for (const id of referencedSignals(settings))
    if (!experiment?.nodes.some((n) => n.id === id && n.domain === needed))
      throw new Error('This link refers to a Studio signal that it does not include.');
}
