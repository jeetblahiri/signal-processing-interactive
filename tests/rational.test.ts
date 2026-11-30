import test from 'node:test';
import assert from 'node:assert/strict';
import {
  rationalSystem,
  denominatorRoots,
  real,
  type Complex,
  type Region,
} from '../src/lib/transforms/rational.ts';
import {
  initialRationalSettings,
  rationalFrequencyProbe,
  regionForSidedness,
  sampleRationalResponse,
  systemFromSettings,
} from '../src/lib/transforms/rational-experiment.ts';
const close = (a: number, b: number, tolerance = 1e-10) =>
  assert.ok(Math.abs(a - b) < tolerance, `Expected ${a} ≈ ${b}`);
const z = (re: number, im: number): Complex => ({ re, im });
const side = (r: { regions: Region[] }, name: Region['sided']) =>
  r.regions.find((x) => x.sided === name)!;

test('same Laplace expression supports causal and left-sided inverse transforms and different Fourier convergence', () => {
  const s = rationalSystem({ domain: 'ct', poles: [real(-1)], zeros: [] });
  const right = side(s, 'Right-sided'),
    left = side(s, 'Left-sided');
  assert.equal(right.stable, true);
  assert.equal(left.stable, false);
  close(s.impulse(1, right), Math.exp(-1));
  close(s.impulse(-1, right), 0);
  close(s.impulse(-1, left), -Math.exp(1));
  close(s.impulse(1, left), 0);
  const f = s.frequency(1, right)!;
  close(f.re, 0.5);
  close(f.im, -0.5);
  assert.equal(s.frequency(1, left), null);
  assert.equal(s.at(real(-1)), null);
});

test('two-sided Laplace inverse with poles at ±1 is stable in the strip straddling zero', () => {
  // 1/(s²−1) = 1/2/(s−1) − 1/2/(s+1).
  const s = rationalSystem({ domain: 'ct', poles: [real(-1), real(1)], zeros: [] });
  const strip = side(s, 'Two-sided');
  assert.equal(strip.stable, true);
  assert.equal(strip.causal, false);
  for (const t of [-2, -1, 0, 1, 2]) close(s.impulse(t, strip), -0.5 * Math.exp(-Math.abs(t)));
  close(s.frequency(0, strip)!.re, -1);
  assert.equal(s.regions.filter((r) => r.stable).length, 1);
});

test('Laplace conjugate-pair and repeated-pole inverses agree with analytic modes', () => {
  const s = rationalSystem({ domain: 'ct', poles: [z(-0.5, 2), z(-0.5, -2)], zeros: [] });
  const r = side(s, 'Right-sided');
  assert.equal(s.regions.length, 2);
  for (const t of [0.15, 0.6, 1, 3]) close(s.impulse(t, r), (Math.exp(-t / 2) * Math.sin(2 * t)) / 2);
  const repeated = rationalSystem({ domain: 'ct', poles: [real(-1), real(-1)], zeros: [real(-3)] });
  const rr = side(repeated, 'Right-sided'),
    lr = side(repeated, 'Left-sided');
  close(repeated.impulse(2, rr), Math.exp(-2) * (1 + 4));
  close(repeated.impulse(-2, lr), -Math.exp(2) * (1 - 4));
});

test('discrete transform uses a zero at the origin, correct time origin, and includes the direct term', () => {
  const s = rationalSystem({ domain: 'dt', poles: [real(0.5)], zeros: [] });
  assert.deepEqual(s.zeros, [real(0)]);
  const right = side(s, 'Right-sided'),
    left = side(s, 'Left-sided');
  for (const n of [-2, -1, 0, 1, 2]) {
    close(s.impulse(n, right), n < 0 ? 0 : 0.5 ** n);
    close(s.impulse(n, left), n < 0 ? -(0.5 ** n) : 0);
  }
  assert.ok(Number.isNaN(s.impulse(0.5, right)));
  close(s.frequency(0, right)!.re, 2);
  close(s.frequency(Math.PI, right)!.re, 2 / 3);
});

test('stable DT annulus gives a bilateral sequence whose summed DTFT matches rational evaluation', () => {
  const s = rationalSystem({ domain: 'dt', poles: [real(0.45), real(1.8)], zeros: [real(-0.25)] });
  const annulus = side(s, 'Two-sided');
  assert.equal(annulus.stable, true);
  assert.equal(annulus.causal, false);
  for (const w of [0, 0.2, 1, 2, Math.PI]) {
    let re = 0,
      im = 0;
    for (let n = -100; n <= 100; n++) {
      const h = s.impulse(n, annulus);
      re += h * Math.cos(w * n);
      im -= h * Math.sin(w * n);
    }
    const f = s.frequency(w, annulus)!;
    close(f.re, re);
    close(f.im, im);
  }
});

