import test from 'node:test';
import assert from 'node:assert/strict';
import {
  chainLessonHandoff,
  defaultChainStage,
  foundationDefaults,
  foundationExperiment,
  startStudioPractice,
  studioPracticeOutputs,
  transformationSettings,
} from '../src/lib/curriculum/foundations.ts';
import { evaluate, validateGraph } from '../src/lib/signal-engine/index.ts';
import {
  applyUnary,
  createSource,
  initialExperiment,
  selectSignal,
  updateParams,
} from '../src/lib/workspace/model.ts';
import { exportJSON, parseExperiment } from '../src/lib/workspace/persistence.ts';
import type { Experiment, SignalNode } from '../src/lib/signal-engine/types.ts';
const value = (e: Experiment, x: number, id = e.selected!) => evaluate(e.nodes, id, x);
const type = (node: SignalNode) =>
  node.expression.kind === 'source' ? node.expression.generator : node.expression.op;
const close = (v: number, reference: number) =>
  assert.ok(Math.abs(v - reference) < 1e-11, `${v} ≈ ${reference}`);

test('delay and reversal use independent graph stages in both orders and both domains', () => {
  for (const domain of ['ct', 'dt'] as const) {
    const settings = transformationSettings('order', domain);
    for (const reverseFirst of [false, true]) {
      const e = foundationExperiment('transformations', { ...settings, reverseFirst });
      validateGraph(e.nodes);
      assert.deepEqual(e.nodes.map(type), [
        domain === 'dt' ? 'sequence' : 'triangle',
        reverseFirst ? 'reverse' : 'shift',
        reverseFirst ? 'shift' : 'reverse',
      ]);
      assert.equal(defaultChainStage(e), e.nodes[1].id);
      assert.equal(e.selected, e.nodes.at(-1)!.id);
      for (const x of [-2, -1, 0, 1, 2]) {
        const expected = reverseFirst ? -x + settings.delay : -x - settings.delay;
        close(value(e, x), value(e, expected, e.nodes[0].id));
      }
    }
  }
});

test('signed CT scaling uses the changed source; DT scale preserves legal integer indexing', () => {
  const ct = foundationExperiment('transformations', {
    ...transformationSettings('scale', 'ct'),
    center: 0.75,
    scale: -1.5,
    width: 0.6,
    amplitude: 1.4,
  });
  close(value(ct, -0.5), 1.4);
  close(value(ct, 0.5), 0);
  const edited = updateParams(ct, ct.nodes[0].id, { amplitude: 0.8 });
  close(value(edited, -0.5), 0.8);
  const dt = foundationExperiment('transformations', {
    ...transformationSettings('scale', 'dt'),
    values: [0.5, 1, -0.25, 0.75, 2],
    start: -2,
    scale: -2,
  });
  assert.deepEqual(
    [-1, 0, 1].map((x) => value(dt, x)),
    [2, -0.25, 0.5],
  );
  assert.throws(
    () =>
      foundationExperiment('transformations', { ...transformationSettings('scale', 'dt'), scale: 0.5 }),
    /integers/i,
  );
});

test('gain and offset orders yield distinct offsets, including outside the source support', () => {
  for (const domain of ['ct', 'dt'] as const) {
    const settings = { ...transformationSettings('amplitude', domain), gain: -2, offset: 3 };
    const first = foundationExperiment('transformations', { ...settings, gainFirst: true });
    const second = foundationExperiment('transformations', { ...settings, gainFirst: false });
    for (const x of [0, 1, 2, 90]) {
      const source = value(first, x, first.nodes[0].id);
      close(value(first, x), -2 * source + 3);
      close(value(second, x), -2 * (source + 3));
    }
    assert.deepEqual(first.nodes.map(type).slice(1), ['gain', 'offset']);
    assert.deepEqual(second.nodes.map(type).slice(1), ['offset', 'gain']);
  }
});

