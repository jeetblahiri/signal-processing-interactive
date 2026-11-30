import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  applyUnary,
  createSource,
  initialExperiment,
  removeSignal,
  selectSignal,
  setDomain,
} from '../src/lib/workspace/model.ts';
import {
  configureConvolution,
  convolutionPosition,
  currentConvolution,
  showConvolution,
} from '../src/lib/workspace/convolution.ts';
import { exportJSON, parseExperiment } from '../src/lib/workspace/persistence.ts';
import { evaluate } from '../src/lib/signal-engine/graph.ts';

test('a convolution stays inspectable while editing a source and round-trips as an ordinary graph node', () => {
  const exp = initialExperiment(),
    w = { min: -1, max: 1, cells: 32 };
  const first = configureConvolution(exp, 's1', 's2', w);
  const second = configureConvolution(first, 's2', 's2', w);
  const chosen = showConvolution(second, currentConvolution(first)!, 0.25);
  const editing = selectSignal(chosen, 's1');
  assert.equal(currentConvolution(editing)!.id, first.selected);
  assert.equal(currentConvolution(selectSignal(chosen, second.selected!))!.id, second.selected);
  assert.deepEqual(parseExperiment(exportJSON(editing)), editing);
  assert.equal(editing.instruments?.convolutionPosition, 0.25);
  assert.equal(setDomain(editing, 'dt').instruments?.convolutionPosition, undefined);
  assert.deepEqual(parseExperiment(exportJSON(exp)), exp);
  assert.equal(removeSignal(editing, first.selected!).instruments?.convolutionTarget, undefined);
});

test('changing convolution operands updates downstream expressions in place, checks graph order, and clamps the cursor', () => {
  const exp = initialExperiment(),
    w = { min: -1, max: 1, cells: 64 };
  const graph = configureConvolution(exp, 's1', 's1', w);
  const output = graph.selected!;
  const downstream = applyUnary(graph, 'gain', 3);
  const before = evaluate(downstream.nodes, downstream.selected!, 0);
  const edited = configureConvolution(downstream, 's2', 's2', w, output);
  assert.equal(edited.nodes.length, downstream.nodes.length);
  assert.equal(edited.selected, output);
  assert.notEqual(evaluate(edited.nodes, downstream.selected!, 0), before);
  assert.throws(
    () => configureConvolution(downstream, 's1', downstream.selected!, w, output),
    /precede/,
  );
  assert.throws(() => configureConvolution(downstream, 's1', 's1', { ...w, cells: 513 }, output));
  assert.equal(convolutionPosition(w, 'ct', -3), -2);
  assert.equal(convolutionPosition({ min: 2, max: 2, cells: 1 }, 'dt', 1.5), 4);
});

test('a valid discrete table can include one sample and rejects fractional record coordinates', () => {
  const exp = createSource(initialExperiment(), 'sequence', 'dt'),
    id = exp.selected!;
  const next = configureConvolution(exp, id, id, { min: -3, max: -3, cells: 1 });
  assert.equal(next.instruments?.convolutionPosition, -6);
  assert.throws(() => configureConvolution(exp, id, id, { min: 0.5, max: 1.5, cells: 2 }));
  for (const instruments of [
    { convolutionPosition: 2e12 + 1 },
    { convolutionMode: 'quiz' },
    { convolutionTarget: [] },
  ]) {
    assert.throws(() => parseExperiment(JSON.stringify({ ...next, instruments })), /instrument/);
  }
});
