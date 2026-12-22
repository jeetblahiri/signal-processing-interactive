import test from 'node:test';
import assert from 'node:assert/strict';
import {
  challengeParams,
  challengeSources,
  closeChallenge,
  concealChallenge,
  createChallenge,
  gradeChallenge,
  openChallenge,
  overlayPrediction,
  predictionError,
  submitChallenge,
} from '../src/lib/workspace/challenge.ts';
import {
  applyUnary,
  createSource,
  decodeShare,
  encodeShare,
  exportJSON,
  initialExperiment,
  parseExperiment,
  selectSignal,
  updateParams,
  validateExperiment,
} from '../src/lib/workspace/index.ts';
import { generators } from '../src/lib/signal-engine/generators.ts';
import type { Domain, Experiment, Generator, Params } from '../src/lib/signal-engine/types.ts';

function make(generator: Generator, domain: Domain, params: Params = {}): Experiment {
  const base = { ...initialExperiment(), nodes: [], selected: null, domain };
  const exp = createSource(base, generator, domain);
  return updateParams(exp, exp.selected!, params);
}
const ask = (exp: Experiment, hidden: string[], tolerance = 0.05) =>
  createChallenge(exp, { target: exp.selected!, hidden, prompt: 'What are the values?', tolerance });
const verdict = (exp: Experiment, answers: Record<string, number>) =>
  Object.fromEntries(gradeChallenge(submitChallenge(exp, answers)).map((r) => [r.key, r.correct]));

test('a challenge hides the name, keeps the answer valid and survives the link', async () => {
  const exp = make('sine', 'ct', { frequency: 3, phase: 40 });
  const c = ask(exp, ['frequency', 'amplitude']);
  assert.equal(c.nodes[0].name, 'Mystery signal');
  assert.deepEqual(c.instruments!.challenge!.hidden, ['amplitude', 'frequency'], 'slider order');
  assert.ok(openChallenge(c));
  const back = await decodeShare(await encodeShare({ kind: 'studio', experiment: c }));
  assert.deepEqual(back.experiment!.instruments!.challenge, c.instruments!.challenge);
  const done = submitChallenge(c, { frequency: 3.1, amplitude: 1 });
  assert.equal(done.nodes[0].name, 'Sine', 'the name returns');
  assert.equal(openChallenge(done), undefined);
  assert.deepEqual(parseExperiment(exportJSON(done)).instruments!.challenge!.answers, {
    frequency: 3.1,
    amplitude: 1,
  });
  assert.equal(closeChallenge(done).instruments!.challenge, undefined);
  assert.throws(() => closeChallenge(c), /first/);
});

test('tolerance is relative, with one slider step as the least margin', () => {
  const c = ask(make('sine', 'ct', { frequency: 4 }), ['frequency']);
  assert.deepEqual(verdict(c, { frequency: 4.2 }), { frequency: true });
  assert.deepEqual(verdict(c, { frequency: 4.21 }), { frequency: false });
  const zero = ask(make('gaussian', 'ct', { center: 0 }), ['center']);
  assert.deepEqual(verdict(zero, { center: 0.01 }), { center: true });
  assert.deepEqual(verdict(zero, { center: 0.02 }), { center: false });
});

test('phase wraps, and flipping the sign of A with φ + 180° is the same sinusoid', () => {
  const c = ask(make('sine', 'ct', { frequency: 2, phase: 175 }), ['phase']);
  assert.equal(verdict(c, { phase: -178 }).phase, true);
  assert.equal(verdict(c, { phase: -5 }).phase, false, 'A is visible, so the sign is known');
  const both = ask(make('sine', 'ct', { frequency: 2, phase: 175 }), ['phase', 'amplitude']);
  assert.deepEqual(verdict(both, { phase: -5, amplitude: -1 }), { amplitude: true, phase: true });
  assert.deepEqual(verdict(both, { phase: -5, amplitude: 1 }), { amplitude: true, phase: false });
});

test('periodic waves accept any cycle origin and the inverted square wave', () => {
  const saw = ask(make('sawtooth', 'ct', { period: 1, center: 0.25 }), ['center']);
  assert.equal(verdict(saw, { center: -0.75 }).center, true);
  assert.equal(verdict(saw, { center: 0.75 }).center, false);
  const square = ask(make('squareWave', 'ct', { period: 2, duty: 0.25, center: 0 }), [
    'amplitude',
    'duty',
    'center',
  ]);
  assert.deepEqual(verdict(square, { amplitude: -1, duty: 0.75, center: 0.5 }), {
    amplitude: true,
    duty: true,
    center: true,
  });
});

test('the two tones may be named in either order', () => {
  const exp = make('twoTone', 'ct', { frequency: 2, frequency2: 5, amplitude: 1, amplitude2: 0.4 });
  const c = ask(exp, ['frequency', 'frequency2', 'amplitude', 'amplitude2']);
  assert.ok(
    Object.values(verdict(c, { frequency: 5, frequency2: 2, amplitude: 0.4, amplitude2: 1 })).every(
      Boolean,
    ),
  );
  const freqs = ask(exp, ['frequency', 'frequency2']);
  assert.deepEqual(
    verdict(freqs, { frequency: 5, frequency2: 2 }),
    { frequency: false, frequency2: false },
    'visible amplitudes fix which tone is which',
  );
});

