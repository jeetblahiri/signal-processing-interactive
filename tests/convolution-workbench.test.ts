import test from 'node:test';
import assert from 'node:assert/strict';
import {
  prepareConvolution,
  gradeConvolutionPrediction,
  convolutionTolerance,
} from '../src/lib/signal-engine/convolution-workbench.ts';
import { compile, validateGraph } from '../src/lib/signal-engine/graph.ts';
import type {
  Domain,
  OperationWindow,
  Point,
  SignalNode,
  Source,
} from '../src/lib/signal-engine/types.ts';

function source(id: string, domain: Domain, expression: Source): SignalNode {
  return { id, name: id, symbol: id, color: '#aaa', visible: true, domain, expression };
}

function held(id: string, min: number, spacing: number, values: number[]): SignalNode {
  return source(id, 'ct', {
    kind: 'source',
    generator: 'piecewise',
    params: {
      segments: values.map((intercept, i) => ({
        start: min + i * spacing,
        end: min + (i + 1) * spacing,
        slope: 0,
        intercept,
      })),
    },
  });
}

function sequence(id: string, start: number, values: number[]): SignalNode {
  return source(id, 'dt', { kind: 'source', generator: 'sequence', params: { start, values } });
}

function graph(left: SignalNode, right: SignalNode, window: OperationWindow): SignalNode[] {
  const result: SignalNode = {
    ...left,
    id: 'y',
    name: 'Output',
    symbol: 'y',
    expression: { kind: 'binary', op: 'convolve', left: left.id, right: right.id, window },
  };
  const nodes = [result, right, left];
  validateGraph(nodes);
  return nodes;
}

function near(actual: number, expected: number, tolerance = 1e-10) {
  assert.ok(Math.abs(actual - expected) <= tolerance, `${actual} differs from ${expected}`);
}

function area(points: Point[]) {
  return points.slice(1).reduce((sum, p, i) => sum + ((p.x - points[i].x) * (p.y + points[i].y)) / 2, 0);
}

test('A sub-cell CT slide shows the reflected operand, true product plateaus and signed partial-cell areas', () => {
  const nodes = graph(held('x', 1, 1, [1, -2]), held('h', 1, 1, [3, 4]), { min: 1, max: 3, cells: 2 });
  const model = prepareConvolution(nodes, 'y'),
    frame = model.frame(4.25);
  assert.deepEqual(
    frame.terms.map((t) => [t.from, t.to, t.left, t.right, t.weight, t.contribution]),
    [
      [1.25, 2, 1, 4, 0.75, 3],
      [2, 2.25, -2, 4, 0.25, -2],
      [2.25, 3, -2, 3, 0.75, -4.5],
    ],
  );
  assert.deepEqual(
    model
      .frame(0)
      .shifted.filter((p) => p.y === 4)
      .map((p) => p.x),
    [-3, -2],
  );
  assert.deepEqual(
    frame.shifted.filter((p) => p.y === 4).map((p) => p.x),
    [1.25, 2.25],
  );
  near(frame.positive, 3);
  near(frame.negative, -6.5);
  near(frame.value, -3.5);
  near(area(frame.product), frame.value);
  near(area(frame.input), -1);
  near(area(frame.original), 7);
  assert.deepEqual(
    model.output.map((p) => p.y),
    [0, 3, -2, -8, 0],
  );
});

test('Across a sweep, CT graph values, plotted areas and two-region signed totals agree with independent rectangle intersections', () => {
  const low = -1.7,
    step = 0.21;
  const x = [0.4, -1, 1, 0, 2, -4, 1],
    h = [-2, 0.2, 4, 1, -1, -2, 0.5];
  const window = { min: low, max: low + step * x.length, cells: x.length };
  const nodes = graph(held('x', low, step, x), held('h', low, step, h), window);
  const model = prepareConvolution(nodes, 'y'),
    compiled = compile(nodes, 'y');
  for (let i = -3; i <= 151; i++) {
    const position = 2 * low + (2 * (window.max - low) * i) / 149;
    let expected = 0;
    for (let k = 0; k < x.length; k++)
      for (let j = 0; j < h.length; j++) {
        const start = Math.max(low + k * step, position - (low + (j + 1) * step));
        const end = Math.min(low + (k + 1) * step, position - (low + j * step));
        expected += Math.max(0, end - start) * x[k] * h[j];
      }
    const frame = model.frame(position);
    near(frame.value, expected);
    near(frame.positive + frame.negative, expected);
    near(area(frame.product), expected);
    assert.equal(frame.value, compiled(position));
    assert.ok(frame.terms.length <= 2 * window.cells - 1);
    for (const t of frame.terms) near(t.to - t.from, t.weight);
  }
});

