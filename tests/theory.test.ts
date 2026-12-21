import test from 'node:test';
import assert from 'node:assert/strict';
import { lessons } from '../src/lib/curriculum/lessons.ts';
import { theory, validateTheory, studioTheoryLesson } from '../src/lib/curriculum/theory.ts';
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
  assert.equal(studioTheoryLesson('time', 'none', 'ct'), 'fundamentals');
  assert.equal(studioTheoryLesson('time', 'none', 'dt'), 'representations');
  assert.equal(studioTheoryLesson('time', 'measure', 'ct'), 'classification');
  assert.equal(studioTheoryLesson('time', 'trace', 'dt'), 'systems');
  assert.equal(studioTheoryLesson('frequency', 'none', 'ct'), 'dft');
  assert.equal(studioTheoryLesson('frequency', 'spectrum', 'dt'), 'dft');
  assert.equal(studioTheoryLesson('frequency', 'spectrogram', 'ct'), 'stft');
  assert.equal(studioTheoryLesson('chain', 'none', 'dt'), 'transformations');
  assert.equal(studioTheoryLesson('convolution', 'none', 'ct'), 'convolution-ct');
  assert.equal(studioTheoryLesson('convolution', 'none', 'dt'), 'convolution-dt');
  assert.equal(studioTheoryLesson('sampling', 'none', 'ct'), 'sampling');
  const ids = new Set(lessons.map((l) => l.id));
  for (const m of ['time', 'frequency', 'chain', 'convolution', 'sampling'])
    for (const d of ['ct', 'dt'] as const) assert.ok(ids.has(studioTheoryLesson(m, 'none', d)));
});
