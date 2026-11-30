import assert from 'node:assert/strict';
import test from 'node:test';
import { compile } from '../src/lib/signal-engine/graph.ts';
import type { SignalNode } from '../src/lib/signal-engine/types.ts';
import {
  defaultSamplingSettings,
  gradeSamplingPrediction,
  samplingLab,
  validateSamplingSettings,
  type SamplingSettings,
} from '../src/lib/transforms/sampling-lab.ts';

function lab(settings: Partial<SamplingSettings> = {}, nodes: SignalNode[] = []) {
  return samplingLab(nodes, { ...defaultSamplingSettings, ...settings });
}

function node(id: string, expression: SignalNode['expression']): SignalNode {
  return { id, name: id, symbol: id, color: '#7799bb', visible: true, domain: 'ct', expression };
}

function close(actual: number, expected: number, epsilon = 1e-10) {
  assert.ok(Math.abs(actual - expected) <= epsilon, `${actual} versus ${expected}`);
}

test('an undersampled 7 Hz cosine yields an observable 1 Hz line and a different analog reconstruction', () => {
  const r = lab();
  assert.equal(r.analogHz, 7);
  assert.equal(r.signedFoldedHz, -1);
  assert.equal(r.foldedHz, 1);
  assert.deepEqual(r.prediction, { kind: 'tone', frequency: 1 });
  assert.equal(r.peakHz, 1);
  assert.equal(r.nyquist, 4);
  assert.equal(r.samplePeriod, 1 / 8);
  assert.equal(r.sampleCount, 8);
  assert.equal(r.stems.length, 9);
  assert.equal(r.spectrum.length, 5);
  r.spectrum.forEach(({ x, y }, k) => {
    assert.equal(x, k);
    close(y, k === 1 ? 1 : 0);
  });
  const low = lab({ frequency: 1 });
  r.stems.forEach((p, i) => close(p.y, low.stems[i].y));
  r.reconstructed.forEach((p, i) => close(p.y, low.reconstructed[i].y));
  assert.ok(r.rmse > 0.8);
  assert.ok(low.rmse < 0.04);
});

test('one-sided folding follows a single observed tone across no alias, reflection and multiple folds', () => {
  for (const [frequency, rate, expected, signed] of [
    [3, 16, 3, 3],
    [19, 8, 3, 3],
    [23.5, 8, 0.5, -0.5],
    [2.5, 2.5, 0, 0],
  ]) {
    const r = lab({ frequency, rate, duration: 2, phase: -38 });
    assert.equal(r.signedFoldedHz, signed);
    assert.ok(r.foldMultiple !== null && Number.isSafeInteger(r.foldMultiple));
    close(frequency - r.foldMultiple * rate, signed);
    assert.deepEqual(r.prediction, { kind: 'tone', frequency: expected });
    for (const { x, y } of r.stems) close(y, Math.cos(2 * Math.PI * (frequency * x - 38 / 360)));
  }
});

test('the half-open FFT record excludes an aligned endpoint and includes all samples in a fractional window', () => {
  for (const [rate, duration, count, dots] of [
    [8, 1, 8, 9],
    [7.5, 1, 8, 8],
    [2.5, 1.2, 3, 4],
    [2, 0.5, 1, 2],
  ]) {
    const r = lab({ rate, duration, frequency: 0, method: 'linear' });
    assert.equal(r.sampleCount, count);
    assert.equal(r.stems.length, dots);
    assert.deepEqual(
      r.stems.map(({ x }) => x),
      Array.from({ length: dots }, (_, n) => n / rate),
    );
    assert.ok(r.stems[count - 1].x < duration);
    assert.equal(r.fftSize, 2 ** Math.ceil(Math.log2(count)));
    assert.equal(r.binSpacing, rate / r.fftSize);
    assert.equal(r.spectrum[0].y, 1);
    assert.ok(r.spectrum.every((p) => Number.isFinite(p.y)));
    close(r.rmse, 0);
  }
});

test('DC and Nyquist bins have unit amplitude at cosine phase zero and disappear in quadrature', () => {
  for (const frequency of [0, 4, 8, 12]) {
    for (const phase of [0, 60, 90, -90, 180]) {
      const r = lab({ frequency, phase });
      const bin = frequency % 8 === 0 ? 0 : 4;
      const magn = Math.abs(Math.cos((phase * Math.PI) / 180));
      if (Math.abs(phase) === 90) {
        assert.deepEqual(r.prediction, { kind: 'silent', frequency: null });
        assert.equal(r.peakHz, null);
        assert.ok(r.stems.every((p) => p.y === 0));
      } else {
        assert.equal(r.peakHz, bin);
        assert.deepEqual(r.prediction, { kind: 'tone', frequency: bin });
      }
      r.spectrum.forEach(({ x, y }) => close(y, x === bin ? magn : 0));
    }
  }
});

