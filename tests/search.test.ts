import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildSearchIndex,
  editDistance,
  normalize,
  prepareIndex,
  search,
} from '../src/lib/curriculum/search.ts';
import { lessons } from '../src/lib/curriculum/lessons.ts';
import { glossary } from '../src/lib/curriculum/glossary.ts';
import { examples } from '../src/lib/curriculum/studio-examples.ts';
import { generators } from '../src/lib/signal-engine/generators.ts';

const entries = buildSearchIndex();
const index = prepareIndex(entries);
const top = (q: string) => search(index, q)[0]?.entry;

test('the index covers lessons, theory, glossary, signals, examples and commands', () => {
  const count = (kind: string) => entries.filter((e) => e.kind === kind).length;
  assert.equal(count('lesson'), lessons.length);
  assert.equal(count('term'), glossary.length);
  assert.equal(count('signal'), generators.length);
  assert.equal(count('example'), examples.length);
  assert.ok(count('concept') >= 2 * lessons.length && count('equation') >= 2 * lessons.length);
  assert.equal(new Set(entries.map((e) => e.id)).size, entries.length, 'ids are unique');
  const ids = new Set(lessons.map((l) => l.id));
  for (const e of entries) {
    if (e.target.kind === 'lesson') assert.ok(ids.has(e.target.lesson), e.id);
    assert.ok(!/\[\[/.test(e.title + e.detail), 'symbol tags are stripped from ' + e.id);
    assert.ok(e.detail.length > 3 && e.action.length > 3, e.id);
  }
});

test('normalization folds case, accents, apostrophes and dashes', () => {
  assert.equal(normalize('Euler’s identity'), 'eulers identity');
  assert.equal(normalize('Time–frequency analysis'), 'time frequency analysis');
  assert.equal(normalize('  Z-Transform '), 'z transform');
  assert.equal(editDistance('spectogram', 'spectrogram'), 1);
  assert.equal(editDistance('fourier', 'laplace'), 3);
});

test('exact terms, lessons, examples and commands rank first', () => {
  assert.deepEqual([top('spectrogram')!.kind, top('spectrogram')!.title], ['term', 'Spectrogram']);
  assert.equal(top('time frequency')!.title, 'Time–frequency analysis');
  assert.equal(top('nyquist')!.title, 'Nyquist rate');
  assert.equal(top('ecg')!.title, 'ECG with powerline hum');
  assert.equal(top('glossary')!.kind, 'command');
  assert.equal(top('group delay')!.title, 'Group delay');
  assert.equal(top('eulers')!.title, 'Euler’s identity');
  assert.equal(top('quadratic chirp')!.title, 'Quadratic chirp');
  assert.deepEqual(top('ecg')!.target, { kind: 'example', example: 'ecg' });
  assert.deepEqual(top('nyquist')!.target, {
    kind: 'lesson',
    lesson: 'sampling',
    section: 'lesson-theory',
  });
});

test('misspellings, run-together words and aliases still find their entry', () => {
  assert.equal(top('spectogram')!.title, 'Spectrogram');
  assert.equal(top('ztransform')!.title, 'Z-transform');
  assert.equal(top('fourir series')!.title, 'Fourier series synthesis');
  assert.ok(
    search(index, 'gabor').some((r) => r.entry.title === 'Wave packet'),
    'signal aliases',
  );
  assert.ok(
    search(index, 'formant').some((r) => r.entry.kind === 'example'),
    'example models',
  );
  assert.ok(
    search(index, 'hann')
      .slice(0, 5)
      .some((r) => r.entry.title === 'Window function'),
  );
});

test('every query word must match, and an empty query suggests commands and real-world models', () => {
  assert.deepEqual(search(index, 'zzzz qqqq'), []);
  assert.deepEqual(search(index, 'spectrogram zzzz'), []);
  const defaults = search(index, '   ');
  assert.equal(defaults.filter((r) => r.entry.kind === 'command').length, 9);
  assert.equal(defaults.filter((r) => r.entry.kind === 'example').length, 5);
  assert.ok(search(index, 'window', 5).length <= 5);
});
