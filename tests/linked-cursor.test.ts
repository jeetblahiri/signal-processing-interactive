import test from 'node:test';
import assert from 'node:assert/strict';
import {
  linkedCoordinate,
  nearestBin,
  nearestIndex,
} from '../src/components/visualizations/viewport.ts';
import {
  framePlot,
  frameSpan,
  recordPoints,
  spectrogram,
  type FrequencyRecord,
} from '../src/lib/transforms/studio-frequency.ts';

test('nearestIndex finds the closest sorted coordinate and breaks ties low', () => {
  const xs = [-2, -1, 0, 0.5, 3];
  assert.equal(nearestIndex(xs, -5), 0);
  assert.equal(nearestIndex(xs, 0.2), 2);
  assert.equal(nearestIndex(xs, 0.25), 2, 'tie goes to the lower index');
  assert.equal(nearestIndex(xs, 0.4), 3);
  assert.equal(nearestIndex(xs, 10), 4);
  assert.equal(nearestIndex([], 1), -1);
  assert.equal(nearestIndex(xs, NaN), -1);
});

test('a linked cursor lands on this axis only inside its range, snapping on discrete axes', () => {
  assert.equal(linkedCoordinate(0.4, 0, 1), 0.4);
  assert.equal(linkedCoordinate(1.2, 0, 1), null);
  assert.equal(linkedCoordinate(null, 0, 1), null);
  assert.equal(linkedCoordinate(undefined, 0, 1), null);
  assert.equal(linkedCoordinate(Infinity, 0, 1), null);
  assert.equal(linkedCoordinate(2.6, -4, 4, true), 3);
  assert.equal(linkedCoordinate(4.4, -4, 4, true), 4);
  assert.equal(linkedCoordinate(4.6, -4, 4, true), null);
});

test('nearestBin rounds a frequency to the grid and clamps to the available bins', () => {
  assert.equal(nearestBin(5.2, 0.5, 64), 10);
  assert.equal(nearestBin(-1, 0.5, 64), 0);
  assert.equal(nearestBin(1e6, 0.5, 64), 63);
  assert.equal(nearestBin(NaN, 0.5, 64), 0);
  assert.equal(nearestBin(3, 0, 64), 0);
});

test('spectrogram frames report the record span they analyse and plot their own spectrum', () => {
  const rate = 64;
  const record: FrequencyRecord = {
    samples: Array.from({ length: 256 }, (_, i) => Math.sin((2 * Math.PI * 8 * i) / rate)),
    domain: 'ct',
    start: -1,
    rate,
  };
  const points = recordPoints(record);
  assert.equal(points.length, 256);
  assert.deepEqual(points[0], { x: -1, y: 0 });
  assert.equal(points[64].x, 0);
  const map = spectrogram(record, 'hann', 32);
  const [from, to] = frameSpan(map, 2, rate);
  assert.equal(from, map.frames[2].start);
  assert.ok(Math.abs(to - from - 31 / rate) < 1e-12, 'a 32-sample frame spans 31 sample intervals');
  assert.ok(Math.abs((from + to) / 2 - map.frames[2].center) < 1e-12, 'centre lies mid-frame');
  assert.deepEqual(frameSpan(map, 999, rate), frameSpan(map, map.frames.length - 1, rate));
  const spectrum = framePlot(map, 2, 'linear');
  const peak = spectrum.reduce((best, p) => (p.y > best.y ? p : best));
  assert.equal(peak.x, 8, 'the 8 Hz tone peaks at 8 Hz');
  assert.ok(framePlot(map, 2, 'db').every((p) => p.y >= -120));
});