test('discrete indices must be exact, and widths that draw the same samples both count', () => {
  const step = ask(make('step', 'dt', { center: 3 }), ['center'], 0.5);
  assert.equal(verdict(step, { center: 3 }).center, true);
  assert.equal(verdict(step, { center: 4 }).center, false);
  const pulse = ask(make('rectangle', 'dt', { width: 4 }), ['width']);
  assert.equal(verdict(pulse, { width: 5 }).width, true, '|n| ≤ 2 and |n| ≤ 2.5 hold the same samples');
  assert.equal(verdict(pulse, { width: 6 }).width, false);
  const train = ask(make('pulseTrain', 'dt', { period: 8, duty: 0.5 }), ['duty']);
  assert.equal(verdict(train, { duty: 0.4 }).duty, true, 'four samples high');
  assert.equal(verdict(train, { duty: 0.3 }).duty, false);
});

test('only signals whose values a plot can show are offered', () => {
  const offered = (g: Generator, d: Domain, p: Params = {}) =>
    challengeParams(make(g, d, p).nodes[0]).length > 0;
  assert.ok(!offered('uniformNoise', 'ct') && !offered('sequence', 'dt') && !offered('piecewise', 'ct'));
  assert.ok(!offered('sine', 'ct', { amplitude: 0 }));
  assert.ok(!offered('sine', 'dt', { frequency: 0.5 }), 'phase and amplitude merge at Nyquist');
  assert.ok(!offered('sine', 'dt', { frequency: 0.7 }) && !offered('cosine', 'ct', { frequency: -1 }));
  assert.ok(!offered('squareWave', 'ct', { duty: 1 }));
  assert.ok(!offered('twoTone', 'ct', { frequency: 2, frequency2: 2 }));
  const derived = applyUnary(make('sine', 'ct'), 'gain', 2);
  assert.deepEqual(
    challengeSources(derived).map((n) => n.id),
    ['s1'],
  );
});

test('every offered generator accepts its own values and reproduces its waveform', () => {
  for (const domain of ['ct', 'dt'] as const)
    for (const g of generators) {
      if (g === 'sequence') continue;
      const exp = make(g, domain);
      const keys = challengeParams(exp.nodes[0]).map((s) => s.key);
      if (!keys.length) continue;
      const p = (exp.nodes[0].expression as { params: Record<string, number> }).params;
      const answers = Object.fromEntries(keys.map((k) => [k, p[k]]));
      const done = submitChallenge(ask(exp, keys), answers);
      assert.ok(
        gradeChallenge(done).every((r) => r.correct),
        g + ' ' + domain,
      );
      assert.equal(predictionError(done), 0, g + ' ' + domain);
      const both = overlayPrediction(done);
      validateExperiment(both);
      assert.equal(both.nodes.at(-1)!.name, 'My prediction');
      assert.equal(both.selected, exp.selected);
    }
});

test('showing the answer records no prediction, and a partial one is refused', () => {
  const c = ask(make('sine', 'ct'), ['frequency', 'phase']);
  assert.throws(() => submitChallenge(c, { frequency: 1 }), /every hidden value/);
  assert.throws(
    () => submitChallenge(ask(make('gaussian', 'ct'), ['sigma']), { sigma: -1 }),
    /positive/,
  );
  const shown = submitChallenge(c, {});
  assert.ok(gradeChallenge(shown).every((r) => r.predicted === undefined && !r.correct));
  assert.equal(predictionError(shown), null);
  assert.throws(() => overlayPrediction(shown), /Submit a prediction/);
  assert.throws(() => submitChallenge(shown, { frequency: 1, phase: 0 }), /no open challenge/);
});

test('concealing removes the target and everything built from it', () => {
  let exp = initialExperiment();
  exp = applyUnary(selectSignal(exp, 's1'), 'gain', 2);
  exp = applyUnary(exp, 'shift', 1);
  const c = createChallenge(exp, { target: 's1', hidden: ['frequency'], prompt: 'Frequency?' });
  const safe = concealChallenge(c);
  assert.deepEqual(
    safe.nodes.map((n) => n.id),
    ['s2'],
  );
  assert.equal(safe.selected, 's2');
  assert.equal(safe.instruments, undefined);
  validateExperiment(safe);
  assert.equal(concealChallenge(exp), exp, 'an ordinary workspace is untouched');
});

test('a tampered challenge is rejected on load', () => {
  const c = ask(make('sine', 'ct'), ['frequency']);
  const load = (patch: object) =>
    parseExperiment(
      JSON.stringify({
        ...c,
        instruments: { ...c.instruments, challenge: { ...c.instruments!.challenge, ...patch } },
      }),
    );
  load({});
  assert.throws(() => load({ target: 'missing' }), /does not match/);
  assert.throws(() => load({ hidden: ['width'] }), /does not match/);
  assert.throws(() => load({ hidden: [] }), /invalid instrument/);
  assert.throws(() => load({ tolerance: 9 }), /invalid instrument/);
  assert.throws(() => load({ prompt: '' }), /invalid instrument/);
  assert.throws(() => load({ answers: { phase: 1 } }), /invalid instrument/);
  assert.throws(() => load({ extra: true }), /invalid instrument/);
});
