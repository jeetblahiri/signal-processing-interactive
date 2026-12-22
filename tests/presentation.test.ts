import test from 'node:test';
import assert from 'node:assert/strict';
import { lessons } from '../src/lib/curriculum/lessons.ts';
import {
  lessonSlides,
  presentationStep,
  presentationViews,
  stepSlide,
  stepStudio,
  studioPosition,
  type SlidePosition,
} from '../src/lib/curriculum/presentation.ts';
import { createChallenge } from '../src/lib/workspace/challenge.ts';
import { lessonWorkspace } from '../src/lib/workspace/lesson-workspaces.ts';
import { initialExperiment, toggleVisible } from '../src/lib/workspace/model.ts';
import { validateInstruments } from '../src/lib/workspace/instruments.ts';

const right = { dx: 1, dy: 0 } as const,
  left = { dx: -1, dy: 0 } as const,
  down = { dx: 0, dy: 1 } as const,
  up = { dx: 0, dy: -1 } as const;

test('arrow and presenter keys map to steps', () => {
  assert.deepEqual(presentationStep('ArrowRight'), right);
  assert.deepEqual(presentationStep('PageDown'), right);
  assert.deepEqual(presentationStep('PageUp'), left);
  assert.deepEqual(presentationStep('ArrowUp'), up);
  assert.equal(presentationStep('a'), null);
});

test('left and right select signals and stop at the ends', () => {
  const exp = initialExperiment();
  assert.deepEqual(studioPosition(exp), { label: 'Signal', index: 1, count: 2 });
  assert.equal(stepStudio(exp, left), exp);
  const second = stepStudio(exp, right);
  assert.equal(second.selected, 's2');
  assert.equal(stepStudio(second, right), second);
  assert.equal(stepStudio(toggleVisible(exp, 's2'), right).selected, 's1', 'hidden signals are skipped');
  const none = { ...exp, nodes: [], selected: null };
  assert.equal(stepStudio(none, right), none);
  assert.equal(studioPosition(none), null);
});

test('up and down walk through the views, with sampling only in continuous time', () => {
  let exp = initialExperiment();
  const seen = [];
  for (let i = 0; i < 6; i++) {
    exp = stepStudio(exp, down);
    validateInstruments(exp.instruments);
    seen.push(exp.instruments?.monitor);
  }
  assert.deepEqual(seen, ['frequency', 'chain', 'convolution', 'sampling', 'sampling', 'sampling']);
  assert.equal(stepStudio(exp, up).instruments?.monitor, 'convolution');
  assert.ok(!presentationViews(lessonWorkspace('dft')).includes('sampling'));
});

test('an open challenge never steps into a view that prints its answer', () => {
  let exp = createChallenge(initialExperiment(), { target: 's1', hidden: ['frequency'], prompt: 'f?' });
  for (let i = 0; i < 5; i++) exp = stepStudio(exp, down);
  assert.equal(exp.instruments?.monitor, 'frequency');
});

test('the chain steps through stages and convolution slides the kernel', () => {
  const chain = lessonWorkspace('transformations');
  const next = stepStudio(chain, right);
  assert.equal(studioPosition(next)!.index, studioPosition(chain)!.index + 1);
  assert.equal(next.selected, chain.selected);
  let conv = lessonWorkspace('convolution-dt');
  assert.equal(conv.instruments?.convolutionPosition, 1);
  conv = stepStudio(conv, right);
  assert.equal(conv.instruments?.convolutionPosition, 2);
  for (let i = 0; i < 60; i++) conv = stepStudio(conv, right);
  assert.equal(conv.instruments?.convolutionPosition, 16);
  assert.equal(stepStudio(conv, right), conv);
  validateInstruments(conv.instruments);
  let ct = lessonWorkspace('convolution-ct'),
    count = 0;
  for (let prev; prev !== ct; count++) [prev, ct] = [ct, stepStudio(ct, right)];
  assert.equal(count, 21);
});

test('slides cover each lesson and run through the whole course and back', () => {
  for (const l of lessons) {
    const slides = lessonSlides(l.id);
    assert.equal(slides.filter((s) => s.kind === 'experiment').length, 1);
    assert.ok(slides.length >= 8, l.id);
  }
  const total = lessons.reduce((n, l) => n + lessonSlides(l.id).length, 0);
  const walk = (at: SlidePosition, step: typeof right | typeof left) => {
    let n = 1;
    for (;;) {
      const next = stepSlide(at, step);
      if (next === at) return { at, n };
      at = next;
      n++;
    }
  };
  const forward = walk({ lesson: lessons[0].id, slide: 0 }, right);
  assert.equal(forward.n, total);
  assert.equal(forward.at.lesson, lessons.at(-1)!.id);
  assert.deepEqual(walk(forward.at, left).at, { lesson: lessons[0].id, slide: 0 });
  assert.deepEqual(stepSlide({ lesson: lessons[1].id, slide: 4 }, up), {
    lesson: lessons[0].id,
    slide: 0,
  });
  assert.throws(() => lessonSlides('nope'), /Choose a lesson/);
});
