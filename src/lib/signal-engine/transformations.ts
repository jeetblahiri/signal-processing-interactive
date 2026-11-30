import { centered, cumulative, periodize, validateTableWindow } from './advanced.ts';
import type { Domain, Unary, UnaryOp } from './types.ts';
import type { Evaluator } from './generators.ts';

export const unaryOps: readonly UnaryOp[] = [
  'gain',
  'offset',
  'shift',
  'reverse',
  'scale',
  'expand',
  'even',
  'odd',
  'derivative',
  'difference',
  'integral',
  'accumulate',
  'periodize',
];

export function validateUnary(
  op: UnaryOp,
  value: number,
  domain: Domain,
  details: Pick<Unary, 'origin' | 'window'> = {},
): void {
  if (!unaryOps.includes(op) || !Number.isFinite(value))
    throw new Error('Choose a valid operation and a finite parameter.');
  if ((op === 'derivative' || op === 'integral') && domain !== 'ct')
    throw new Error('This operation requires continuous time.');
  if ((op === 'difference' || op === 'accumulate') && domain !== 'dt')
    throw new Error('This operation requires discrete time.');
  if (op === 'derivative' && (value <= 0 || !Number.isFinite(2 * value)))
    throw new Error('Use a positive differentiation half-step.');
  if (op === 'integral' || op === 'accumulate') {
    validateTableWindow(details.window, domain);
    if (
      value < details.window.min ||
      value > details.window.max ||
      (domain === 'dt' && !Number.isSafeInteger(value))
    )
      throw new Error('The anchor must lie inside the declared input window.');
  }
  if (op === 'periodize') {
    const origin = details.origin ?? 0;
    if (
      value <= 0 ||
      !Number.isFinite(origin) ||
      !Number.isFinite(origin + value) ||
      origin + value === origin ||
      (domain === 'dt' &&
        (!Number.isSafeInteger(origin) ||
          !Number.isSafeInteger(value) ||
          !Number.isSafeInteger(origin + value)))
    )
      throw new Error('Choose a positive period and finite origin, both integer-valued for a sequence.');
  }
  if (op === 'scale' && value === 0) throw new Error('Time scaling requires a nonzero factor.');
  if (domain === 'dt' && (op === 'scale' || op === 'shift') && !Number.isSafeInteger(value))
    throw new Error('Discrete time shifts and scale factors must be integers.');
  if (op === 'expand' && (domain !== 'dt' || !Number.isSafeInteger(value) || value < 1))
    throw new Error('Discrete expansion requires a positive integer factor.');
}

export function transform(
  op: UnaryOp,
  value: number,
  input: Evaluator,
  domain: Domain = 'ct',
  details: Pick<Unary, 'origin' | 'window'> = {},
): Evaluator {
  switch (op) {
    case 'derivative':
      return centered(input, value);
    case 'difference':
      return (n) => input(n) - input(n - 1);
    case 'periodize':
      return periodize(input, value, details.origin ?? 0);
    case 'integral':
    case 'accumulate':
      return cumulative(input, details.window!, domain, value);
    case 'gain':
      return (x) => (value === 0 ? 0 : value * input(x));
    case 'offset':
      return (x) => input(x) + value;
    case 'shift':
      return (x) => input(x - value);
    case 'reverse':
      return (x) => input(-x);
    case 'scale':
      return (x) => input(value * x);
    case 'expand':
      return (x) => (x % value === 0 ? input(x / value) : 0);
    case 'even':
      return (x) => 0.5 * input(x) + 0.5 * input(-x);
    case 'odd':
      return (x) => 0.5 * input(x) - 0.5 * input(-x);
  }
}
