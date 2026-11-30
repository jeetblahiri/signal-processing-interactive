import test from 'node:test';
import assert from 'node:assert/strict';
import { chainChoices } from '../src/lib/signal-engine/chain-choices.ts';
import { compile } from '../src/lib/signal-engine/graph.ts';
import { foundationExperiment, foundationDefaults } from '../src/lib/curriculum/foundations.ts';
import {
  applyUnary,
  applyBinary,
  createSource,
  initialExperiment,
  removeSignal,
  selectSignal,
  setDomain,
  updateParams,
} from '../src/lib/workspace/model.ts';
import { parseExperiment, exportJSON } from '../src/lib/workspace/persistence.ts';
import type { Experiment } from '../src/lib/signal-engine/types.ts';

test('visual predictions share coordinates, have different observable amplitudes and contain the engine result exactly once', () => {
  const exp = foundationExperiment('transformations', foundationDefaults('transformations'));
  for (const node of exp.nodes.slice(1)) {
    const choices = chainChoices(exp.nodes, node.id, exp.view);
    assert.ok(choices.length >= 2 && choices.length <= 3);
    assert.equal(choices.filter((c) => c.correct).length, 1);
    assert.equal(new Set(choices.map((c) => c.description)).size, choices.length);
    const answer = choices.find((c) => c.correct)!;
    const fn = compile(exp.nodes, node.id);
    assert.ok(answer.points.every((p) => fn(p.x) === p.y));
    for (const card of choices) {
      assert.deepEqual(
        card.points.map((p) => p.x),
        answer.points.map((p) => p.x),
      );
      assert.deepEqual(
        card,
        chainChoices(exp.nodes, node.id, exp.view).find((c) => c.id === card.id),
      );
      if (!card.correct)
        assert.ok(card.points.some((p, i) => Math.abs(p.y - answer.points[i].y) > 0.02));
    }
  }
});
test('shape checks retain subtraction order, integer zero insertion and sparse DT support', () => {
  let seq = createSource(initialExperiment(), 'sequence', 'dt');
  seq = updateParams(seq, seq.selected!, { start: -2, values: [1, 0, -3, 2] });
  const expanded = applyUnary(seq, 'expand', 2);
  const difference = applyBinary(expanded, 'subtract', seq.selected!);
  for (const exp of [expanded, difference]) {
    const choices = chainChoices(exp.nodes, exp.selected!, exp.view);
    const right = choices.find((c) => c.correct)!;
    assert.ok(choices.length >= 2);
    const fn = compile(exp.nodes, exp.selected!);
    assert.ok(right.points.every((p) => Number.isSafeInteger(p.x) && p.y === fn(p.x)));
  }
  const sparse = { ...expanded.view, xMin: 0, xMax: 4000 };
  assert.deepEqual(chainChoices(expanded.nodes, expanded.selected!, sparse), []);
});
test('identical, nonfinite and oversampled alternatives fall back to numerical inspection', () => {
  const base = initialExperiment();
  const zero = updateParams(base, base.selected!, { amplitude: 0 });
  const delay = applyUnary(zero, 'shift', 0.5);
  assert.deepEqual(chainChoices(delay.nodes, delay.selected!, delay.view), []);
  const rapid = updateParams(base, base.selected!, { frequency: 4096 });
  const gain = applyUnary(rapid, 'gain', 2);
  assert.deepEqual(chainChoices(gain.nodes, gain.selected!, gain.view), []);
  assert.deepEqual(chainChoices(base.nodes, base.selected!, base.view), []);
  const exponential = createSource(base, 'exponential', 'ct');
  const intense = updateParams(exponential, exponential.selected!, { rate: 1000 });
  const ends = applyUnary(intense, 'gain', 3);
  assert.deepEqual(chainChoices(ends.nodes, ends.selected!, { ...base.view, xMin: 1, xMax: 3 }), []);
});
test('chain navigation round trips; appending, selecting and removing nodes keep the stage with its output', () => {
  const old = initialExperiment();
  assert.deepEqual(parseExperiment(exportJSON(old)), old);
  const start: Experiment = {
    ...old,
    instruments: { monitor: 'chain', chainMode: 'predict', chainStage: old.selected! },
  };
  const gain = applyUnary(start, 'gain', -2);
  assert.equal(gain.instruments?.chainStage, gain.selected);
  const atInput = { ...gain, instruments: { ...gain.instruments, chainStage: old.selected! } };
  const restored = parseExperiment(exportJSON(atInput));
  assert.deepEqual(restored, atInput);
  for (const next of [
    selectSignal(atInput, old.nodes[1].id),
    setDomain(atInput, 'dt'),
    removeSignal(atInput, gain.selected!),
  ]) {
    assert.equal(next.instruments?.chainStage, undefined);
    assert.deepEqual(parseExperiment(exportJSON(next)), next);
  }
  for (const invalid of [{ chainStage: {} }, { chainStage: ' ' }, { chainMode: 'unknown' }]) {
    assert.throws(() =>
      parseExperiment(JSON.stringify({ ...old, instruments: { monitor: 'chain', ...invalid } })),
    );
  }
});
