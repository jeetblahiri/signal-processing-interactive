import test from 'node:test';
import assert from 'node:assert/strict';
import { compareTraces } from '../src/lib/signal-engine/measurements.ts';
import { evaluate } from '../src/lib/signal-engine/graph.ts';
import type { Domain, SignalNode, Source, Viewport } from '../src/lib/signal-engine/types.ts';
const window: Viewport = { xMin: 0, xMax: 1, yMin: -2, yMax: 2, samples: 1025 };
function source(id: string, e: Source, domain: Domain = 'ct'): SignalNode {
  return { id, name: id, symbol: id, domain, color: '#aaa', visible: true, expression: e };
}
const tone = (id: string, frequency: number, amplitude = 1, phase = 0) =>
  source(id, { kind: 'source', generator: 'sine', params: { frequency, amplitude, phase } });
const zero = source('zero', { kind: 'source', generator: 'constant', params: { amplitude: 0 } });
const near = (a: number, b: number, tol = 1e-10) =>
  assert.ok(Math.abs(a - b) <= tol, `${a} differs from ${b}`);
function checkPeak(
  nodes: SignalNode[],
  a: SignalNode,
  b: SignalNode,
  result: NonNullable<ReturnType<typeof compareTraces>>,
) {
  near(result.peak, Math.abs(evaluate(nodes, b.id, result.at) - evaluate(nodes, a.id, result.at)));
}

test('a high-frequency continuous tone that vanishes on every chart sample still has the correct RMS and an observed peak', () => {
  const x = tone('x', 4096),
    nodes = [zero, x],
    r = compareTraces(nodes, zero, x, window)!;
  near(r.rms, Math.SQRT1_2);
  near(r.peak, 1);
  checkPeak(nodes, zero, x, r);
});

test('sinusoidal differences use frequency, phase and offsets, including short partial periods', () => {
  const a = tone('a', 2048, 2),
    b = tone('b', 2048, 3, 90);
  const off: SignalNode = {
    ...a,
    id: 'off',
    symbol: 'off',
    expression: { kind: 'unary', op: 'offset', input: 'a', value: 2 },
  };
  const nodes = [a, b, off],
    r = compareTraces(nodes, off, b, window)!;
  near(r.rms, Math.sqrt(4 + (2 ** 2 + 3 ** 2) / 2));
  near(r.peak, 2 + Math.sqrt(13), 1e-9);
  checkPeak(nodes, off, b, r);
  const slow = tone('slow', 0.25),
    quarter = compareTraces([zero, slow], zero, slow, { ...window, xMax: 0.25, samples: 2 })!;
  const angle = Math.PI / 8;
  near(quarter.rms, Math.sqrt(0.5 - Math.sin(2 * angle) / (4 * angle)));
  near(quarter.peak, Math.sin(angle));
});

test('unlike coherent carriers and a shared intermediate sum retain the correct cross terms', () => {
  const a = tone('a', 4096),
    b = tone('b', 8192),
    sum: SignalNode = {
      ...a,
      id: 'sum',
      symbol: 'sum',
      expression: { kind: 'binary', op: 'add', left: 'a', right: 'b' },
    };
  const nodes = [a, b, sum];
  const distinct = compareTraces(nodes, a, b, window)!;
  near(distinct.rms, 1);
  checkPeak(nodes, a, b, distinct);
  const cancel = compareTraces(nodes, a, sum, window)!;
  near(cancel.rms, Math.SQRT1_2);
  near(cancel.peak, 1);
  checkPeak(nodes, a, sum, cancel);
});

test('an off-grid narrow ramp segment contributes its true finite-window RMS and a one-sided peak', () => {
  const start = 0.12345,
    width = 1e-5;
  const segment = source('segment', {
    kind: 'source',
    generator: 'piecewise',
    params: { segments: [{ start, end: start + width, slope: 1 / width, intercept: -start / width }] },
  });
  const nodes = [segment, zero],
    r = compareTraces(nodes, zero, segment, { ...window, samples: 2 })!;
  near(r.rms, Math.sqrt(width / 3), 1e-10);
  assert.ok(r.peak > 0.9999 && r.peak <= 1.000001);
  checkPeak(nodes, zero, segment, r);
});

test('identical traces and exact cancellation give zero; short arcs avoid power cancellation', () => {
  const a = tone('a', 1e-10),
    b = tone('b', 1e-10);
  for (const other of [a, b]) {
    const r = compareTraces([a, b], a, other, window)!;
    assert.equal(r.rms, 0);
    assert.equal(r.peak, 0);
  }
  const slow = compareTraces([zero, a], zero, a, window)!;
  near(slow.rms, (2 * Math.PI * 1e-10) / Math.sqrt(3), 1e-19);
});

test('DT comparison sums all integer indices and remains finite near extreme amplitude scales', () => {
  for (const amplitude of [1e-250, 1e250]) {
    const a = source(
      'a',
      {
        kind: 'source',
        generator: 'sequence',
        params: { start: -1, values: [amplitude, 0, -amplitude] },
      },
      'dt',
    );
    const z = { ...zero, domain: 'dt' as const };
    const view = { ...window, xMin: -1.2, xMax: 1.8 },
      nodes = [z, a],
      r = compareTraces(nodes, z, a, view)!;
    near(r.rms / amplitude, Math.sqrt(2 / 3));
    near(r.peak / amplitude, 1);
    assert.equal(r.count, 3);
    assert.equal(r.at, -1);
    assert.equal(compareTraces(nodes, z, a, { ...view, xMin: 0.2, xMax: 0.7 }), null);
  }
});

test('nonfinite records cannot produce comparable RMS or peak values', () => {
  const huge = source('huge', {
    kind: 'source',
    generator: 'exponential',
    params: { amplitude: 1, rate: 1e4 },
  });
  assert.equal(compareTraces([huge, zero], huge, zero, window), null);
});
