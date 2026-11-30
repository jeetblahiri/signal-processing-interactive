import test from 'node:test';
import assert from 'node:assert/strict';
import { analyze, compile, equation, evaluate, sampleForPlot } from '../src/lib/signal-engine/index.ts';
import {
  applyBinary,
  applyUnary,
  createSource,
  exportCSV,
  exportJSON,
  initialExperiment,
  parseExperiment,
  selectSignal,
  updateParams,
} from '../src/lib/workspace/index.ts';
import type { Experiment } from '../src/lib/signal-engine/types.ts';
function clear(): Experiment {
  return { ...initialExperiment(), nodes: [], selected: null };
}
const close = (a: number, b: number, tol = 1e-9) =>
  assert.ok(Math.abs(a - b) <= tol, a + ' differs from ' + b);
test('Centered difference converges on smooth CT tones and validates the stem domain and nonsmooth inputs', () => {
  const exp = createSource(clear(), 'sine', 'ct');
  const go = (h: number) => {
    const e = applyUnary(exp, 'derivative', h);
    return evaluate(e.nodes, e.selected!, 0);
  };
  close(go(1e-4), 2 * Math.PI, 1e-6);
  assert.ok(Math.abs(go(0.02) - 2 * Math.PI) < Math.abs(go(0.1) - 2 * Math.PI));
  for (const h of [0, -1, Infinity]) assert.throws(() => go(h));
  assert.throws(() => applyUnary(createSource(clear(), 'step', 'ct'), 'derivative', 0.01), /smooth/);
  assert.throws(() => applyUnary(createSource(clear(), 'sine', 'dt'), 'derivative', 0.01), /continuous/);
  assert.throws(() => applyUnary(exp, 'difference', 1), /discrete/);
});
test('Windowed CT primitive uses interpolated within-cell area and retains its anchor and saturated endpoints', () => {
  let e = createSource(clear(), 'constant', 'ct');
  e = updateParams(e, e.selected!, { amplitude: 2 });
  e = applyUnary(e, 'integral', 0.5, { window: { min: -1, max: 2, cells: 20 } });
  const f = compile(e.nodes, e.selected!);
  for (const x of [-1.5, -1, -0.1, 0.5, 0.61, 1, 2, 3])
    close(f(x), 2 * (Math.min(2, Math.max(-1, x)) - 0.5));
  assert.match(equation(e.nodes, e.selected!), /20 midpoint-held/);
  assert.equal(analyze(e.nodes, e.selected!, -1, 2).period, 'Undetermined');
  assert.throws(() => applyUnary(e, 'integral', 3, { window: { min: 0, max: 2, cells: 20 } }), /anchor/);
});
test('Exact DT first difference and cropped signed prefix sums agree at integer origins and outside support', () => {
  let e = createSource(clear(), 'sequence', 'dt');
  e = updateParams(e, e.selected!, { start: -1, values: [1, 2, 4] });
  const d = applyUnary(e, 'difference', 1),
    df = compile(d.nodes, d.selected!);
  assert.deepEqual([-2, -1, 0, 1, 2, 3].map(df), [0, 1, 1, 2, -4, 0]);
  const sum = applyUnary(e, 'accumulate', 0, { window: { min: -1, max: 1, cells: 3 } }),
    f = compile(sum.nodes, sum.selected!);
  assert.deepEqual([-3, -2, -1, 0, 1, 2, 3].map(f), [-1, -1, 0, 2, 6, 6, 6]);
  assert.throws(
    () => applyUnary(e, 'accumulate', 0, { window: { min: -1, max: 1, cells: 2 } }),
    /every integer/,
  );
});
test('Periodic extension uses a half-open base and wraps negative coordinates in both domains', () => {
  let e = createSource(clear(), 'ramp', 'ct');
  e = applyUnary(e, 'periodize', 2, { origin: 1 });
  const fn = compile(e.nodes, e.selected!);
  for (const [x, y] of [
    [-2, 2],
    [-1, 1],
    [1, 1],
    [2.5, 2.5],
    [3, 1],
    [4.75, 2.75],
  ])
    close(fn(x), y);
  assert.match(analyze(e.nodes, e.selected!, 0, 1).period, /T = 2/);
  assert.ok(sampleForPlot(e.nodes, e.selected!, 0, 4, 8).some((p) => p.x === 3));
  let s = createSource(clear(), 'sequence', 'dt');
  s = updateParams(s, s.selected!, { start: 1, values: [4, 2, 9] });
  s = applyUnary(s, 'periodize', 3, { origin: 1 });
  const g = compile(s.nodes, s.selected!);
  assert.deepEqual([-2, -1, 0, 1, 2, 3, 4].map(g), [4, 2, 9, 4, 2, 9, 4]);
  assert.throws(() => applyUnary(s, 'periodize', 2.5));
});
test('Windowed CT box convolution is piecewise linear, zero outside summed supports and rebuilds after edits', () => {
  const input = createSource(clear(), 'constant', 'ct'),
    id = input.selected!;
  let e = applyBinary(input, 'convolve', id, { min: 1, max: 3, cells: 32 });
  const f = compile(e.nodes, e.selected!);
  for (const x of [0, 2, 2.25, 3.5, 4, 4.4, 5, 6, 8]) close(f(x), Math.max(0, 2 - Math.abs(x - 4)));
  assert.match(equation(e.nodes, e.selected!), /32 midpoint-held/);
  assert.match(exportJSON(e), /"cells": 32/);
  const old = exportCSV(e);
  const restored = parseExperiment(exportJSON(e));
  assert.equal(exportCSV(restored), old);
  e = updateParams(e, id, { amplitude: 3 });
  close(evaluate(e.nodes, e.selected!, 4), 18);
  assert.throws(() => applyBinary(input, 'convolve', id, { min: 0, max: 1, cells: 900 }), /512/);
});
test('Bounded DT graph convolution retains signed index offset and exact support after JSON restore', () => {
  let e = createSource(clear(), 'sequence', 'dt');
  const first = e.selected!;
  e = updateParams(e, first, { start: -1, values: [1, 2, 1] });
  e = createSource(e, 'sequence', 'dt');
  const second = e.selected!;
  e = updateParams(e, second, { start: 0, values: [0.5, 0.5] });
  e = applyBinary(selectSignal(e, first), 'convolve', second, { min: -1, max: 1, cells: 3 });
  const restored = parseExperiment(exportJSON(e)),
    f = compile(restored.nodes, restored.selected!);
  assert.deepEqual([-3, -2, -1, 0, 1, 2, 3].map(f), [0, 0, 0.5, 1.5, 1.5, 0.5, 0]);
  assert.equal(exportCSV(restored), exportCSV(e));
  assert.throws(() => applyBinary(e, 'convolve', second), /bounds/);
});
