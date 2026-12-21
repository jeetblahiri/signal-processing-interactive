import test from 'node:test';
import assert from 'node:assert/strict';
import { rationalSystem, real, type Complex } from '../src/lib/transforms/rational.ts';
import {
  rationalFrequencyProbe,
  regionForSidedness,
  sampleRationalDelay,
  sampleRationalPhase,
  unwrapPhase,
} from '../src/lib/transforms/rational-experiment.ts';

const close = (a: number, b: number, tol = 1e-10) => Math.abs(a - b) <= tol * Math.max(1, Math.abs(b));

function causal(domain: 'ct' | 'dt', poles: Complex[], zeros: Complex[] = []) {
  const system = rationalSystem({ domain, poles, zeros });
  return { system, region: regionForSidedness(system, 'Right-sided') };
}

test('a first-order CT low-pass has phase −atan ω and group delay 1/(1 + ω²)', () => {
  const { system, region } = causal('ct', [real(-1)]);
  for (const w of [0, 0.5, 1, 2, 6]) {
    assert.ok(close(system.phase(w, region)!, -Math.atan(w)));
    assert.ok(close(system.groupDelay(w, region)!, 1 / (1 + w * w)));
  }
});

test('a first-order DT recursion matches the textbook group delay (a cos ω − a²)/(1 − 2a cos ω + a²)', () => {
  const a = 0.5;
  const { system, region } = causal('dt', [real(a)]);
  for (const w of [0, 0.4, 1, 2, Math.PI]) {
    const expected = (a * Math.cos(w) - a * a) / (1 - 2 * a * Math.cos(w) + a * a);
    assert.ok(close(system.groupDelay(w, region)!, expected), 'ω = ' + w);
  }
  assert.ok(close(system.groupDelay(0, region)!, 1));
  assert.ok(close(system.groupDelay(Math.PI, region)!, -1 / 3));
});

test('closed-form group delay agrees with a numerical derivative of the phase', () => {
  const cases = [
    causal('ct', [
      { re: -0.5, im: 2 },
      { re: -0.5, im: -2 },
    ]),
    causal('ct', [real(-0.4), real(-2.5)], [real(1.2)]),
    causal('dt', [
      { re: 0.5, im: 0.55 },
      { re: 0.5, im: -0.55 },
    ]),
    causal('dt', [real(0.8), real(-0.3)], [real(-0.5)]),
  ];
  const h = 1e-5;
  for (const { system, region } of cases)
    for (const w of [0.3, 0.9, 1.7, 2.6]) {
      let step = system.phase(w + h, region)! - system.phase(w - h, region)!;
      step -= 2 * Math.PI * Math.round(step / (2 * Math.PI));
      const numeric = -step / (2 * h);
      assert.ok(Math.abs(system.groupDelay(w, region)! - numeric) < 1e-5, system.domain + ' ω = ' + w);
    }
});

test('phase unwrapping removes 2π jumps and the sampled curves follow the ROC', () => {
  const wrapped = [3, 3.1, -3.1, -3.0, 3.05, 2.9].map((y, x) => ({ x, y }));
  const unwrapped = unwrapPhase(wrapped).map((p) => p.y);
  for (let i = 1; i < unwrapped.length; i++)
    assert.ok(Math.abs(unwrapped[i] - unwrapped[i - 1]) < Math.PI);
  assert.ok(close(unwrapped[2], -3.1 + 2 * Math.PI));
  assert.ok(Number.isNaN(unwrapPhase([{ x: 0, y: NaN }])[0].y));

  // A resonant pair sweeps the phase through −π without a visible jump.
  const { system, region } = causal('ct', [
    { re: -0.1, im: 2 },
    { re: -0.1, im: -2 },
  ]);
  const phase = sampleRationalPhase(system, region);
  assert.equal(phase.length, 301);
  assert.ok(phase[phase.length - 1].y < -3 && phase[phase.length - 1].y > -Math.PI - 1e-9);
  for (let i = 1; i < phase.length; i++) assert.ok(Math.abs(phase[i].y - phase[i - 1].y) < Math.PI);
  const delay = sampleRationalDelay(system, region);
  const peak = delay.reduce((best, p) => (p.y > best.y ? p : best));
  assert.ok(Math.abs(peak.x - 2) < 0.05, 'group delay peaks at the resonance');
  assert.ok(close(peak.y, 1 / 0.1, 0.02), 'peak delay ≈ 1/|σ| for a light resonance');

  const unstable = regionForSidedness(system, 'Left-sided');
  assert.deepEqual(sampleRationalPhase(system, unstable), []);
  assert.equal(system.groupDelay(1, unstable), null);
  const probe = rationalFrequencyProbe(system, region, 2 / 7);
  assert.ok(close(probe.delay!, system.groupDelay(2, region)!));
  assert.ok(close(probe.phase!, system.phase(2, region)!));
});

test('a zero on the boundary has no phase or delay at that frequency', () => {
  const { system, region } = causal('dt', [real(0.5), real(-0.2)], [real(-1)]);
  assert.equal(system.groupDelay(Math.PI, region), null);
  assert.equal(system.phase(Math.PI, region), null);
  assert.ok(Number.isFinite(system.groupDelay(Math.PI - 0.01, region)!));
});
