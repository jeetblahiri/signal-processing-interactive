import test from 'node:test';
import assert from 'node:assert/strict';
import {
  chainProbe,
  chainProbeAt,
  chainStages,
  chainValueTolerance,
  gradeChainValue,
} from '../src/lib/signal-engine/chain.ts';
import { evaluate } from '../src/lib/signal-engine/graph.ts';
import { equation } from '../src/lib/signal-engine/equations.ts';
import type { Domain, SignalNode, Source, UnaryOp, Viewport } from '../src/lib/signal-engine/types.ts';

function source(id: string, expression: Source, domain: Domain = 'ct'): SignalNode {
  return { id, symbol: id, name: id, domain, color: '#aaa', visible: true, expression };
}
const x = source('x', { kind: 'source', generator: 'ramp', params: { amplitude: 1, center: 0 } });
const unary = (id: string, p: SignalNode, op: UnaryOp, value: number): SignalNode => ({
  ...p,
  id,
  name: id,
  symbol: id,
  expression: { kind: 'unary', input: p.id, op, value },
});
const view: Viewport = { xMin: -2, xMax: 2, yMin: -2, yMax: 2 };
const near = (a: number, b: number) => assert.ok(Math.abs(a - b) < 1e-10, `${a} vs ${b}`);

test('chain traverses an unordered DAG left-before-right, deduplicates shared ancestors and retains duplicate operand roles', () => {
  const first = unary('a', x, 'gain', 2),
    second = unary('b', x, 'shift', 1),
    sum: SignalNode = {
      ...x,
      id: 'sum',
      symbol: 'sum',
      expression: { kind: 'binary', op: 'add', left: 'a', right: 'b' },
    };
  const dup: SignalNode = {
    ...x,
    id: 'dup',
    symbol: 'dup',
    expression: { kind: 'binary', op: 'subtract', left: 'sum', right: 'sum' },
  };
  const spare = unary('spare', x, 'reverse', 1),
    nodes = [dup, second, spare, sum, first, x],
    stages = chainStages(nodes, 'dup');
  assert.deepEqual(
    stages.map((s) => s.node.id),
    ['x', 'a', 'b', 'sum', 'dup'],
  );
  assert.deepEqual(
    stages.at(-1)!.inputs.map((n) => n.id),
    ['sum', 'sum'],
  );
  for (const stage of stages) assert.equal(stage.localEquation, equation(nodes, stage.node.id));
  assert.match(stages[1].label, /Amplitude scaling by 2/);
  assert.match(stages[2].label, /Time shift by 1 s/);
  assert.equal(stages.at(-1)!.sourceEquation, undefined);
  const probe = chainProbe(nodes, 'dup', view)!;
  assert.equal(probe.value, 0);
  assert.deepEqual(
    probe.inputValues.map((r) => r.role),
    ['Left input', 'Right input'],
  );
});

test('cumulative source equation preserves the composition order of time shifts, reversal, scaling, offset then gain', () => {
  const shift = unary('h', x, 'shift', 3),
    rev = unary('r', shift, 'reverse', 1),
    scale = unary('s', rev, 'scale', 2);
  const offset = unary('b', scale, 'offset', 5),
    gain = unary('y', offset, 'gain', -2),
    nodes = [x, shift, rev, scale, offset, gain];
  const final = chainStages(nodes, 'y').at(-1)!;
  assert.equal(final.sourceEquation, 'y(t) = −2 · x(−2 · t − 3) − 10');
  for (const t of [-4, -2, 0, 2])
    near(evaluate(nodes, 'y', t), -2 * evaluate(nodes, 'x', -2 * t - 3) - 10);
  const shiftAfter = unary('f', scale, 'shift', 2),
    next = chainStages([...nodes, shiftAfter], 'f').at(-1)!;
  assert.equal(next.sourceEquation, 'f(t) = x(−2 · t + 1)');
  assert.match(chainStages(nodes, 'x')[0].sourceEquation!, /max\(0, t\)/);
});

test('discrete equations use brackets, stop at unsupported ancestry and probe legal input indices', () => {
  const seq = source(
    'q',
    { kind: 'source', generator: 'sequence', params: { start: -2, values: [2, 0, 3, -1] } },
    'dt',
  );
  const scaled = unary('s', seq, 'scale', -2),
    delay = unary('y', scaled, 'shift', 1),
    nodes = [seq, scaled, delay];
  assert.equal(chainStages(nodes, 'y').at(-1)!.sourceEquation, 'y[n] = q[−2 · n + 2]');
  const probe = chainProbe(nodes, 'y', view)!;
  assert.ok(Number.isInteger(probe.at));
  assert.equal(probe.inputValues[0].at, probe.at - 1);
  assert.equal(probe.value, probe.inputValues[0].value);
  const expanded = unary('e', seq, 'expand', 2),
    gain = unary('g', expanded, 'gain', 2);
  assert.equal(chainStages([...nodes, expanded, gain], 'g').at(-1)!.sourceEquation, undefined);
  assert.equal(chainProbe(nodes, 'y', { ...view, xMin: 0.1, xMax: 0.9 }), null);
});

test('a deterministic probe reads the finite weighted contributors for a bounded convolution', () => {
  const seq = source(
    's',
    { kind: 'source', generator: 'sequence', params: { start: 0, values: [1, 2, 3] } },
    'dt',
  );
  const conv: SignalNode = {
    ...seq,
    id: 'c',
    symbol: 'c',
    expression: {
      kind: 'binary',
      op: 'convolve',
      left: 's',
      right: 's',
      window: { min: 0, max: 2, cells: 3 },
    },
  };
  const nodes = [seq, conv],
    v = { ...view, xMin: 0, xMax: 4 },
    a = chainProbe(nodes, 'c', v)!;
  assert.deepEqual(a, chainProbe(nodes, 'c', v));
  assert.ok(a.inputValues.length >= 2);
  assert.ok(a.inputValues.every((r) => r.symbol === 's' && Number.isInteger(r.at)));
  near(a.value, evaluate(nodes, 'c', a.at));
});

