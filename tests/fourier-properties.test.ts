import test from 'node:test';
import assert from 'node:assert/strict';
import { propertyExperiment } from '../src/lib/transforms/properties.ts';
import type { FourierLaw } from '../src/lib/transforms/properties.ts';
import { magnitude } from '../src/lib/transforms/spectral.ts';

test('CT transform property measurements match signed, normalized continuous identities', () => {
  for (const law of [
    'linearity',
    'delay',
    'scaling',
    'modulation',
    'reversal',
    'conjugation',
    'derivative',
    'integral',
    'convolution',
    'product',
  ] as FourierLaw[]) {
    const control = law === 'scaling' ? -0.5 : law === 'delay' ? -1.25 : 1.5;
    const data = propertyExperiment('ct', law, control, 12);
    assert.ok(data.maxError < 0.001, law + ' residual ' + data.maxError);
    assert.equal(data.observed.length, data.predicted.length);
  }
});

test('shift phase uses the negative exponential and leaves complex spectral magnitude unchanged', () => {
  const base = propertyExperiment('ct', 'delay', 0),
    shifted = propertyExperiment('ct', 'delay', 0.5);
  const k = 94,
    omega = base.observed[k].x,
    w = -omega * 0.5,
    c = base.observed[k],
    d = shifted.observed[k];
  assert.ok(Math.abs(d.re - (c.re * Math.cos(w) - c.im * Math.sin(w))) < 0.00001);
  assert.ok(Math.abs(d.im - (c.re * Math.sin(w) + c.im * Math.cos(w))) < 0.00001);
  assert.ok(Math.abs(magnitude(c) - magnitude(d)) < 0.00001);
});

test('continuous duality retains the 2π factor at zero frequency under time truncation', () => {
  const data = propertyExperiment('ct', 'duality', 1, 20),
    i = 80;
  assert.ok(Math.abs(data.predicted[i].re - 2 * Math.PI) < 1e-10);
  assert.ok(Math.abs(data.predicted[i].im - Math.PI / 2) < 1e-10);
  assert.ok(data.maxError < 0.07 && data.maxError > 0.001);
});

test('DTFT property identities agree, including aliased decimation copies and complex conjugation', () => {
  for (const law of [
    'linearity',
    'delay',
    'scaling',
    'expansion',
    'modulation',
    'reversal',
    'conjugation',
    'derivative',
    'integral',
    'convolution',
    'product',
    'periodicity',
  ] as FourierLaw[]) {
    const control = law === 'delay' ? -3 : law === 'scaling' || law === 'expansion' ? 3 : 0.75;
    const data = propertyExperiment('dt', law, control);
    assert.ok(data.maxError < 1e-10, law + ' residual ' + data.maxError);
  }
  assert.throws(() => propertyExperiment('dt', 'delay', 0.2));
  assert.throws(() => propertyExperiment('dt', 'scaling', 1.5));
});

test('Parseval checks absolute complex energy and frequency-band truncation', () => {
  const dt = propertyExperiment('dt', 'parseval', 1),
    narrow = propertyExperiment('ct', 'parseval', 1, 4),
    wide = propertyExperiment('ct', 'parseval', 1, 24);
  const r = [0.25, 0.75, 1, -0.4, 0.2],
    i = [0.1, -0.3, 0.25, 0.5, 0],
    e = r.reduce((s, v, k) => s + v * v + i[k] * i[k], 0);
  assert.ok(Math.abs(dt.frequencyEnergy - e) < 1e-10 && Math.abs(dt.timeEnergy - e) < 1e-10);
  assert.ok(Math.abs(wide.timeEnergy - 5 / 6) < 1e-5);
  assert.ok(wide.frequencyEnergy > narrow.frequencyEnergy);
  assert.ok(Math.abs(wide.frequencyEnergy - wide.timeEnergy) < 0.0001);
});
