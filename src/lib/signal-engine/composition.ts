import { boundedConvolution } from './advanced.ts';
import type { BinaryOp, Domain, OperationWindow } from './types.ts';
import type { Evaluator } from './generators.ts';

export const binaryOps: readonly BinaryOp[] = ['add', 'subtract', 'multiply', 'convolve'];

export function compose(
  op: BinaryOp,
  left: Evaluator,
  right: Evaluator,
  domain: Domain = 'ct',
  window?: OperationWindow,
): Evaluator {
  switch (op) {
    case 'convolve':
      return boundedConvolution(left, right, window!, domain);
    case 'add':
      return (x) => left(x) + right(x);
    case 'subtract':
      return (x) => left(x) - right(x);
    case 'multiply':
      return (x) => left(x) * right(x);
  }
}