test('prediction finds transformed sparse discrete events and high-frequency continuous source crests', () => {
  const imp = source(
    'd',
    { kind: 'source', generator: 'impulse', params: { amplitude: 3, center: 0 } },
    'dt',
  );
  const moved = unary('m', imp, 'shift', 3717);
  const p = chainProbe([moved, imp], 'm', { ...view, xMin: 0, xMax: 8000 })!;
  assert.equal(p.at, 3717);
  assert.equal(p.inputValues[0].at, 0);
  assert.equal(p.value, 3);
  const carrier = source('h', {
    kind: 'source',
    generator: 'sine',
    params: { amplitude: 1, frequency: 4096, phase: 0 },
  });
  const ct = chainProbe([carrier], 'h', { ...view, xMin: 0, xMax: 1 })!;
  assert.ok(Math.abs(ct.value) > 1e-6);
  near(ct.value, evaluate([carrier], 'h', ct.at));
});

test('numerical grading accepts decimal/scientific notation, uses relative error for tiny nonzero amplitudes and treats exact zero separately', () => {
  assert.equal(chainValueTolerance(10), 0.05);
  assert.equal(chainValueTolerance(0), 1e-12);
  assert.ok(gradeChainValue('  −2.001e−10 ', -2e-10));
  assert.ok(gradeChainValue('0.1005', 0.1));
  assert.ok(gradeChainValue('1e-13', 0));
  assert.equal(gradeChainValue('1e-9', 0), false);
  assert.equal(gradeChainValue('0', 1e-15), false);
  assert.equal(gradeChainValue('1.01e-15', 1e-15), false);
  for (const s of ['', '   ', '1+2', 'Infinity', 'NaN', '0xff', '1e999'])
    assert.equal(gradeChainValue(s, 1), false);
});

test('chain detection rejects missing dependencies and cycles; unrepresentable trace windows yield no prediction', () => {
  assert.throws(() => chainStages([x], 'absent'), /missing/);
  assert.throws(
    () => chainStages([unary('cycle', { ...x, id: 'cycle' }, 'gain', 2)], 'cycle'),
    /cycles/,
  );
  assert.equal(chainProbe([x], 'x', { ...view, xMin: 2e12, xMax: 3e12 }), null);
});

test('chosen CT and DT stage coordinates retain signed shift and reversal reads and reject invalid coordinates', () => {
  const delayed = unary('d', x, 'shift', 1.5),
    reversed = unary('r', delayed, 'reverse', 1),
    nodes = [x, delayed, reversed];
  const outer = chainProbeAt(nodes, 'r', -3.25)!,
    inner = chainProbeAt(nodes, 'd', outer.inputValues[0].at)!;
  near(outer.value, 1.75);
  near(outer.inputValues[0].at, 3.25);
  near(inner.inputValues[0].at, 1.75);
  assert.equal(outer.contributions, undefined);
  const seq = source(
      'q',
      { kind: 'source', generator: 'sequence', params: { start: 1, values: [3, 4, 5] } },
      'dt',
    ),
    mirror = unary('m', seq, 'reverse', 1);
  assert.deepEqual(chainProbeAt([seq, mirror], 'm', -2)?.inputValues, [
    { symbol: 'q', at: 2, value: 4, role: 'Input' },
  ]);
  for (const bad of [Infinity, NaN, 1e13]) assert.equal(chainProbeAt(nodes, 'r', bad), null);
  assert.equal(chainProbeAt([seq, mirror], 'm', 0.5), null);
  assert.equal(chainProbeAt(nodes, 'absent', 0), null);
});

test('table metadata distinguishes six weighted examples from all participating terms, including empty support', () => {
  const a = source('a', { kind: 'source', generator: 'constant', params: { amplitude: 2 } }, 'dt');
  const b = source('b', { kind: 'source', generator: 'constant', params: { amplitude: 3 } }, 'dt');
  const c: SignalNode = {
    ...a,
    id: 'c',
    symbol: 'c',
    expression: {
      kind: 'binary',
      op: 'convolve',
      left: 'a',
      right: 'b',
      window: { min: 0, max: 11, cells: 12 },
    },
  };
  const probe = chainProbeAt([a, b, c], 'c', 11)!;
  assert.equal(probe.value, 72);
  assert.equal(probe.contributions!.total, 12);
  assert.equal(probe.contributions!.terms.length, 6);
  assert.ok(probe.contributions!.terms.every((term) => term.weight === 1 && term.value === 6));
  assert.equal(probe.inputValues.length, 12);
  assert.deepEqual(chainProbeAt([a, b, c], 'c', -1)?.contributions, { total: 0, terms: [] });
  const ct = source('q', { kind: 'source', generator: 'constant', params: { amplitude: 2 } });
  const integral: SignalNode = {
    ...ct,
    id: 'i',
    symbol: 'i',
    expression: {
      kind: 'unary',
      op: 'integral',
      input: 'q',
      value: 1,
      window: { min: 0, max: 2, cells: 16 },
    },
  };
  const backwards = chainProbeAt([ct, integral], 'i', 0.75)!;
  near(backwards.value, -0.5);
  near(backwards.contributions!.terms[0].weight, -0.125);
  near(backwards.contributions!.terms[0].value, -0.25);
});
