import test from 'node:test';
import assert from 'node:assert/strict';
import { fitAmplitudeToTraces } from '../src/components/visualizations/viewport.ts';
import { createSource, initialExperiment } from '../src/lib/workspace/model.ts';
import { sampleForPlot } from '../src/lib/signal-engine/visualization.ts';
const view = { xMin: -2, xMax: 3, yMin: -1, yMax: 1, samples: 513 };
test('Fit amplitude preserves time and resolution while enclosing asymmetric finite samples', () => {
  const result = fitAmplitudeToTraces(
    view,
    [
      [
        { x: -2, y: -1 },
        { x: 0, y: 9 },
        { x: 4, y: 500 },
      ],
      [
        { x: 0.5, y: NaN },
        { x: 2, y: 3 },
      ],
    ],
    'ct',
  ).view;
  assert.deepEqual(result, { ...view, yMin: -1.8, yMax: 9.8 });
});
test('Flat and nonfinite amplitude traces produce a usable range or an actionable status', () => {
  for (const value of [0, 2, -5, 1e12, -1e12]) {
    const result = fitAmplitudeToTraces(view, [[{ x: 0, y: value }]], 'ct').view!;
    assert.ok(result.yMin <= value && value <= result.yMax && result.yMin < result.yMax);
    assert.ok(result.yMin >= -1e12 && result.yMax <= 1e12);
  }
  assert.match(
    fitAmplitudeToTraces(
      view,
      [
        [
          { x: 0, y: Infinity },
          { x: NaN, y: 22 },
        ],
      ],
      'dt',
    ).error!,
    /No finite/,
  );
  assert.match(fitAmplitudeToTraces(view, [[{ x: 0, y: 1e14 }]], 'ct').error!, /limit/);
});
test('Fit encloses the feature-aware CT impulse peak and includes the DT stem baseline', () => {
  const e = createSource(initialExperiment(), 'impulse', 'ct'),
    node = e.nodes.at(-1)!;
  const samples = sampleForPlot(e.nodes, node.id, view.xMin, view.xMax, 513);
  const impulse = fitAmplitudeToTraces(view, [samples], 'ct').view!;
  assert.ok(impulse.yMax > 10 && impulse.yMin < 0);
  const stems = fitAmplitudeToTraces(
    view,
    [
      [
        { x: 0, y: 4 },
        { x: 1, y: 6 },
      ],
    ],
    'dt',
  ).view!;
  assert.ok(stems.yMin < 0 && stems.yMax > 6);
});

test('Cursor steps snap to integer indices and clamp to the observed endpoints', async () => {
  const { nextCursor } = await import('../src/components/visualizations/viewport.ts');
  const range = { ...view, xMin: -1.2, xMax: 2.5 };
  assert.equal(nextCursor(range, 'dt', null, 1), -1);
  assert.equal(nextCursor(range, 'dt', -1, 1), 0);
  assert.equal(nextCursor(range, 'dt', 2, 1), 2);
  assert.equal(nextCursor(range, 'dt', null, -1), 2);
  assert.equal(nextCursor({ ...view, xMin: 0.1, xMax: 0.9 }, 'dt', null, 1), null);
  assert.equal(nextCursor(view, 'ct', 3, 1), 3);
  assert.equal(nextCursor(view, 'ct', -2, -1), -2);
});
