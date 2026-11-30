import assert from 'node:assert/strict';
import test from 'node:test';
import {
  convolutionHandoff,
  convolutionLessonPosition,
  ctConvolutionLesson,
  dtConvolutionLesson,
  workedConvolution,
} from '../src/lib/curriculum/convolution-lab.ts';
import { compile } from '../src/lib/signal-engine/graph.ts';
import { discreteConvolution, presetLabels, signalInput } from '../src/lib/systems/lti.ts';
import { currentConvolution } from '../src/lib/workspace/convolution.ts';
import { applyUnary, initialExperiment } from '../src/lib/workspace/model.ts';
import { exportJSON, parseExperiment } from '../src/lib/workspace/persistence.ts';

const close = (actual: number, expected: number) =>
  assert.ok(Math.abs(actual - expected) <= 1e-10, `${actual} differs from ${expected}`);
test('each signed worked convolution has live graph operands, an in-support prediction and a restorable Studio target', () => {
  for (const [domain, position, result] of [
    ['ct', 0.5, 0.25],
    ['dt', 0, 1.5],
  ] as const) {
    const exp = workedConvolution(domain),
      target = currentConvolution(exp)!;
    assert.equal(exp.selected, target.id);
    assert.equal(exp.instruments?.monitor, 'convolution');
    assert.equal(exp.instruments?.convolutionMode, 'predict');
    assert.equal(exp.instruments?.convolutionPosition, position);
    assert.equal(exp.instruments?.convolutionTarget, target.id);
    close(compile(exp.nodes, target.id)(position), result);
    assert.deepEqual(parseExperiment(exportJSON(exp)), exp);
  }
});

test('all established CT input presets retain their previous pointwise definitions, including impulse width, pulse boundaries and triangle peak', () => {
  const w = { min: -4, max: 4, cells: 240 };
  for (const key of Object.keys(presetLabels)) {
    const exp = ctConvolutionLesson([], key, 'bipolar', w),
      target = currentConvolution(exp)!;
    const actual = compile(exp.nodes, target.expression.left),
      reference = signalInput([], 'ct', key);
    for (const t of [-1000, -2, -1, -0.5, -0.05, -0.04, 0, 0.04, 0.05, 0.1, 0.25, 0.5, 0.75, 1, 2, 10])
      close(actual(t), reference(t));
    assert.deepEqual(target.expression.window, w);
  }
});

test('derived CT Studio operands retain their native graph and shared references regardless of operand order', () => {
  const current = applyUnary(initialExperiment(), 'shift', 0.25),
    id = current.selected!;
  const exp = ctConvolutionLesson(current.nodes, 'signal:' + id, 'signal:' + id, {
    min: -1,
    max: 2,
    cells: 60,
  });
  const target = currentConvolution(exp)!;
  assert.equal(target.expression.left, id);
  assert.equal(target.expression.right, id);
  assert.equal(exp.nodes.filter((n) => n.id === id).length, 1);
  assert.equal(exp.nodes.filter((n) => n.expression.kind === 'unary').length, 1);
  const fromStudio = compile(current.nodes, id),
    inLesson = compile(exp.nodes, id);
  for (const q of [-1, 0.25, 0.5, 1.5]) close(fromStudio(q), inLesson(q));
  const handoff = convolutionHandoff(exp, 0.375, 'explore', 'flipped');
  assert.equal(handoff.instruments?.convolutionPosition, 0.375);
  assert.equal(handoff.instruments?.convolutionMode, 'explore');
  assert.equal(handoff.instruments?.convolutionOrientation, 'flipped');
  assert.equal(convolutionLessonPosition(exp, -100), -2);
  assert.equal(convolutionLessonPosition(exp, 100), 4);
  assert.deepEqual(parseExperiment(exportJSON(handoff)), handoff);
});

test('DT lesson graph uses independent record origins, exact finite sums and integer handoff coordinates', () => {
  const a = { start: 2, values: [1.5, -2, 0.5] },
    b = { start: -3, values: [0.5, -0.25] },
    exp = dtConvolutionLesson(a, b),
    target = currentConvolution(exp)!;
  assert.deepEqual(target.expression.window, { min: -3, max: 4, cells: 8 });
  const ref = discreteConvolution(a, b),
    actual = compile(exp.nodes, target.id);
  ref.values.forEach((v, i) => close(actual(ref.start + i), v));
  assert.equal(actual(-6), 0);
  assert.equal(actual(8), 0);
  const moved = convolutionHandoff(exp, 1.75, 'explore');
  assert.equal(moved.instruments?.convolutionPosition, 2);
  assert.deepEqual(parseExperiment(exportJSON(moved)), moved);
});
