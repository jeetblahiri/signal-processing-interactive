import test from 'node:test';
import assert from 'node:assert/strict';
import { ctft, dtft } from '../src/lib/transforms/spectral.ts';
import {
  fourierProblem,
  gradeFourier,
  newPracticeRun,
  nextFourier,
  practiceLessons,
  practiceNumber,
  readPracticeRun,
  submitFourier,
} from '../src/lib/curriculum/fourier-practice.ts';

const close = (a: number, b: number, tol = 1e-8) => assert.ok(Math.abs(a - b) < tol, `${a} vs ${b}`);

test('Fourier practice gives inspectable records and solutions for every topic and parameter cycle', () => {
  for (const lesson of practiceLessons) {
    const first = [];
    for (let i = 0; i < 24; i++) {
      const p = fourierProblem(lesson, i);
      assert.ok(
        p.input.series.every((s) => s.points.every((q) => Number.isFinite(q.x) && Number.isFinite(q.y))),
      );
      assert.ok(
        p.result.series.every((s) =>
          s.points.every((q) => Number.isFinite(q.x) && Number.isFinite(q.y)),
        ),
      );
      assert.equal(gradeFourier(p, String(p.answer)).kind, 'correct');
      assert.equal(gradeFourier(p, '').kind, 'invalid');
      if (i < 3) first.push(p.topic);
    }
    assert.equal(new Set(first).size, 3);
    const cycle = lesson === 'dft' ? 4 : 3;
    assert.notEqual(fourierProblem(lesson, cycle).given, fourierProblem(lesson, 0).given);
  }
});

test('series frequency, two-sided magnitude and signed mean agree with independently known lines', () => {
  const f = fourierProblem('series', 0);
  assert.equal(f.answer, 6);
  const plus = f.result.series[0].points.find((p) => p.x === 6)!;
  const minus = f.result.series[0].points.find((p) => p.x === -6)!;
  close(plus.y, 1);
  close(minus.y, 1);
  close(fourierProblem('series', 1).answer, plus.y);
  const dc = fourierProblem('series', 5);
  assert.equal(dc.answer, -1);
  close(dc.result.series[0].points.find((p) => p.x === 0)!.y, -1);
});

test('CTFT problems use signed area, reciprocal-width nulls in Hz and signed delay phase', () => {
  const dc = fourierProblem('ctft', 0);
  assert.equal(dc.answer, -1);
  close(dc.result.series[0].points.find((p) => p.x === 0)!.y, dc.answer);
  const zero = fourierProblem('ctft', 1);
  assert.equal(zero.answer, 2);
  close(zero.result.series[0].points.find((p) => p.x === 2)!.y, 0);
  const phase = fourierProblem('ctft', 2);
  assert.equal(phase.answer, -90);
  assert.equal(fourierProblem('ctft', 5).answer, 90);
  const shifted = phase.result.series[1].points;
  close((shifted.at(-1)!.y - shifted[0].y) / (shifted.at(-1)!.x - shifted[0].x), -90);
});

test('finite DTFT practice accounts for negative sample origins and Nyquist signs', () => {
  for (let i = 0; i < 18; i++) {
    const p = fourierProblem('dtft', i);
    const samples = p.input.series[0].points;
    if (i % 3 === 0)
      close(
        samples.reduce((sum, q) => sum + q.y, 0),
        p.answer,
      );
    if (i % 3 === 1)
      close(
        samples.reduce((sum, q) => sum + (-1) ** q.x * q.y, 0),
        p.answer,
      );
    if (i % 3 === 2) {
      const lag = samples.at(-1)!.x - samples[0].x;
      close(p.answer, 1 / lag);
      close(1 + Math.cos(Math.PI * p.answer * lag), 0);
    }
  }
});

test('DFT practice distinguishes padding, bin indices and leakage from increasing record length', () => {
  assert.equal(fourierProblem('dft', 0).answer, 3);
  const padded = fourierProblem('dft', 1);
  assert.equal(padded.answer, 1);
  assert.equal(padded.input.series[0].points.length, 16);
  const [original, dense] = padded.result.series.map((s) => s.points);
  dense
    .filter((_, i) => i % 2 === 0)
    .forEach((p, i) => {
      close(p.x, original[i].x);
      close(p.y, original[i].y);
    });
  assert.equal(fourierProblem('dft', 2).answer, 13);
  for (const index of [3, 7]) {
    const p = fourierProblem('dft', index),
      aligned = 1 - p.answer;
    assert.equal(p.result.series[aligned].points.filter((q) => q.y > 1e-8).length, 2);
    assert.ok(p.result.series[p.answer].points.filter((q) => q.y > 1e-8).length > 2);
  }
});

