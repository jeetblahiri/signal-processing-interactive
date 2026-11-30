import assert from 'node:assert/strict';
import test from 'node:test';
import { defaultSamplingSettings, type SamplingSettings } from '../src/lib/transforms/sampling-lab.ts';
import { exportJSON, parseExperiment } from '../src/lib/workspace/persistence.ts';
import {
  applyUnary,
  createHistory,
  createSource,
  historyReducer,
  initialExperiment,
  removeSignal,
  selectSignal,
  setDomain,
} from '../src/lib/workspace/model.ts';
import {
  lessonSamplingSettings,
  openSamplingInStudio,
  studioSamplingSettings,
} from '../src/lib/workspace/sampling.ts';

test('the active sampler follows new signals, derived outputs, and explicit rack selection', () => {
  const exp = openSamplingInStudio(initialExperiment(), { ...defaultSamplingSettings, rate: 16 });
  const original = selectSignal(exp, exp.selected!);
  const generated = createSource(original, 'squareWave', 'ct');
  const derived = applyUnary(generated, 'gain', 2);
  for (const stage of [original, generated, derived]) {
    assert.equal(studioSamplingSettings(stage).source, 'signal:' + stage.selected);
    assert.equal(studioSamplingSettings(stage).rate, 16);
  }
  const off = { ...derived, instruments: { ...derived.instruments, monitor: 'time' as const } };
  assert.deepEqual(
    selectSignal(off, original.selected!).instruments?.sampling,
    off.instruments.sampling,
  );
});

test('Studio initially samples the selected CT graph while lessons start with a repeatable worked tone', () => {
  const exp = initialExperiment();
  assert.deepEqual(parseExperiment(exportJSON(exp)), exp);
  assert.deepEqual(lessonSamplingSettings(exp), defaultSamplingSettings);
  assert.equal(studioSamplingSettings(exp).source, 'signal:' + exp.selected);
  assert.equal(studioSamplingSettings(exp).mode, 'predict');
  assert.deepEqual(studioSamplingSettings(setDomain(exp, 'dt')), defaultSamplingSettings);
  const active = { ...exp, instruments: { monitor: 'sampling' as const } };
  assert.deepEqual(lessonSamplingSettings(active), studioSamplingSettings(active));
});

test('lesson handoff and JSON retain a derived CT input, experiment graph, and original instrument settings', () => {
  const source = applyUnary(initialExperiment(), 'gain', 1.5),
    id = source.selected!;
  const exp = createSource(source, 'sequence', 'dt');
  exp.instruments = { monitor: 'time', cursors: { ct: { a: 0.1, b: 0.4 } }, tool: 'trace' };
  const settings: SamplingSettings = {
    ...defaultSamplingSettings,
    source: 'signal:' + id,
    rate: 12.5,
    radius: 7,
    duration: 2,
    method: 'linear',
    mode: 'explore',
  };
  const opened = openSamplingInStudio(exp, settings);
  assert.equal(opened.selected, id);
  assert.equal(opened.domain, 'ct');
  assert.equal(opened.nodes, exp.nodes);
  assert.equal(opened.title, exp.title);
  assert.equal(opened.instruments?.tool, 'trace');
  assert.equal(opened.instruments?.cursors, exp.instruments.cursors);
  assert.deepEqual(opened.instruments?.sampling, settings);
  assert.notEqual(opened.instruments?.sampling, settings);
  const restored = parseExperiment(exportJSON(opened));
  assert.deepEqual(lessonSamplingSettings(restored), settings);
  assert.deepEqual(studioSamplingSettings(restored), settings);
  const history = historyReducer(createHistory(exp), { type: 'commit', next: opened });
  assert.equal(historyReducer(history, { type: 'undo' }).present, exp);
});

test('a built-in tone reopens intact without accumulating rack nodes or modifying the active CT view', () => {
  const exp = initialExperiment();
  const settings: SamplingSettings = {
    ...defaultSamplingSettings,
    frequency: 6.25,
    phase: -35,
    rate: 9.75,
    method: 'hold',
  };
  const opened = openSamplingInStudio(exp, settings);
  const again = openSamplingInStudio(opened, lessonSamplingSettings(opened));
  assert.equal(again.nodes, exp.nodes);
  assert.equal(again.view, exp.view);
  assert.equal(again.selected, exp.selected);
  assert.deepEqual(parseExperiment(exportJSON(again)).instruments?.sampling, settings);
});

test('deleting a sampling input resets its reference, even when the id is reused, and undo restores it', () => {
  const derived = applyUnary(initialExperiment(), 'reverse', 1);
  const id = derived.selected!;
  const settings = { ...defaultSamplingSettings, source: 'signal:' + id, rate: 14, radius: 12 };
  const opened = openSamplingInStudio(derived, settings);
  const removed = removeSignal(opened, id);
  const expected = { ...settings, source: 'tone' };
  assert.deepEqual(removed.instruments?.sampling, expected);
  const newSource = createSource(removed, 'gaussian', 'ct');
  assert.equal(newSource.selected, id);
  assert.deepEqual(studioSamplingSettings(newSource), expected);
  const history = historyReducer(createHistory(opened), { type: 'commit', next: removed });
  assert.deepEqual(studioSamplingSettings(historyReducer(history, { type: 'undo' }).present), settings);
});

test('stale or DT input links fall back to the tone; malformed sample settings are rejected on import', () => {
  const exp = createSource(initialExperiment(), 'sequence', 'dt');
  for (const source of ['signal:missing', 'signal:' + exp.selected]) {
    const settings = { ...defaultSamplingSettings, source, rate: 13 };
    const saved = parseExperiment(
      JSON.stringify({ ...exp, instruments: { monitor: 'sampling', sampling: settings } }),
    );
    assert.deepEqual(studioSamplingSettings(saved), { ...settings, source: 'tone' });
    assert.equal(openSamplingInStudio(exp, settings).instruments?.sampling?.source, 'tone');
  }
  for (const field of [
    { rate: 0 },
    { rate: 1e308 },
    { radius: 2.5 },
    { duration: 0 },
    { mode: 'guess' },
    { method: 'fft' },
    { source: 'signal:' },
  ]) {
    const bad = { ...defaultSamplingSettings, ...field };
    assert.throws(
      () => parseExperiment(JSON.stringify({ ...exp, instruments: { sampling: bad } })),
      /instrument/,
    );
  }
  assert.throws(
    () => openSamplingInStudio(exp, { ...defaultSamplingSettings, rate: Infinity }),
    /sampling/,
  );
});
