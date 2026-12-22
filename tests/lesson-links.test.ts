import test from 'node:test';
import assert from 'node:assert/strict';
import { lessons } from '../src/lib/curriculum/lessons.ts';
import { theory } from '../src/lib/curriculum/theory.ts';
import {
  findConcept,
  generatorTheory,
  monitorTheory,
  operationTheory,
  signalTheory,
} from '../src/lib/curriculum/theory-links.ts';
import { compile } from '../src/lib/signal-engine/graph.ts';
import { generators } from '../src/lib/signal-engine/generators.ts';
import type { Experiment } from '../src/lib/signal-engine/types.ts';
import {
  amplitudeSpectrum,
  defaultFrequencySettings,
  frequencyRecord,
} from '../src/lib/transforms/studio-frequency.ts';
import { lessonTask, lessonWorkspace } from '../src/lib/workspace/lesson-workspaces.ts';
import { updateParams } from '../src/lib/workspace/model.ts';
import { exportJSON, parseExperiment } from '../src/lib/workspace/persistence.ts';

test('every theory link names a concept that exists', () => {
  assert.deepEqual(Object.keys(generatorTheory).sort(), [...generators].sort());
  const refs = [...Object.values(generatorTheory), ...Object.values(operationTheory)].flatMap((r) =>
    'lesson' in r ? [r] : [r.ct, r.dt],
  );
  for (const domain of ['ct', 'dt'] as const)
    for (const monitor of ['time', 'frequency', 'chain', 'convolution', 'sampling'])
      for (const tool of ['none', 'measure', 'trace', 'spectrum', 'spectrogram'])
        refs.push(monitorTheory(monitor, tool, domain));
  for (const r of refs) assert.ok(findConcept(r) >= 0, `${r.lesson}: ${r.concept}`);
  assert.equal(findConcept({ lesson: 'dft', concept: 'Nope' }), -1);
  assert.equal(findConcept({ lesson: 'nope', concept: 'Bins' }), -1);
});

test('concept titles are unique within a lesson, so an anchor is unambiguous', () => {
  for (const l of lessons) {
    const titles = theory[l.id].concepts.map((c) => c.title);
    assert.equal(new Set(titles).size, titles.length, l.id);
  }
});

test('every lesson opens a valid Studio workspace that links back to it', () => {
  for (const l of lessons) {
    const exp = lessonWorkspace(l.id);
    assert.deepEqual(parseExperiment(exportJSON(exp)), exp, l.id);
    assert.equal(exp.title, l.title);
    assert.equal(exp.instruments?.lesson, l.id);
    assert.ok(
      exp.nodes.some((n) => n.id === exp.selected && n.visible && n.domain === exp.domain),
      l.id,
    );
    assert.ok(lessonTask(l.id)!.length > 40, l.id);
    assert.ok(findConcept(signalTheory(exp.nodes.find((n) => n.id === exp.selected)!)) >= 0);
  }
  assert.throws(() => lessonWorkspace('toString'), /Choose a lesson/);
  assert.equal(lessonTask('toString'), undefined);
  assert.equal(lessonTask(undefined), undefined);
});

const value = (exp: Experiment, x: number, id = exp.selected!) => compile(exp.nodes, id)(x);
const set = (exp: Experiment, name: RegExp, params: Record<string, number | number[]>) =>
  updateParams(exp, exp.nodes.find((n) => name.test(n.name))!.id, params);
const lines = (exp: Experiment, id = exp.selected!) => {
  const s = exp.instruments!.frequency ?? defaultFrequencySettings;
  const a = amplitudeSpectrum(frequencyRecord(exp.nodes, id, exp.view, s.ctCount), s.window, s.padding);
  return (f: number) => a.amplitudes[Math.round(f / a.binSpacing)];
};
const near = (a: number, b: number, tolerance = 1e-6) =>
  assert.ok(Math.abs(a - b) <= tolerance, `${a} is not ${b}`);

test('the numbers in the lesson tasks are what the workspaces show', () => {
  // Phase as a time offset: 90° at 1 Hz is a peak 0.25 s early, and 45° half of that.
  near(value(lessonWorkspace('fundamentals'), -0.25), 0.8);
  near(value(set(lessonWorkspace('fundamentals'), /Shifted/, { phase: 45 }), -0.125), 0.8);

  const circle = lessonWorkspace('representations');
  for (const f of [1.125, 0.875])
    for (let n = -8; n <= 16; n++)
      near(value(set(circle, /1\.125/, { frequency: f }), n), Math.cos((2 * Math.PI * n) / 8), 1e-9);

  const parts = lessonWorkspace('classification');
  const [x, even, odd] = parts.nodes.map((n) => n.id);
  for (const t of [-2, -0.5, 0, 1.5])
    near(value(parts, t, even) + value(parts, t, odd), value(parts, t, x));

  const average = lessonWorkspace('systems');
  const input = average.nodes[0].id;
  near(value(average, 2), (value(average, 2, input) + value(average, 1, input)) / 2);

  const sum = lessonWorkspace('convolution-dt');
  assert.deepEqual(
    [-1, 0, 1, 2, 3, 4, 5].map((n) => value(sum, n)),
    [0, 1, 3, 4, 3, 1, 0],
  );

  near(value(lessonWorkspace('equations'), 30), 1 / 0.3, 1e-3);
  near(value(set(lessonWorkspace('equations'), /Impulse/, { decay: 0.223 }), 30), 5, 0.02);

  near(value(lessonWorkspace('laplace'), 1) / value(lessonWorkspace('laplace'), 0), Math.exp(-1));
  near(value(lessonWorkspace('ztransform'), 5), 0.8 ** 5, 1e-5);
  near(value(set(lessonWorkspace('ztransform'), /0\.8/, { decay: 0 }), 20), 1);
});

test('the spectra in the lesson tasks show the stated lines and nulls', () => {
  const pulse = lines(lessonWorkspace('ctft'));
  for (const f of [1, 2, 3]) near(pulse(f), 0, 1e-9);
  assert.ok(pulse(0.5) > 0.05);
  const half = lines(set(lessonWorkspace('ctft'), /Pulse/, { width: 0.5 }));
  assert.ok(half(1) > 0.02);
  near(half(2), 0, 1e-9);

  near(lines(lessonWorkspace('dtft'))(0.5), 0, 1e-9);
  near(lines(set(lessonWorkspace('dtft'), /taps/, { values: [1, -1] }))(0), 0, 1e-9);

  const tone = lessonWorkspace('dft');
  near(lines(tone)(0.125), 1, 1e-9);
  near(lines(tone)(10 / 64), 0, 1e-9);
  assert.ok(lines(set(tone, /On-bin/, { frequency: 7.5 / 64 }))(10 / 64) > 0.05);

  const filtered = lessonWorkspace('response'),
    out = lines(filtered);
  near(out(0.25), 0, 1e-9);
  assert.ok(out(0.0625) > 0.9);
  near(lines(filtered, filtered.nodes[0].id)(0.25), 1, 1e-9);

  const am = lessonWorkspace('modulation');
  for (const [f, a] of [
    [9, 0.5],
    [11, 0.5],
    [10, 0],
    [1, 0],
  ])
    near(lines(am)(f), a, 1e-9);

  const pole = lines(lessonWorkspace('poles'));
  assert.ok(pole(0.125) > pole(0.0625) && pole(0.125) > pole(0.1875));
});