test('shifted, reversed and amplified graph tones retain phase and offset at sampling instants', () => {
  const nodes = [
    node('s', { kind: 'source', generator: 'sine', params: { amplitude: 1, frequency: 11, phase: 31 } }),
    node('shift', { kind: 'unary', op: 'shift', input: 's', value: 0.025 }),
    node('rev', { kind: 'unary', op: 'reverse', input: 'shift', value: 0 }),
    node('gain', { kind: 'unary', op: 'gain', input: 'rev', value: -2.2 }),
    node('dc', { kind: 'unary', op: 'offset', input: 'gain', value: 5 }),
  ];
  const r = lab({ source: 'signal:dc', rate: 8 }, nodes),
    original = compile(nodes, 'dc');
  assert.equal(r.analogHz, 11);
  assert.equal(r.foldedHz, 3);
  assert.deepEqual(r.prediction, { kind: 'tone', frequency: 3 });
  assert.equal(r.peakHz, 0);
  for (const p of r.stems) close(p.y, original(p.x));
  close(r.spectrum[0].y, 5);
  close(r.spectrum[3].y, 2.2);
});

test('a graph with a phase-null Nyquist component and a DC offset produces an observable DC line', () => {
  const nodes = [
    node('s', { kind: 'source', generator: 'sine', params: { amplitude: 3, frequency: 4, phase: 0 } }),
    node('b', { kind: 'unary', op: 'offset', input: 's', value: -2 }),
  ];
  const r = lab({ source: 'signal:b' }, nodes);
  assert.equal(r.foldedHz, 4);
  assert.deepEqual(r.prediction, { kind: 'tone', frequency: 0 });
  assert.equal(r.peakHz, 0);
  close(r.spectrum[0].y, 2);
});

test('two-tone graphs use the strongest measured one-sided bin; equal amplitudes select the lower frequency', () => {
  const a = node('a', {
    kind: 'source',
    generator: 'cosine',
    params: { amplitude: 1, frequency: 2, phase: 30 },
  });
  for (const [amplitude, expected] of [
    [1, 1],
    [0.1, 2],
  ]) {
    const b = node('b', {
      kind: 'source',
      generator: 'cosine',
      params: { amplitude, frequency: 7, phase: -69 },
    });
    const sum = node('sum', { kind: 'binary', op: 'add', left: 'a', right: 'b' });
    const r = lab({ source: 'signal:sum' }, [a, b, sum]);
    assert.equal(r.analogHz, null);
    assert.equal(r.foldMultiple, null);
    assert.equal(r.foldedHz, null);
    assert.deepEqual(r.prediction, { kind: 'peak', frequency: expected });
    close(r.spectrum[1].y, amplitude);
    close(r.spectrum[2].y, 1);
  }
  const diff = node('diff', { kind: 'binary', op: 'subtract', left: 'a', right: 'a' });
  assert.deepEqual(lab({ source: 'signal:diff' }, [a, diff]).prediction, {
    kind: 'silent',
    frequency: null,
  });
});

test('the finite rectangular spectrum shows leakage and uses actual record length for normalization', () => {
  const r = lab({ frequency: 6.7, rate: 8, duration: 1.22, phase: 17 });
  const samples = r.stems.slice(0, r.sampleCount);
  assert.equal(r.sampleCount, 10);
  assert.equal(r.fftSize, 16);
  close(r.foldedHz!, 1.3);
  assert.notEqual(r.foldedHz, r.peakHz);
  assert.ok(r.spectrum.filter((p) => p.y > 0.05).length > 2);
  for (const [k, { x, y }] of r.spectrum.entries()) {
    let re = 0,
      im = 0;
    samples.forEach((p, n) => {
      const a = (-2 * Math.PI * k * n) / r.fftSize;
      re += p.y * Math.cos(a);
      im += p.y * Math.sin(a);
    });
    const gain = k === 0 || k === r.fftSize / 2 ? 1 : 2;
    close(y, (gain * Math.hypot(re, im)) / samples.length);
    close(x, (k * 8) / r.fftSize);
  }
});

