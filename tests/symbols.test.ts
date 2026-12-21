import test from 'node:test';
import assert from 'node:assert/strict';
import {
  lessonSymbols,
  parseSymbols,
  sinusoidFeatures,
  stripSymbols,
  symbolLabels,
  symbolTags,
} from '../src/lib/curriculum/symbols.ts';
import { theory } from '../src/lib/curriculum/theory.ts';

test('tags split text into plain runs and tagged symbols with balanced brackets', () => {
  assert.deepEqual(parseSymbols('y[n] = Σₖ [[input:x[k]]] [[kernel:h[n − k]]]'), [
    { text: 'y[n] = Σₖ ' },
    { tag: 'input', text: 'x[k]' },
    { text: ' ' },
    { tag: 'kernel', text: 'h[n − k]' },
  ]);
  assert.deepEqual(parseSymbols('plain x[[n]] text'), [{ text: 'plain x[[n]] text' }]);
  assert.deepEqual(parseSymbols('[[pole:a'), [{ text: '[[pole:a' }], 'unterminated tags stay literal');
  assert.deepEqual(parseSymbols(''), []);
  assert.equal(stripSymbols('[[gain:|H(jω)|]] = |K| ∏|[[probe:jω]] − zᵢ|'), '|H(jω)| = |K| ∏|jω − zᵢ|');
  assert.deepEqual(symbolTags('[[a:x]] and [[b-c:y]]'), ['a', 'b-c']);
});

test('every tag in the course has a label and is shown by its lesson experiment', () => {
  let tagged = 0;
  for (const [lesson, t] of Object.entries(theory)) {
    const text = [
      t.bigIdea,
      ...t.concepts.map((c) => c.body),
      ...t.equations.flatMap((e) => [e.expr, e.note ?? '']),
    ].join(' ');
    for (const tag of symbolTags(text)) {
      tagged++;
      assert.ok(symbolLabels[tag], 'label for ' + tag);
      assert.ok(lessonSymbols[lesson]?.includes(tag), lesson + ' experiment shows ' + tag);
    }
    assert.ok(!stripSymbols(text).includes('[['), 'no stray tag syntax in ' + lesson);
  }
  assert.ok(tagged >= 30, 'the course tags its key symbols');
  for (const lesson of Object.keys(lessonSymbols)) assert.ok(theory[lesson], lesson + ' exists');
});

test('sinusoid features place A, T and the phase shift on x(t) = A sin(2πft + φ)', () => {
  const f = sinusoidFeatures(1.5, 2, 90)!;
  assert.equal(f.reference, -0.125, 'a +90° phase moves the rising zero crossing 1/8 s earlier');
  assert.deepEqual(f.period, [-0.125, 0.375]);
  assert.deepEqual(f.shift, [-0.125, 0]);
  assert.equal(f.peak, 1.5);
  assert.ok(Math.abs(f.rms - 1.5 / Math.SQRT2) < 1e-15);
  const x = (t: number) => 1.5 * Math.sin(2 * Math.PI * 2 * t + Math.PI / 2);
  assert.ok(Math.abs(x(f.reference)) < 1e-12 && x(f.reference + 0.01) > 0, 'rising zero crossing');
  assert.equal(sinusoidFeatures(1, 1, 270)!.reference, 0.25, '270° wraps to −90°: the shortest shift');
  assert.equal(sinusoidFeatures(1, 1, -180)!.reference, -0.5, '±180° wraps to +180°');
  assert.equal(Object.is(sinusoidFeatures(1, 1, 0)!.reference, -0), false);
  assert.equal(sinusoidFeatures(-2, 1, 0)!.peak, 2);
  assert.equal(sinusoidFeatures(1, 0, 0), null);
  assert.equal(sinusoidFeatures(NaN, 1, 0), null);
});
