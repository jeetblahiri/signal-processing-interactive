import test from 'node:test';
import assert from 'node:assert/strict';
import { traceSignal } from '../src/lib/signal-engine/trace.ts';
import {
  applyBinary,
  applyUnary,
  createSource,
  initialExperiment,
  selectSignal,
  updateParams,
} from '../src/lib/workspace/model.ts';
import { compile } from '../src/lib/signal-engine/graph.ts';
import type { Experiment } from '../src/lib/signal-engine/types.ts';
const empty = (): Experiment => ({ ...initialExperiment(), nodes: [], selected: null });
const inspect = (e: Experiment, x: number) => traceSignal(e.nodes, e.selected!, x);
const close = (a: number, b: number, tol = 1e-10) =>
  assert.ok(Math.abs(a - b) <= tol, a + ' differs from ' + b);
test('Nested shift, negative time scaling, reversal and composition retain each effective input coordinate', () => {
  let e = createSource(empty(), 'ramp', 'ct');
  const source = e.selected!;
  e = applyUnary(e, 'shift', 0.75);
  const shifted = e.selected!;
  e = applyUnary(e, 'scale', -2);
  const scaled = e.selected!;
  e = applyUnary(e, 'reverse', 1);
  e = applyBinary(e, 'multiply', source);
  const t = inspect(e, 1.25);
  close(t.value, compile(e.nodes, e.selected!)(1.25));
  assert.deepEqual(
    t.steps.find((s) => s.id === scaled)!.reads.map((r) => r.coordinate),
    [2.5],
  );
  assert.deepEqual(
    t.steps.find((s) => s.id === shifted)!.reads.map((r) => r.coordinate),
    [1.75],
  );
  assert.equal(t.steps.find((s) => s.id === source && s.coordinate === 1.75)!.value, 1.75);
  assert.equal(t.steps[0].reads.length, 2);
});
test('Parity, centered derivative and difference record actual evaluations and gate inserted zeros', () => {
  const sine = createSource(empty(), 'sine', 'ct');
  for (const op of ['even', 'odd'] as const) {
    const t = inspect(applyUnary(sine, op, 1), 0.25);
    assert.deepEqual(
      t.steps[0].reads.map((r) => r.coordinate),
      [0.25, -0.25],
    );
  }
  const d = inspect(applyUnary(sine, 'derivative', 0.01), 0);
  assert.deepEqual(
    d.steps[0].reads.map((r) => r.coordinate),
    [0.01, -0.01],
  );
  const seq = createSource(empty(), 'sequence', 'dt'),
    diff = inspect(applyUnary(seq, 'difference', 1), 1);
  assert.deepEqual(
    diff.steps[0].reads.map((r) => r.coordinate),
    [1, 0],
  );
  const expand = applyUnary(seq, 'expand', 3),
    insert = inspect(expand, 2);
  assert.equal(insert.value, 0);
  assert.equal(insert.steps.length, 1);
  assert.equal(insert.steps[0].reads.length, 0);
  assert.equal(inspect(expand, -3).steps[0].reads[0].coordinate, -1);
  const gain0 = inspect(applyUnary(sine, 'gain', 0), 0);
  assert.equal(gain0.steps[0].reads.length, 0);
});
test('Anchored integrals and sums show signed partial-cell or integer sample weights that yield the stored result', () => {
  let ct = createSource(empty(), 'constant', 'ct');
  ct = updateParams(ct, ct.selected!, { amplitude: 2.5 });
  ct = applyUnary(ct, 'integral', 0.25, { window: { min: -1, max: 1, cells: 4 } });
  for (const x of [-2, -0.7, 0.25, 0.35, 1, 2]) {
    const t = inspect(ct, x),
      table = t.steps[0].table!;
    assert.equal(table.examples.length, table.count);
    close(
      table.examples.reduce((sum, r) => sum + r.contribution, 0),
      t.value,
    );
  }
  const t = inspect(ct, -0.1);
  assert.deepEqual(
    t.steps[0].table!.examples.map((term) => term.reads[0].coordinate),
    [-0.25, 0.25],
  );
  let dt = createSource(empty(), 'sequence', 'dt');
  dt = applyUnary(dt, 'accumulate', 1, { window: { min: -2, max: 2, cells: 5 } });
  const reverse = inspect(dt, -2),
    a = reverse.steps[0].table!;
  assert.deepEqual(
    a.examples.map((t) => t.factor),
    [-1, -1],
  );
  close(
    a.examples.reduce((s, t) => s + t.contribution, 0),
    reverse.value,
  );
});
test('CT box-overlap and DT pair contributions use the true convolution indices and zeros outside support', () => {
  for (const domain of ['ct', 'dt'] as const) {
    const e = createSource(empty(), 'constant', domain),
      lo = domain === 'ct' ? -1 : -2,
      hi = 1,
      cells = domain === 'ct' ? 3 : 4;
    const c = applyBinary(e, 'convolve', e.selected!, { min: lo, max: hi, cells });
    for (const x of domain === 'ct'
      ? [-3, -2, -1.3, -0.4, 0, 0.32, 1, 2, 3]
      : [-5, -4, -3, -2, -1, 0, 1, 2, 3]) {
      const t = inspect(c, x),
        table = t.steps[0].table!;
      assert.equal(table.examples.length, table.count);
      close(
        table.examples.reduce((sum, r) => sum + r.contribution, 0),
        t.value,
      );
      if (domain === 'dt')
        for (const term of table.examples)
          assert.equal(term.reads[0].coordinate + term.reads[1].coordinate, x);
    }
  }
});
test('Inspection cost and displayed table size are bounded, duplicate reads remain meaningful and cycles fail validation', () => {
  let e = createSource(empty(), 'constant', 'ct');
  const source = e.selected!;
  for (let i = 0; i < 30; i++) e = applyUnary(e, 'offset', 1);
  assert.equal(inspect(e, 0).truncated, true);
  e = selectSignal(e, source);
  e = applyBinary(e, 'add', source);
  const duplicate = inspect(e, 1);
  assert.equal(duplicate.steps.length, 2);
  assert.equal(duplicate.steps[0].reads.length, 2);
  e = applyBinary(e, 'convolve', source, { min: -1, max: 1, cells: 512 });
  const long = inspect(e, 0).steps[0].table!;
  assert.equal(long.count, 512);
  assert.equal(long.examples.length, 6);
  assert.throws(() => inspect(e, 1e13), /coordinate/);
  const bad = {
    ...e,
    nodes: e.nodes.map((n) =>
      n.id === source
        ? {
            ...n,
            expression: { kind: 'unary' as const, op: 'reverse' as const, value: 1, input: source },
          }
        : n,
    ),
  };
  assert.throws(() => inspect(bad, 0), /cycle/);
  assert.throws(() => inspect(createSource(empty(), 'sequence', 'dt'), 0.5), /integer/);
});
