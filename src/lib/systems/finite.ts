import { makeGenerator, type Evaluator } from '../signal-engine/generators.ts';
export type FiniteSequence = { start: number; values: number[] };
export class NonFiniteSequenceError extends Error {}
function validSequence(s: FiniteSequence) {
  if (!s.values.every(Number.isFinite))
    throw new NonFiniteSequenceError('A finite sequence contains an out-of-range sample.');
  if (
    !Number.isSafeInteger(s.start) ||
    !Number.isSafeInteger(s.start + s.values.length - 1) ||
    !s.values.length ||
    s.values.length > 4096
  )
    throw new Error('Use an integer start and a finite, nonempty sample list.');
}
export function sequenceValue(seq: FiniteSequence): Evaluator {
  validSequence(seq);
  return makeGenerator('sequence', 'dt', { start: seq.start, values: seq.values });
}
export function discreteConvolution(x: FiniteSequence, h: FiniteSequence): FiniteSequence {
  validSequence(x);
  validSequence(h);
  const start = x.start + h.start;
  if (
    !Number.isSafeInteger(start) ||
    !Number.isSafeInteger(start + x.values.length + h.values.length - 2)
  )
    throw new Error('Output index exceeds the exact integer range.');
  const values = Array<number>(x.values.length + h.values.length - 1).fill(0);
  for (let k = 0; k < x.values.length; k++)
    for (let j = 0; j < h.values.length; j++) values[k + j] += x.values[k] * h.values[j];
  return { start, values };
}