test('DT rate changes preserve sparse output, order and signed sample indices', () => {
  const s = {
    ...transformationSettings('resampling', 'dt'),
    values: [1, 2, 3, 4, 5, 6, 7],
    start: -2,
    decimation: 2,
    expansion: 2,
  };
  const first = foundationExperiment('transformations', s),
    second = foundationExperiment('transformations', { ...s, decimateFirst: false });
  assert.deepEqual(first.nodes.map(type), ['sequence', 'scale', 'expand']);
  assert.deepEqual(second.nodes.map(type), ['sequence', 'expand', 'scale']);
  assert.deepEqual(
    [-2, -1, 0, 1, 2].map((x) => value(first, x)),
    [1, 0, 3, 0, 5],
  );
  assert.deepEqual(
    [-2, -1, 0, 1, 2].map((x) => value(second, x)),
    [1, 2, 3, 4, 5],
  );
  assert.throws(() => transformationSettings('resampling', 'ct'), /discrete/i);
});

test('classification graph branches from a common source, reconstructs it, and targets that final node', () => {
  for (const domain of ['ct', 'dt'] as const) {
    const e = foundationExperiment('classification', foundationDefaults('classification', domain));
    assert.deepEqual(e.nodes.map(type), ['rectangle', 'even', 'odd', 'add']);
    assert.equal(e.selected, e.nodes[3].id);
    assert.deepEqual(e.nodes[3].expression, {
      kind: 'binary',
      op: 'add',
      left: e.nodes[1].id,
      right: e.nodes[2].id,
    });
    for (const x of [-2, -1, 0, 1, 2]) close(value(e, x), value(e, x, e.nodes[0].id));
  }
});

test('Studio handoff preserves the final chain target, inspected intermediate, chosen mode, and current viewport', () => {
  const e = foundationExperiment('classification', foundationDefaults('classification', 'dt'));
  const inspected = e.nodes[2].id;
  const view = { ...e.view, xMin: -3, xMax: 6, yMin: -2, yMax: 2 };
  for (const mode of ['explore', 'predict'] as const) {
    const moved = chainLessonHandoff({ ...e, view }, inspected, mode);
    assert.equal(moved.nodes, e.nodes);
    assert.equal(moved.selected, e.nodes[3].id);
    assert.deepEqual(moved.instruments, { monitor: 'chain', chainStage: inspected, chainMode: mode });
    assert.equal(moved.view, view);
    assert.deepEqual(parseExperiment(exportJSON(moved)), moved);
    assert.equal(chainLessonHandoff(e, 'missing', mode).instruments?.chainStage, defaultChainStage(e));
  }
});

test('personal chain practice selects a derived target in the active domain and isolates the graph and viewport', () => {
  const initial = initialExperiment();
  assert.equal(startStudioPractice(initial), null);
  const first = applyUnary(initial, 'reverse', 1);
  const other = applyUnary(selectSignal(first, initial.nodes[1].id), 'gain', 2);
  const foreign = applyUnary(createSource(other, 'sequence', 'dt'), 'shift', 2);
  const original = selectSignal(foreign, first.selected!);
  const snapshot = structuredClone(original);
  assert.deepEqual(
    studioPracticeOutputs(original).map((n) => n.id),
    [first.selected, other.selected],
  );
  const practicing = startStudioPractice(original)!;
  assert.equal(practicing.selected, first.selected);
  assert.equal(practicing.instruments?.chainStage, first.selected);
  assert.equal(practicing.instruments?.chainMode, 'predict');
  assert.notEqual(practicing.nodes, original.nodes);
  assert.notEqual(practicing.view, original.view);
  practicing.view.xMin = -8;
  practicing.nodes[0].name = 'Only the practice copy';
  assert.deepEqual(original, snapshot);
  const fallback = startStudioPractice(selectSignal(original, initial.nodes[0].id))!;
  assert.equal(fallback.selected, other.selected);
  assert.equal(fallback.instruments?.chainStage, other.selected);
  const stale = chainLessonHandoff(
    { ...practicing, selected: other.selected },
    first.selected!,
    'explore',
  );
  assert.equal(stale.instruments?.chainStage, other.selected);
  assert.equal(stale.nodes.length, original.nodes.length);
  assert.deepEqual(parseExperiment(exportJSON(stale)), stale);
});