test('all three reconstructions hit actual fractional-rate sample times, and hold draws vertical jumps', () => {
  const methods = ['sinc', 'linear', 'hold'] as const;
  for (const method of methods) {
    const r = lab({ rate: 9.7, duration: 1.13, frequency: 2.25, phase: 21, method });
    for (const [n, p] of r.stems.entries()) {
      const points = r.reconstructed.filter((q) => q.x === p.x);
      assert.equal(points.at(-1)!.y, p.y);
      if (method === 'hold' && n > 0) assert.equal(points[0].y, r.stems[n - 1].y);
    }
    assert.ok(Number.isFinite(r.rmse));
    const [p] = r.reconstructed.filter((q) => q.x > 0 && q.x < r.stems[1].x);
    if (method === 'hold') assert.equal(p.y, r.stems[0].y);
    if (method === 'linear') close(p.y, r.stems[0].y + (r.stems[1].y - r.stems[0].y) * p.x * 9.7);
    const atStart = r.error.find((e) => e.x === 0)!;
    close(atStart.y, r.stems[0].y - r.original[0].y);
  }
});

test('a finite sinc contribution has the selected height, misses all other sample instants, and respects radius', () => {
  const r = lab({ radius: 2, frequency: 1, rate: 8 });
  const term = r.contribution(1);
  for (const [index, dot] of r.stems.entries())
    close(term.find((p) => p.x === dot.x)!.y, index === 1 ? dot.y : 0);
  assert.ok(term.every(({ x, y }) => Math.abs(8 * x - 1) <= 2 || y === 0));
  const five = lab({ radius: 5, frequency: 1 });
  assert.notDeepEqual(five.reconstructed, r.reconstructed);
  assert.deepEqual(r.contribution(-2), []);
});

test('grading distinguishes blank, wrong, DC, and a recording with no line', () => {
  const tone = lab(),
    dc = lab({ frequency: 8 }),
    silent = lab({ frequency: 4, phase: 90 });
  for (const [target, guess, grade] of [
    [tone, '', 'invalid'],
    [tone, '1 Hz', 'invalid'],
    [tone, '-1', 'invalid'],
    [tone, '7', 'wrong'],
    [lab({ frequency: 4 }), '4.01', 'wrong'],
    [tone, '1.003', 'correct'],
    [tone, '1.02', 'wrong'],
    [tone, '1e0', 'correct'],
    [dc, '0', 'correct'],
    [dc, 'none', 'wrong'],
    [silent, '0', 'wrong'],
    [silent, ' None ', 'correct'],
  ] as const)
    assert.equal(gradeSamplingPrediction(target, guess), grade);
});

test('only supported measurements and bounded, syntactically complete controls are accepted', () => {
  for (const changes of [
    { radius: 32 },
    { source: 'signal:' + 'x'.repeat(96) },
    { frequency: 24, phase: -180, rate: 48, duration: 4 },
    { rate: 2.59 },
  ]) {
    assert.equal(validateSamplingSettings({ ...defaultSamplingSettings, ...changes }), true);
  }
  for (const changes of [
    { radius: 32.1 },
    { radius: 3.5 },
    { source: 'signal:' },
    { source: 'signal:' + 'x'.repeat(97) },
    { source: 'sequence' },
    { duration: Infinity },
    { rate: 1 },
    { phase: 181 },
    { frequency: -1 },
    { extra: true },
  ]) {
    assert.equal(validateSamplingSettings({ ...defaultSamplingSettings, ...changes }), false);
  }
  assert.equal(validateSamplingSettings({}), false);
  assert.throws(() => lab({ source: 'signal:missing' }), /continuous-time/);
  const dt = {
    ...node('dc', { kind: 'source', generator: 'constant', params: { amplitude: 1 } }),
    domain: 'dt' as const,
  };
  assert.throws(() => lab({ source: 'signal:dc' }, [dt]), /continuous-time/);
  const invalid = node('bad', { kind: 'source', generator: 'constant', params: { amplitude: NaN } });
  assert.throws(() => lab({ source: 'signal:bad' }, [invalid]), /numerical range/);
});

test('decimal controls preserve DC and Nyquist phase nulls through multiple folds without silencing a slow tone', () => {
  for (const frequency of [6.6, 13.2]) {
    const silent = lab({ frequency, rate: 4.4, phase: 90 });
    assert.equal(silent.foldedHz, frequency === 6.6 ? 2.2 : 0);
    assert.equal(silent.prediction.kind, 'silent');
  }
  const slow = lab({ frequency: 1e-12, rate: 48 });
  assert.equal(slow.foldedHz, 1e-12);
});

test('a zero-order hold exactly reproduces a source step at a sampling instant, including the plotted jump error', () => {
  const step = node('step', {
    kind: 'source',
    generator: 'step',
    params: { amplitude: 2, center: 0.5 },
  });
  const r = lab({ source: 'signal:step', method: 'hold' }, [step]);
  assert.equal(r.rmse, 0);
  assert.ok(r.error.every((p) => p.y === 0));
  assert.deepEqual(
    r.reconstructed.filter((p) => p.x === 0.5).map((p) => p.y),
    [0, 2],
  );
});