test('DT repeated and conjugate poles reproduce an independent bilateral transform sum', () => {
  for (const poles of [
    [real(0.55), real(0.55)],
    [z(0.5, 0.55), z(0.5, -0.55)],
    [real(-0.55), real(0.55)],
  ]) {
    const s = rationalSystem({ domain: 'dt', poles, zeros: [real(0.2)] });
    const r = side(s, 'Right-sided');
    assert.equal(r.stable, true);
    close(s.impulse(0, r), 1);
    for (const n of [2, 3, 4, 5, 6]) {
      // Polynomial denominator has coefficients 1, −(p1+p2), p1*p2.
      const sum = poles[0].re + poles[1].re,
        product = poles[0].re * poles[1].re - poles[0].im * poles[1].im;
      close(s.impulse(n, r), sum * s.impulse(n - 1, r) - product * s.impulse(n - 2, r));
    }
    const left = side(s, 'Left-sided');
    const at = real(0.25);
    let bilateral = 0;
    for (let n = -160; n <= 0; n++) bilateral += s.impulse(n, left) * at.re ** -n;
    close(bilateral, s.at(at)!.re);
  }
});

test('cancellation and repeated zero poles are handled before ROC and stability classification', () => {
  const cancelled = rationalSystem({ domain: 'dt', poles: [real(1.3), real(0.5)], zeros: [real(1.3)] });
  const region = side(cancelled, 'Right-sided');
  assert.equal(region.stable, true);
  assert.equal(cancelled.cancelled.length, 1);
  close(cancelled.at(real(1.3))!.re, 1.3 / 0.8);
  const delay = rationalSystem({ domain: 'dt', poles: [real(0), real(0)], zeros: [real(0.7)] });
  assert.equal(delay.regions.length, 1);
  const r = delay.regions[0];
  for (const n of [-1, 0, 1, 2]) close(delay.impulse(n, r), n === 0 ? 1 : n === 1 ? -0.7 : 0);
  close(delay.frequency(0, r)!.re, 0.3);
  const identity = rationalSystem({ domain: 'dt', poles: [real(0)], zeros: [] });
  assert.equal(identity.regions[0].sided, 'Memoryless');
  close(identity.impulse(0, identity.regions[0]), 1);
  const ring = rationalSystem({ domain: 'dt', poles: [real(1)], zeros: [] });
  assert.ok(ring.regions.every((x) => !x.stable));
});

test('rational model rejects nonreal coefficient roots, unsupported order, zero gain, and nonfinite parameters', () => {
  for (const spec of [
    { poles: [z(1, 1)], zeros: [] },
    { poles: [], zeros: [] },
    { poles: [real(0)], zeros: [real(1)] },
    { poles: [real(1)], zeros: [], gain: 0 },
    { poles: [real(Infinity)], zeros: [] },
  ]) {
    assert.throws(() => rationalSystem({ domain: 'ct', ...spec }));
  }
});

test('denominator coefficient edits reconstruct real, repeated, and conjugate roots', () => {
  for (const [a, b] of [
    [2, 1],
    [1, 1],
    [-1.5, 0.5],
    [0, -1],
    [0, 0],
  ]) {
    const poles = denominatorRoots(a, b);
    const model = rationalSystem({ domain: 'ct', poles, zeros: [] });
    close(model.coefficients[1], a);
    close(model.coefficients[2], b);
  }
  const system = rationalSystem({ domain: 'dt', poles: denominatorRoots(-1, 0.5), zeros: [real(0.3)] });
  assert.equal(system.dynamics, 'y[n] − y[n−1] + 0.5 y[n−2] = x[n] − 0.3 x[n−1]');
  close(system.pair!.radius, Math.sqrt(0.5));
});

test('standalone rational experiment samples integer-time impulses and continuous frequency, with a gated probe', () => {
  const settings = { ...initialRationalSettings('dt'), first: 0.5 };
  const dt = systemFromSettings('dt', settings);
  const r = regionForSidedness(dt, 'Right-sided');
  const impulse = sampleRationalResponse(dt, r, 'time');
  assert.deepEqual(
    impulse.map((p) => p.x),
    Array.from({ length: 17 }, (_, i) => i - 8),
  );
  close(impulse[8].y, 1);
  close(impulse[9].y, 0.5);
  const frequency = sampleRationalResponse(dt, r, 'frequency');
  assert.equal(frequency.length, 301);
  close(frequency[0].y, 2);
  close(frequency.at(-1)!.x, Math.PI);
  close(frequency.at(-1)!.y, 2 / 3);
  const probe = rationalFrequencyProbe(dt, r, 0.5);
  close(probe.omega, Math.PI / 2);
  close(probe.value!.re, 0.8);
  close(probe.value!.im, -0.4);
  close(probe.magnitude!, Math.sqrt(0.8));
  const left = regionForSidedness(dt, 'Left-sided');
  assert.deepEqual(sampleRationalResponse(dt, left, 'frequency'), []);
  assert.equal(rationalFrequencyProbe(dt, left, 0).value, null);
  assert.throws(() => rationalFrequencyProbe(dt, left, NaN));
  const ct = systemFromSettings('ct', initialRationalSettings('ct'));
  const causal = regionForSidedness(ct, 'Two-sided'); // A one-pole model has no mixed branch.
  assert.equal(causal.sided, 'Right-sided');
  const ctSamples = sampleRationalResponse(ct, causal, 'time');
  close(ctSamples[0].x, -3);
  close(ctSamples.at(-1)!.y, Math.exp(-3));
  close(ctSamples[150].y, 1);
});
