import assert from 'node:assert/strict';
import test from 'node:test';
import {
  analyze,
  equation,
  evaluate,
  paramSpecs,
  validateGraph,
} from '../src/lib/signal-engine/index.ts';
import type { Domain, Params } from '../src/lib/signal-engine/types.ts';
import {
  createSource,
  exportJSON,
  initialExperiment,
  parseExperiment,
  updateParams,
} from '../src/lib/workspace/index.ts';
import { signalGuide } from '../src/lib/curriculum/signal-guide.ts';

const close = (actual: number, expected: number, tolerance = 1e-9) =>
  assert.ok(Math.abs(actual - expected) <= tolerance, `Expected ${actual} ≈ ${expected}`);
function build(params: Params, domain: Domain = 'ct') {
  const exp = createSource(initialExperiment(), 'quadChirp', domain);
  return updateParams(exp, exp.selected!, params);
}

test('the quadratic chirp has phase 2π(f₀t + kt³/3), so its instantaneous frequency is f₀ + kt²', () => {
  const exp = build({ amplitude: 2, frequency: 50, rate: 100, phase: 90 });
  const x = (t: number) => evaluate(exp.nodes, exp.selected!, t);
  for (const t of [0, 0.3, 1.1, 1.9])
    close(x(t), 2 * Math.cos(2 * Math.PI * (50 * t + (100 * t ** 3) / 3)));
  // Measure the frequency from zero crossings around t = 1.5 s: f₀ + k·1.5² = 275 Hz.
  let crossings = 0;
  const step = 1e-5,
    from = 1.49,
    to = 1.51;
  for (let t = from; t < to; t += step) if (Math.sign(x(t)) !== Math.sign(x(t + step))) crossings++;
  close(crossings / 2 / (to - from), 275, 30);
  assert.match(equation(exp.nodes, exp.selected!), /= 2 · sin\(2π\(50 · t \+ 100t³\/3\) \+ 90π\/180\)$/);
});

test('the quadratic chirp is noncausal and a power signal in CT, and periodic only with zero curvature', () => {
  const sweep = build({ frequency: 3, rate: 2 });
  const a = analyze(sweep.nodes, sweep.selected!, -1, 1);
  assert.equal(a.classification, 'Real · power signal');
  assert.equal(a.causality, 'Noncausal');
  assert.equal(a.period, 'Aperiodic');
  const flat = build({ frequency: 4, rate: 0 });
  assert.match(analyze(flat.nodes, flat.selected!, -1, 1).period, /T = 0\.25 s/);
  const discrete = build({ frequency: 0.05, rate: 0.0002 }, 'dt');
  validateGraph(discrete.nodes);
  close(evaluate(discrete.nodes, discrete.selected!, 10), Math.sin(2 * Math.PI * (0.5 + 0.2 / 3)));
});

test('a quadratic chirp survives a JSON round trip and has its guide and controls', () => {
  const exp = build({ amplitude: 0.8, frequency: 20, rate: -3.5, phase: -45 });
  const back = parseExperiment(exportJSON(exp));
  assert.deepEqual(back.nodes, exp.nodes);
  for (const t of [-0.7, 0.2, 1.3])
    close(evaluate(back.nodes, back.selected!, t), evaluate(exp.nodes, exp.selected!, t));
  assert.equal(signalGuide.quadChirp.family, 'Oscillators');
  assert.deepEqual(
    paramSpecs('quadChirp', 'ct').map((s) => s.key),
    ['amplitude', 'frequency', 'rate', 'phase'],
  );
  assert.throws(() => parseExperiment(exportJSON(exp).replace('"rate": -3.5', '"rate": "fast"')));
});