test('practice grading accepts signed scientific and fractional input and gives common-error feedback', () => {
  assert.equal(practiceNumber('−3/ 8'), -0.375);
  assert.equal(practiceNumber('  2E-3 '), 0.002);
  for (const invalid of [
    '',
    'abc',
    '1//2',
    '1/0',
    'Infinity',
    'NaN',
    '1e999',
    '0x10',
    '4 Hz',
    '3.4pi',
  ]) {
    assert.equal(practiceNumber(invalid), undefined);
  }
  const tap = fourierProblem('dtft', 5);
  assert.equal(gradeFourier(tap, '1/3').kind, 'correct');
  assert.equal(gradeFourier(tap, '.333').kind, 'correct');
  assert.equal(gradeFourier(tap, '.35').kind, 'wrong');
  assert.match(gradeFourier(fourierProblem('ctft', 2), '90').message, /sign/);
  assert.equal(gradeFourier(fourierProblem('dft', 0), '3.001').kind, 'invalid');
  assert.equal(gradeFourier(fourierProblem('dft', 3), '7').kind, 'invalid');
});

test('first-try progress ignores invalid syntax, and counts each completed problem once', () => {
  const run = newPracticeRun();
  const correct = gradeFourier(fourierProblem('series', 0), '6');
  const wrong = gradeFourier(fourierProblem('series', 0), '8');
  assert.deepEqual(submitFourier(run, { kind: 'invalid', message: 'Enter a number.' }), run);
  const solved = submitFourier(run, correct);
  assert.equal(solved.independent, 1);
  assert.equal(submitFourier(solved, correct), solved);
  const next = nextFourier(solved);
  assert.equal(next.independent, 1);
  assert.equal(next.index, 1);
  assert.equal(nextFourier(next), next);
  for (const assisted of [{ ...run, hint: true }, submitFourier(run, wrong)]) {
    const answer = submitFourier(assisted, correct);
    assert.equal(answer.independent, 0);
    assert.equal(answer.status, 'solved');
  }
  assert.equal(nextFourier({ ...run, status: 'revealed' }).independent, 0);
});

test('session restore retains checked, hinted and active exercises and tolerates broken storage', () => {
  for (const status of ['open', 'solved', 'revealed'] as const) {
    const s = {
      ...newPracticeRun(),
      index: 2,
      status,
      guess: '−3/4',
      attempts: 2,
      hint: true,
      independent: 1,
    };
    assert.deepEqual(readPracticeRun(JSON.stringify(s)), s);
  }
  for (const s of [null, '', '{', 'null', '[]', JSON.stringify({ ...newPracticeRun(), independent: 2 })])
    assert.deepEqual(readPracticeRun(s), newPracticeRun());
});

test('parameterized CTFT answers match an independent quadrature of the displayed pulse across all widths, heights and delays', () => {
  for (let variant = 0; variant < 60; variant++) {
    for (let mode = 0; mode < 3; mode++) {
      const p = fourierProblem('ctft', 3 * variant + mode);
      const given = p.input.series.at(-1)!.points;
      const { x: a, y: height } = given[2],
        b = given[3].x,
        width = b - a;
      const probe = mode === 0 ? 0 : mode === 1 ? p.answer : 1 / (2 * width);
      const [measured] = ctft(() => height, a, b, [2 * Math.PI * probe], 512);
      if (mode === 0) {
        close(p.answer, measured.re);
        close(measured.im, 0);
      }
      if (mode === 1) {
        close(Math.hypot(measured.re, measured.im), 0);
        close(probe * width, 1);
      }
      if (mode === 2) {
        assert.ok(Math.abs(p.answer) < 180);
        close(p.answer, (Math.atan2(measured.im, measured.re) * 180) / Math.PI);
        const mark = p.result.series.at(-1)!.points[0];
        close(mark.x, probe);
        close(mark.y, p.answer);
        assert.match(gradeFourier(p, String(p.answer + 360)).message, /full revolution/);
      }
    }
  }
});

test('the Nyquist exercises distinguish alternating signs from DC and grade a zero answer with the displayed absolute tolerance', () => {
  for (let variant = 0; variant < 4; variant++) {
    const p = fourierProblem('dtft', 3 * variant + 1);
    const vals = p.input.series[0].points;
    assert.notEqual(
      p.answer,
      vals.reduce((sum, q) => sum + q.y, 0),
    );
    const [z] = dtft(
      vals.map((q) => q.y),
      vals[0].x,
      [Math.PI],
    );
    close(z.re, p.answer);
    close(z.im, 0);
  }
  const zero = fourierProblem('dtft', 4);
  assert.equal(zero.answer, 0);
  assert.equal(gradeFourier(zero, '−1e-7').kind, 'correct');
  assert.equal(gradeFourier(zero, '0.001').kind, 'wrong');
  const coeff = fourierProblem('series', 1);
  assert.equal(gradeFourier(coeff, '0.995').kind, 'correct');
});
