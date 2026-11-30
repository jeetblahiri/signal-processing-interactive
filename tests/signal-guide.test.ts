import test from 'node:test';
import assert from 'node:assert/strict';
import { families, readingFor, signalGuide } from '../src/lib/curriculum/signal-guide.ts';
import { defaultParams, generators } from '../src/lib/signal-engine/generators.ts';
import type { Domain, Generator, Params, SignalNode } from '../src/lib/signal-engine/types.ts';

function reading(generator: Generator, domain: Domain, params: Params = {}) {
  const node: SignalNode = {
    id: 's1',
    name: 'Test',
    symbol: 'x₁',
    color: '#ffffff',
    domain,
    visible: true,
    expression: {
      kind: 'source',
      generator,
      params: { ...defaultParams(generator, domain), ...params },
    },
  };
  return readingFor(node);
}

test('signal readings report the signed phase, CT period, sample-to-sample phase step and constant aliases', () => {
  const ct = reading('sine', 'ct', { frequency: 4, phase: -90, amplitude: 2 });
  assert.match(ct, /0\.25 s/);
  assert.match(ct, /−90°/);
  assert.match(ct, /value at t = 0 is −2/);
  assert.match(reading('sine', 'ct', { phase: 30 }), /\+30°/);
  assert.match(reading('cosine', 'ct', { frequency: 0, phase: 180, amplitude: -2 }), /stays at 2/);
  assert.match(reading('sine', 'dt', { frequency: 0.75 }), /−90° per sample/);
  assert.match(reading('sine', 'dt', { frequency: 1, phase: -90 }), /stays at −1/);
  assert.match(reading('cosine', 'dt', { frequency: 0.5, phase: 90 }), /zero at every integer index/);
});

test('duty and beat readouts use actual discrete levels and resolved component frequencies', () => {
  assert.match(
    reading('squareWave', 'dt', { period: 3, duty: 0.5, amplitude: -2 }),
    /2 samples at −2 and 1 at 2/,
  );
  assert.match(
    reading('squareWave', 'dt', { period: 3, duty: 0.9, amplitude: -2 }),
    /All 3 samples per cycle equal −2/,
  );
  assert.match(
    reading('pulseTrain', 'ct', { period: 4, duty: 0.25 }),
    /1 s at 1 and the remaining 3 s at 0/,
  );
  assert.match(reading('twoTone', 'ct', { frequency: 4, frequency2: 4.5 }), /beat spacing is 2 s/);
  assert.match(
    reading('twoTone', 'dt', { frequency: 0.125, frequency2: 0.75 }),
    /nominal beat spacing is 8 sample intervals/,
  );
  assert.match(reading('twoTone', 'dt', { frequency: 0.2, frequency2: 0.8 }), /sum to zero/);
  assert.match(
    reading('twoTone', 'ct', { amplitude: 0, frequency2: 4, amplitude2: 2 }),
    /one 4 Hz tone of amplitude 2/,
  );
});

test('parameter readings expose ringdown scales, sampled envelopes and zero extension at large indices', () => {
  assert.match(reading('dampedSine', 'ct', { decay: 4 }), /factor of e over 0.25 s/);
  assert.match(reading('dampedSine', 'ct', { decay: 0 }), /Zero decay keeps/);
  assert.match(
    reading('wavePacket', 'ct', { sigma: 0.5, center: 1, amplitude: -2 }),
    /falls from 2 to 1\.2131 at t = 1\.5/,
  );
  assert.match(reading('wavePacket', 'dt', { frequency: 0.5, phase: 90 }), /carrier is zero/);
  assert.match(reading('hamming', 'dt', { start: 1000001, length: 5 }), /1000001 through 1000005/);
  assert.match(reading('hann', 'dt', { length: 2 }), /Both samples.*zero/);
  const seq = reading('sequence', 'dt', { start: -2, values: [5, 3, 8, 1] });
  assert.match(seq, /n = −2 \(5\) through 1 \(1\)/);
  assert.match(seq, /Outside those indices the sequence is zero/);
});

test('every source has a numerical reading and keeps its catalog family and description', () => {
  for (const generator of generators) {
    assert.ok(families.includes(signalGuide[generator].family));
    assert.ok(signalGuide[generator].aliases.length);
    for (const domain of ['ct', 'dt'] as const) {
      if (domain === 'ct' && generator === 'sequence') continue;
      const text = reading(generator, domain);
      assert.match(text, /\d/);
      assert.doesNotMatch(text, /undefined|NaN/);
      assert.notEqual(text, signalGuide[generator].description);
    }
  }
});
