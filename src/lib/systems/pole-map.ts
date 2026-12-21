/**
 * Poles of the equations-lab models, and the inverse map from a dragged pole back
 * to the model parameters. The lab's sliders bound every parameter, so dragging
 * clamps to the same ranges.
 */
import type { EquationModel } from './lti.ts';
import { rationalSystem, real, type Complex, type Region } from '../transforms/rational.ts';

export const equationLimits = {
  tau: [0.1, 3],
  omega: [0.5, 8],
  zeta: [0, 2],
  pole: [-1.2, 1.2],
} as const;

export type EquationRootId = 'a' | 'b' | 'p' | 'upper' | 'lower';
export type EquationRoot = { id: EquationRootId; root: Complex };

const clamp = (v: number, [lo, hi]: readonly [number, number]) => Math.min(hi, Math.max(lo, v));
const snap = (v: number, step = 0.01) => Math.round(v / step) * step;
/** Points closer than this to the real axis count as real when a pair is dragged. */
export const REAL_AXIS_TOLERANCE = 0.05;

export function equationRoots(model: EquationModel): EquationRoot[] {
  if (model.domain === 'dt')
    return model.order === 1
      ? [{ id: 'a', root: real(model.a) }]
      : [
          { id: 'a', root: real(model.a) },
          { id: 'b', root: real(model.b) },
        ];
  const m = model.model;
  if (m.order === 1) return [{ id: 'p', root: real(-1 / m.tau) }];
  const { omega: w, zeta: z } = m;
  if (z < 1) {
    const d = w * Math.sqrt(1 - z * z);
    return [
      { id: 'upper', root: { re: -z * w, im: d } },
      { id: 'lower', root: { re: -z * w, im: -d } },
    ];
  }
  const r = w * Math.sqrt(z * z - 1);
  return [
    { id: 'upper', root: real(-z * w + r) },
    { id: 'lower', root: real(-z * w - r) },
  ];
}

/**
 * The causal transfer function of a lab model, built with the shared rational engine:
 * 1/(τs + 1), ω₀²/(s² + 2ζω₀s + ω₀²), or 1/∏(1 − p z⁻¹).
 */
export function equationTransfer(model: EquationModel) {
  const poles = equationRoots(model).map((r) => r.root);
  const gain =
    model.domain === 'dt' ? 1 : model.model.order === 1 ? 1 / model.model.tau : model.model.omega ** 2;
  const system = rationalSystem({ domain: model.domain, poles, zeros: [], gain });
  // Every lab equation is solved forward in time, so its ROC is the right-sided one.
  const region: Region =
    system.regions.find((r) => r.sided === 'Right-sided' || r.sided === 'Memoryless') ??
    system.regions[system.regions.length - 1];
  return { system, region };
}

/** Move one pole to a dragged point and return the clamped model. */
export function dragEquationPole(
  model: EquationModel,
  id: EquationRootId,
  point: Complex,
): EquationModel {
  if (![point.re, point.im].every(Number.isFinite)) return model;
  if (model.domain === 'dt') {
    const value = snap(clamp(point.re, equationLimits.pole));
    if (id === 'a') return { ...model, a: value };
    if (id === 'b' && model.order === 2) return { ...model, b: value };
    return model;
  }
  const m = model.model;
  if (m.order === 1) {
    if (id !== 'p') return model;
    // τ = −1/p for a pole on the negative real axis. A pole at or right of the
    // slowest allowed position stays there, because τ must remain positive.
    const tau = point.re < 0 ? -1 / point.re : equationLimits.tau[1];
    return { ...model, model: { order: 1, tau: snap(clamp(tau, equationLimits.tau)) } };
  }
  if (id !== 'upper' && id !== 'lower') return model;
  const imag = Math.abs(point.im);
  if (imag < REAL_AXIS_TOLERANCE) {
    // On the real axis the pair meets: critical damping at ω₀ = |σ|.
    const omega = snap(clamp(Math.abs(point.re), equationLimits.omega));
    return { ...model, model: { order: 2, omega, zeta: 1 } };
  }
  const omega = snap(clamp(Math.hypot(point.re, imag), equationLimits.omega));
  const zeta = snap(clamp(-point.re / Math.hypot(point.re, imag), [0, 1]));
  return { ...model, model: { order: 2, omega, zeta } };
}
