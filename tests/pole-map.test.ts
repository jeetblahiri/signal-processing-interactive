import test from 'node:test';
import assert from 'node:assert/strict';
import {
  dragEquationPole,
  equationRoots,
  equationTransfer,
  REAL_AXIS_TOLERANCE,
} from '../src/lib/systems/pole-map.ts';
import { continuousMagnitude, discreteMagnitude, type EquationModel } from '../src/lib/systems/lti.ts';
import { magnitude } from '../src/lib/transforms/rational.ts';

const close = (a: number, b: number, tol = 1e-9) => Math.abs(a - b) <= tol * Math.max(1, Math.abs(b));

test('lab models place their poles where the characteristic equations put them', () => {
  assert.deepEqual(equationRoots({ domain: 'ct', model: { order: 1, tau: 0.5 } }), [
    { id: 'p', root: { re: -2, im: 0 } },
  ]);
  const [upper, lower] = equationRoots({ domain: 'ct', model: { order: 2, omega: 2, zeta: 0.6 } });
  assert.ok(close(upper.root.re, -1.2) && close(upper.root.im, 1.6) && close(lower.root.im, -1.6));
  const over = equationRoots({ domain: 'ct', model: { order: 2, omega: 1, zeta: 1.25 } });
  assert.ok(close(over[0].root.re, -0.5) && close(over[1].root.re, -2));
  const critical = equationRoots({ domain: 'ct', model: { order: 2, omega: 3, zeta: 1 } });
  assert.ok(critical.every((r) => r.root.re === -3 && r.root.im === 0));
  assert.deepEqual(
    equationRoots({ domain: 'dt', order: 2, a: 0.7, b: -0.3 }).map((r) => r.root.re),
    [0.7, -0.3],
  );
});

test('the shared rational engine reproduces the lab magnitude formulas', () => {
  const models: EquationModel[] = [
    { domain: 'ct', model: { order: 1, tau: 0.8 } },
    { domain: 'ct', model: { order: 2, omega: 3, zeta: 0.3 } },
    { domain: 'ct', model: { order: 2, omega: 2, zeta: 1.4 } },
  ];
  for (const model of models) {
    const { system, region } = equationTransfer(model);
    assert.equal(region.stable, true);
    if (model.domain !== 'ct') continue;
    for (const f of [0, 0.1, 0.4, 1.3])
      assert.ok(
        close(
          magnitude(system.frequency(2 * Math.PI * f, region)!),
          continuousMagnitude(model.model, f),
        ),
      );
  }
  for (const [a, b] of [
    [0.7, 0],
    [0.5, -0.4],
    [0.6, 0.6],
  ]) {
    const order = b === 0 ? 1 : 2;
    const { system, region } = equationTransfer({ domain: 'dt', order, a, b });
    for (const f of [0, 0.1, 0.25, 0.5])
      assert.ok(
        close(
          magnitude(system.frequency(2 * Math.PI * f, region)!),
          discreteMagnitude(a, order === 2 ? b : 0, f),
        ),
      );
  }
  assert.equal(equationTransfer({ domain: 'dt', order: 1, a: 1.1, b: 0 }).region.stable, false);
  assert.equal(
    equationTransfer({ domain: 'ct', model: { order: 2, omega: 2, zeta: 0 } }).region.stable,
    false,
  );
  assert.equal(equationTransfer({ domain: 'dt', order: 1, a: 0, b: 0 }).region.stable, true);
});

test('dragging a pole returns clamped model parameters', () => {
  const dt: EquationModel = { domain: 'dt', order: 2, a: 0.7, b: 0.3 };
  assert.deepEqual(dragEquationPole(dt, 'b', { re: -0.456, im: 0.4 }), { ...dt, b: -0.46 });
  assert.deepEqual(dragEquationPole(dt, 'a', { re: 5, im: 0 }), { ...dt, a: 1.2 });
  assert.deepEqual(dragEquationPole({ ...dt, order: 1 }, 'b', { re: 0.1, im: 0 }), { ...dt, order: 1 });

  const first: EquationModel = { domain: 'ct', model: { order: 1, tau: 1 } };
  assert.deepEqual(dragEquationPole(first, 'p', { re: -4, im: 0.3 }), {
    domain: 'ct',
    model: { order: 1, tau: 0.25 },
  });
  assert.deepEqual(dragEquationPole(first, 'p', { re: 0.5, im: 0 }), {
    domain: 'ct',
    model: { order: 1, tau: 3 },
  });
  assert.deepEqual(dragEquationPole(first, 'p', { re: -50, im: 0 }), {
    domain: 'ct',
    model: { order: 1, tau: 0.1 },
  });

  const second: EquationModel = { domain: 'ct', model: { order: 2, omega: 3, zeta: 0.5 } };
  const moved = dragEquationPole(second, 'lower', { re: -1.2, im: -1.6 });
  assert.ok(moved.domain === 'ct' && moved.model.order === 2);
  assert.ok(close(moved.model.omega, 2) && close(moved.model.zeta, 0.6));
  // Round trip: the dragged pole lands where the new model puts it.
  const [upper] = equationRoots(moved);
  assert.ok(close(upper.root.re, -1.2) && close(upper.root.im, 1.6));
  const onAxis = dragEquationPole(second, 'upper', { re: -2.5, im: REAL_AXIS_TOLERANCE / 2 });
  assert.deepEqual(onAxis, { domain: 'ct', model: { order: 2, omega: 2.5, zeta: 1 } });
  const rightHalf = dragEquationPole(second, 'upper', { re: 1, im: 2 });
  assert.ok(rightHalf.domain === 'ct' && rightHalf.model.order === 2 && rightHalf.model.zeta === 0);
  assert.deepEqual(dragEquationPole(second, 'upper', { re: NaN, im: 1 }), second);
});
