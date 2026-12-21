import assert from 'node:assert/strict';
import { test } from 'node:test';
import { examples, buildExample } from '../src/lib/workspace/examples.ts';
import { measureInterval } from '../src/lib/signal-engine/measurements.ts';
import { compile } from '../src/lib/signal-engine/graph.ts';
import { traceSignal } from '../src/lib/signal-engine/trace.ts';
import { currentCursors, defaultCursors, validCoordinate } from '../src/lib/workspace/instruments.ts';
import { initialExperiment, createSource, updateParams } from '../src/lib/workspace/model.ts';
import { parseExperiment, exportJSON } from '../src/lib/workspace/persistence.ts';
import type { Experiment } from '../src/lib/signal-engine/types.ts';

const near = (a: number, b: number, tol = 1e-10) => assert.ok(Math.abs(a - b) < tol, a + ' vs ' + b);
const selected = (exp: Experiment) => exp.nodes.find((n) => n.id === exp.selected)!;

test('cursor measurements preserve signed changes, order-independent energy, and the zero-duration convention', () => {
  const exp = initialExperiment(),
    node = selected(exp);
  const forward = measureInterval(exp.nodes, node, 0, 0.25);
  near(forward.deltaX, 0.25);
  near(forward.deltaY, 1);
  near(forward.secant!, 4);
  near(forward.energy!, 0.125);
  near(forward.rms!, Math.SQRT1_2);
  const reversed = measureInterval(exp.nodes, node, 0.25, 0);
  near(reversed.deltaX, -0.25);
  near(reversed.deltaY, -1);
  near(reversed.secant!, 4);
  near(reversed.energy!, forward.energy!);
  const same = measureInterval(exp.nodes, node, 0.25, 0.25);
  assert.equal(same.energy, 0);
  assert.equal(same.rms, null);
  assert.equal(same.secant, null);
});

test('discrete cursor intervals include both endpoint indices and keep one-sample statistics', () => {
  const base = createSource(initialExperiment(), 'sequence', 'dt');
  const exp = updateParams(base, base.selected!, { start: -1, values: [2, -3, 7] });
  const node = selected(exp),
    m = measureInterval(exp.nodes, node, 1, -1);
  assert.equal(m.count, 3);
  assert.equal(m.energy, 62);
  near(m.rms!, Math.sqrt(62 / 3));
  const single = measureInterval(exp.nodes, node, 0, 0);
  assert.equal(single.energy, 9);
  assert.equal(single.rms, 3);
  assert.equal(single.secant, null);
  const large = measureInterval(exp.nodes, node, 0, 16384);
  assert.equal(large.energy, null);
  assert.equal(large.deltaY, 3);
  assert.throws(() => measureInterval(exp.nodes, node, 0.25, 4));
  assert.throws(() => measureInterval(exp.nodes, node, 0, Infinity));
});

test('older JSON retains its workspace and new overlays use per-domain coordinates', () => {
  const old = initialExperiment();
  const restored = parseExperiment(exportJSON(old));
  assert.deepEqual(restored, old);
  assert.deepEqual(
    defaultCursors({ ...old, domain: 'dt', view: { xMin: -4, xMax: 4, yMin: -1, yMax: 1 } }),
    { a: -2, b: 2 },
  );
  const next = {
    ...old,
    instruments: {
      cursors: { ct: { a: -0.2, b: 1.4 }, dt: { a: 3, b: -5 } },
      probe: { ct: 0.2, dt: 1 },
    },
  };
  assert.deepEqual(currentCursors(next), { a: -0.2, b: 1.4 });
  assert.deepEqual(currentCursors({ ...next, domain: 'dt' }), { a: 3, b: -5 });
  assert.deepEqual(parseExperiment(exportJSON(next)), next);
  assert.equal(validCoordinate(1.1, 'dt'), false);
  for (const instruments of [
    null,
    { monitor: ['time'] },
    { tool: 7 },
    { example: 'missing' },
    { probe: { dt: 1.3 } },
    { cursors: { ct: { a: 0, b: '0' } } },
    { frequency: { mode: 'spectrum' } },
  ])
    assert.throws(() => parseExperiment(JSON.stringify({ ...old, instruments })));
});

test('all eleven worked examples restore with editable native graphs, selected tools and repeatable values', () => {
  assert.equal(examples.length, 11);
  assert.equal(examples.filter((e) => e.category === 'real-world').length, 5);
  for (const e of examples)
    if (e.category === 'real-world') assert.ok(e.model && e.model.length > 80, e.id);
  for (const info of examples) {
    const exp = buildExample(info.id);
    const copy = parseExperiment(exportJSON(exp));
    assert.deepEqual(copy, exp);
    assert.equal(copy.domain, info.domain);
    assert.equal(copy.instruments?.example, info.id);
    assert.ok(copy.selected);
    assert.ok(Number.isFinite(compile(copy.nodes, copy.selected)(1)));
  }
  const beats = buildExample('beats'),
    oscillation = compile(beats.nodes, beats.selected!);
  near(oscillation(0), 1);
  near(oscillation(1), 1);
  near(oscillation(0.5), 0);
  const echo = buildExample('echo'),
    x = echo.instruments!.probe!.dt!;
  near(compile(echo.nodes, echo.selected!)(x), 0.5);
  const smoothing = buildExample('smoothing'),
    at = smoothing.instruments!.probe!.dt!;
  const root = traceSignal(smoothing.nodes, smoothing.selected!, at).steps[0];
  assert.equal(root.table?.count, 5);
  near(
    root.table!.examples.reduce((sum, t) => sum + t.contribution, 0),
    root.value,
  );
  const ring = buildExample('ringdown'),
    fn = compile(ring.nodes, ring.selected!);
  near(fn(0.5) / fn(0), Math.exp(-1.3 * 0.5));
});
