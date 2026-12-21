import test from 'node:test';
import assert from 'node:assert/strict';
import {
  frameDb,
  frameEnergy,
  peaksBetween,
  tfMap,
  tfRecord,
  tfScenarios,
  tfTruth,
  tfVerdicts,
  TF_RATE,
} from '../src/lib/curriculum/time-frequency.ts';
import { resolution } from '../src/lib/transforms/stft.ts';
import { nearestFrame } from '../src/lib/transforms/studio-frequency.ts';

const settings = (length: 16 | 32 | 64 | 128 | 256 | 512, window = 'hann' as const) => ({
  window,
  length,
  overlap: 0.875,
});

/** Local maxima of frame energy between t₁ and t₂ that rise above half the largest. */
function bumps(length: 16 | 32 | 64 | 128 | 256 | 512, t1: number, t2: number) {
  const e = frameEnergy(tfMap(tfRecord('close'), settings(length))).filter(
    (p) => p.x >= t1 && p.x <= t2,
  );
  const top = Math.max(...e.map((p) => p.y));
  return e.filter(
    (p, i) => i > 0 && i < e.length - 1 && p.y > e[i - 1].y && p.y >= e[i + 1].y && p.y > top / 2,
  ).length;
}

test('each scenario is a 2 s record at 1 kHz whose truth matches its formula', () => {
  for (const { id } of tfScenarios) {
    const r = tfRecord(id);
    assert.equal(r.length, 2000);
    assert.ok(r.every(Number.isFinite));
  }
  const linear = tfTruth('linear').tracks[0];
  assert.deepEqual(linear[0], { x: 0, y: 50 });
  assert.deepEqual(linear.at(-1), { x: 2, y: 450 });
  const quadratic = tfTruth('quadratic').tracks[0];
  assert.equal(quadratic[40].y, 150, 'f(1) = 50 + 100·1²');
  assert.deepEqual(tfTruth('close').events, [1, 1.04]);
  assert.equal(tfRecord('close')[1000] > 2, true, 'the click sits on its sample');
});

test('the strongest bin follows the linear chirp within one native bin', () => {
  const map = tfMap(tfRecord('linear'), settings(128));
  for (const t of [0.25, 0.75, 1.25, 1.75]) {
    const frame = map.frames[nearestFrame(map.frames, t)];
    const truth = 50 + 200 * frame.center;
    const measured = frame.peakIndex! * map.binSpacing;
    assert.ok(Math.abs(measured - truth) <= TF_RATE / 128, `at ${t} s: ${measured} vs ${truth}`);
  }
});

test('a long window separates the close tones and a short one separates the clicks', () => {
  // The tones beat 15 times a second. Measure at the beat crests t = 0.4 s and 0.8 s:
  // at a beat null a short frame sees two humps around a gap instead.
  const tones = (length: 16 | 32 | 64 | 128 | 256 | 512) => {
    const map = tfMap(tfRecord('close'), settings(length));
    return [0.4, 0.8].map((t) =>
      peaksBetween(frameDb(map, nearestFrame(map.frames, t), 80), 140, 175, -20),
    );
  };
  assert.deepEqual(tones(512), [2, 2], '512 ms: two lines at 150 and 165 Hz');
  assert.deepEqual(tones(128), [2, 2], '128 ms: just resolved');
  assert.deepEqual(tones(64), [1, 1], '64 ms: one merged band');
  assert.deepEqual(tones(32), [1, 1]);
  assert.equal(bumps(16, 0.95, 1.1), 2, '16 ms: two separate clicks');
  assert.equal(bumps(256, 0.95, 1.1), 1, '256 ms: the clicks blur into one');
});

test('frame spectra are floored at the chosen dynamic range below the strongest cell', () => {
  const map = tfMap(tfRecord('bursts'), settings(64, 'hann'));
  const top = 20 * Math.log10(map.maximum);
  for (const range of [40, 120]) {
    const points = frameDb(map, 10, range);
    assert.ok(points.every((p) => p.y >= top - range - 1e-9 && p.y <= top + 1e-9));
  }
  assert.ok(
    frameDb(map, 10, 120).some((p) => p.y < top - 50),
    'a wide range reveals the noise floor',
  );
});

test('verdicts name what the current window separates and the sweep-matched length', () => {
  const r = (n: 'hann' | 'blackman', L: number) => resolution(n, L, TF_RATE);
  const short = r('hann', 16),
    long = r('hann', 512);
  assert.match(tfVerdicts('close', short.separation, short.duration)[1], /two stripes/);
  assert.match(tfVerdicts('close', long.separation, long.duration)[0], /two lines/);
  const v = tfVerdicts('linear', r('hann', 32).separation, r('hann', 32).duration);
  assert.match(v[1], /window sets the ridge width/);
  // Hann's main lobe is about 2 bins wide: L ≈ fₛ·√(2/200) = 100 samples.
  const best = (text: string) => Number(/about (\d+) samples/.exec(text)![1]);
  assert.ok(Math.abs(best(v[2]) - 100) <= 3, v[2]);
  assert.match(tfVerdicts('linear', long.separation, long.duration)[1], /smears across frequency/);
  // Blackman's lobe is about 3 bins and the quadratic sweep peaks at 400 Hz/s: ≈ 87 samples.
  const q = tfVerdicts('quadratic', r('blackman', 64).separation, 0.064)[2];
  assert.ok(Math.abs(best(q) - 87) <= 3, q);
});