test('DT stems reverse and translate at signed indices; every exposed product participates in the finite sum', () => {
  const x = [2, -1, 3],
    h = [-1, 4, 2];
  const nodes = graph(sequence('x', -2, x), sequence('h', -1, h), { min: -2, max: 1, cells: 4 });
  const model = prepareConvolution(nodes, 'y'),
    f = compile(nodes, 'y');
  assert.deepEqual(model.frame(0).shifted, [
    { x: -1, y: 2 },
    { x: 0, y: 4 },
    { x: 1, y: -1 },
    { x: 2, y: 0 },
  ]);
  for (let n = -7; n <= 6; n++) {
    const frame = model.frame(n);
    const expected = x.reduce((s, v, i) => s + v * (h[n - (i - 2) + 1] ?? 0), 0);
    assert.equal(frame.value, expected);
    assert.equal(frame.value, f(n));
    assert.equal(frame.positive + frame.negative, expected);
    assert.equal(
      frame.product.reduce((s, p) => s + p.y, 0),
      expected,
    );
    for (const term of frame.terms) {
      assert.equal(term.from, term.to);
      assert.equal(term.weight, 1);
      assert.equal(term.right, h[n - term.from + 1] ?? 0);
    }
  }
  assert.deepEqual(
    model.output,
    [-4, -3, -2, -1, 0, 1, 2].map((n) => ({ x: n, y: f(n) })),
  );
  assert.throws(() => model.frame(1.5), /integer/);
  assert.throws(() => model.frame(NaN), /integer/);
});

test('One-cell records distinguish a CT triangle from a single DT term; reversal can bring either record outside the input', () => {
  const ct = prepareConvolution(
    graph(held('x', 1, 2, [2]), held('h', 1, 2, [-3]), { min: 1, max: 3, cells: 1 }),
    'y',
  );
  assert.deepEqual(ct.output, [
    { x: 2, y: 0 },
    { x: 4, y: -12 },
    { x: 6, y: 0 },
  ]);
  for (const t of [-3, 2, 6, 10]) {
    assert.deepEqual(ct.frame(t).terms, []);
    assert.equal(ct.frame(t).value, 0);
  }
  near(ct.frame(2.125).value, -0.75);
  const dt = prepareConvolution(
    graph(sequence('x', 3, [2]), sequence('h', 3, [-3]), { min: 3, max: 3, cells: 1 }),
    'y',
  );
  assert.deepEqual(dt.output, [{ x: 6, y: -6 }]);
  assert.equal(dt.frame(6).terms.length, 1);
  assert.throws(() => ct.frame(Infinity), /finite/);
});

test('The workbench samples transformed parents; editing a source sharing a saved window invalidates cached records', () => {
  const x = sequence('x', 0, [2, 3]),
    h = sequence('h', 0, [1, 2]);
  const scaled: SignalNode = {
    ...x,
    id: 's',
    symbol: 's',
    expression: { kind: 'unary', op: 'gain', input: 'x', value: -2 },
  };
  const nodes = graph(x, h, { min: 0, max: 1, cells: 2 });
  const expr = nodes[0].expression;
  assert.ok(expr.kind === 'binary');
  expr.left = 's';
  nodes.push(scaled);
  const model = prepareConvolution(nodes, 'y');
  const edited = nodes.map((n) => (n.id === 'x' ? sequence('x', 0, [-2, 1]) : n));
  assert.equal(model.frame(1).value, -14);
  assert.equal(prepareConvolution(edited, 'y').frame(1).value, 6);
  assert.equal(model.frame(1).value, -14);
  assert.throws(() => prepareConvolution(nodes, 'x'), /convolution/);
  assert.throws(() => prepareConvolution(nodes, 'missing'), /convolution/);
});

test('Undefined records retain gaps throughout their output support and cannot be graded', () => {
  const nodes = graph(
    source('x', 'ct', { kind: 'source', generator: 'exponential', params: { amplitude: 1, rate: 1 } }),
    held('h', 800, 1, [1, 1]),
    { min: 800, max: 802, cells: 2 },
  );
  const model = prepareConvolution(nodes, 'y');
  const inside = model.frame(1602);
  assert.ok([inside.value, inside.positive, inside.negative].every(Number.isNaN));
  assert.ok(model.output.every((p) => Number.isNaN(p.y)));
  assert.equal(gradeConvolutionPrediction('0', inside), false);
  near(model.frame(0).value, 0);
});

test('Prediction grading uses signed finite decimal input, relative tolerance, and an absolute zero tolerance', () => {
  const model = prepareConvolution(
    graph(sequence('x', 0, [2]), sequence('h', 0, [-3]), { min: 0, max: 0, cells: 1 }),
    'y',
  );
  const frame = model.frame(0);
  assert.equal(convolutionTolerance(frame), 0.03);
  for (const answer of ['-6', ' −6.0 ', '-60e-1', '-6.03', '-5.97'])
    assert.equal(gradeConvolutionPrediction(answer, frame), true);
  for (const answer of ['', '6', '-6.03001', '0x6', 'Infinity', 'NaN', '2*−3', '1e999'])
    assert.equal(gradeConvolutionPrediction(answer, frame), false);
  assert.equal(gradeConvolutionPrediction('1e-10', model.frame(3)), true);
  assert.equal(gradeConvolutionPrediction('.0001', model.frame(3)), false);
});
