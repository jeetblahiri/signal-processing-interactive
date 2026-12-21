import test from 'node:test';
import assert from 'node:assert/strict';
import { lessons, validateCurriculum } from '../src/lib/curriculum/lessons.ts';
import { foundationDefaults, foundationExperiment, phasor } from '../src/lib/curriculum/foundations.ts';
import { readProgress, writeProgress, emptyRecord } from '../src/lib/curriculum/progress.ts';
import { evaluate, validateGraph } from '../src/lib/signal-engine/index.ts';
import { parseExperiment, exportJSON } from '../src/lib/workspace/index.ts';
test('each lesson depends on earlier lessons, includes a challenge and has a valid answer', () => {
  validateCurriculum();
  assert.equal(lessons.length, 20);
  for (const l of lessons) {
    assert.ok(l.example.length > 25);
    assert.ok(l.challenge.length > 20);
    assert.equal(new Set(l.options).size, 3);
  }
});
test('foundations open as genuine reproducible Studio graphs', () => {
  for (const id of ['fundamentals', 'representations', 'complex', 'transformations', 'classification']) {
    const e = foundationExperiment(id, foundationDefaults(id));
    validateGraph(e.nodes);
    assert.deepEqual(parseExperiment(exportJSON(e)), e);
  }
});
test('order of time operations moves the pulse center in opposite directions', () => {
  const settings = foundationDefaults('transformations'),
    first = foundationExperiment('transformations', settings),
    second = foundationExperiment('transformations', { ...settings, reverseFirst: true });
  assert.equal(evaluate(first.nodes, first.selected!, -0.5), 1);
  assert.equal(evaluate(second.nodes, second.selected!, 0.5), 1);
});
test('complex projection and decomposition reuse the real graph evaluators', () => {
  const c = foundationExperiment('complex', foundationDefaults('complex'));
  const { tip } = phasor(c, 0.25);
  assert.equal(tip.x, 0);
  assert.equal(tip.y, 1);
  const e = foundationExperiment('classification', foundationDefaults('classification'));
  for (const t of [-1, -0.2, 0, 0.35, 1])
    assert.equal(evaluate(e.nodes, e.nodes[0].id, t), evaluate(e.nodes, e.nodes[3].id, t));
});
test('progress round trip and orphaned or inconsistent records', () => {
  let data = '';
  const storage = {
    getItem: () => data,
    setItem: (_k: string, v: string) => {
      data = v;
    },
  };
  const saved = {
    active: 'ctft',
    records: {
      fundamentals: { ...emptyRecord, explored: true, correct: true, completed: true, attempts: 2 },
    },
  };
  writeProgress(saved, storage);
  assert.deepEqual(readProgress(storage), saved);
  data =
    '{"active":"missing","records":{"ctft":{"explored":false,"correct":false,"completed":true,"attempts":0}}}';
  assert.equal(readProgress(storage).records.ctft.completed, false);
  assert.equal(readProgress(storage).active, 'fundamentals');
});
