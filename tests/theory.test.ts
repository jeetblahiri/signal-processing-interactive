import test from 'node:test';
import assert from 'node:assert/strict';
import { lessons } from '../src/lib/curriculum/lessons.ts';
import { theory, validateTheory } from '../src/lib/curriculum/theory.ts';
import { monitorTheory } from '../src/lib/curriculum/theory-links.ts';
import { glossary, searchGlossary, validateGlossary } from '../src/lib/curriculum/glossary.ts';

test('every lesson has a complete concept primer, guided steps and well-formed questions', () => {
  validateTheory();
  assert.equal(Object.keys(theory).length, lessons.length);
  for (const lesson of lessons) {
    const t = theory[lesson.id];
    assert.ok(t.minutes >= 5 && t.minutes <= 20, lesson.id + ' has a plausible duration');
    assert.ok(t.bigIdea.length > 120, lesson.id + ' explains the intuition');
    assert.equal(t.deeper.length, 2, lesson.id + ' offers two follow-up questions');
    for (const q of t.deeper) assert.ok(q.explain[q.correct].startsWith('Correct.'));
  }
});

test('a wrong knowledge-check answer receives a hint that does not repeat the rationale', () => {
  for (const lesson of lessons) {
    const hints = theory[lesson.id].checkHints;
    hints.forEach((hint, i) => {
      if (i === lesson.correct) return;
      assert.notEqual(hint, lesson.rationale, lesson.id);
      assert.ok(!hint.includes(lesson.options[lesson.correct] + '.'), lesson.id + ' hint gives away the answer');
    });
  }
});

test('glossary entries link to real lessons and search matches terms and definitions', () => {
  validateGlossary();
  assert.ok(glossary.length >= 40);
  assert.equal(new Set(glossary.map((g) => g.term)).size, glossary.length);
  assert.ok(searchGlossary('alias').some((g) => g.term === 'Aliasing'));
  assert.ok(searchGlossary('staircase').some((g) => g.term === 'Zero-order hold'));
  assert.equal(searchGlossary('').length, glossary.length);
  assert.equal(searchGlossary('no such concept').length, 0);
});

test('Studio monitors link to the lesson that explains them', () => {
  assert.equal(monitorTheory('time', 'none', 'ct').lesson, 'fundamentals');
  assert.equal(monitorTheory('time', 'none', 'dt').lesson, 'representations');
  assert.equal(monitorTheory('time', 'measure', 'ct').lesson, 'classification');
  assert.equal(monitorTheory('time', 'trace', 'dt').lesson, 'systems');
  assert.equal(monitorTheory('frequency', 'none', 'ct').lesson, 'dft');
  assert.equal(monitorTheory('frequency', 'spectrum', 'dt').lesson, 'dft');
  assert.equal(monitorTheory('frequency', 'spectrogram', 'ct').lesson, 'stft');
  assert.equal(monitorTheory('chain', 'none', 'dt').lesson, 'transformations');
  assert.equal(monitorTheory('convolution', 'none', 'ct').lesson, 'convolution-ct');
  assert.equal(monitorTheory('convolution', 'none', 'dt').lesson, 'convolution-dt');
  assert.equal(monitorTheory('sampling', 'none', 'ct').lesson, 'sampling');
  const ids = new Set(lessons.map((l) => l.id));
  for (const m of ['time', 'frequency', 'chain', 'convolution', 'sampling'])
    for (const d of ['ct', 'dt'] as const) assert.ok(ids.has(monitorTheory(m, 'none', d).lesson));
});
