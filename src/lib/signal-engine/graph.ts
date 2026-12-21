import { validateTableWindow } from './advanced.ts';
import { binaryOps, compose } from './composition.ts';
import { makeGenerator, validateParams } from './generators.ts';
import type { Evaluator } from './generators.ts';
import { transform, validateUnary } from './transformations.ts';
import type { SignalNode } from './types.ts';

export const MAX_NODES = 128;
export const MAX_DEPTH = 64;

export function indexGraph(nodes: SignalNode[]): Map<string, SignalNode> {
  return new Map(nodes.map((node) => [node.id, node]));
}

/** Accept topologically unordered arrays, but every edge must point to a node in the same domain. */
export function validateGraph(nodes: SignalNode[]): void {
  if (!Array.isArray(nodes) || nodes.length > MAX_NODES)
    throw new Error('An experiment can contain up to 128 signals.');
  const byId = new Map<string, SignalNode>();
  const symbols = new Set<string>();
  for (const node of nodes) {
    if (
      !node ||
      ![node.id, node.name, node.symbol, node.color].every(
        (v) => typeof v === 'string' && v.trim().length > 0 && v.length <= 256,
      ) ||
      typeof node.visible !== 'boolean' ||
      !['ct', 'dt'].includes(node.domain) ||
      !node.expression
    )
      throw new Error('Invalid signal record.');
    if (byId.has(node.id) || symbols.has(node.symbol))
      throw new Error('Signal IDs and symbols must be unique.');
    byId.set(node.id, node);
    symbols.add(node.symbol);
  }
  let tableWork = 0;
  const visiting = new Set<string>();
  const visited = new Map<string, { depth: number; cost: number; smooth: boolean }>();
  function visit(node: SignalNode): { depth: number; cost: number; smooth: boolean } {
    const prior = visited.get(node.id);
    if (prior) return prior;
    if (visiting.has(node.id)) throw new Error('Signal graphs cannot contain cycles.');
    if (visiting.size >= MAX_DEPTH) throw new Error('A chain can have up to 64 levels.');
    visiting.add(node.id);
    const e = node.expression;
    let smooth = false;
    let cost = 1;
    let depth = 1;
    const parent = (id: string) => {
      const p = byId.get(id);
      if (!p || p.domain !== node.domain)
        throw new Error('Every operation needs existing inputs in the same time domain.');
      return visit(p);
    };
    switch (e.kind) {
      case 'source':
        validateParams(e.generator, node.domain, e.params);
        smooth = [
          'sine',
          'cosine',
          'exponential',
          'gaussian',
          'chirp',
          'quadChirp',
          'constant',
          'parabolic',
          'sinc',
          'twoTone',
          'wavePacket',
          'hann',
        ].includes(e.generator);
        break;
      case 'unary': {
        validateUnary(e.op, e.value, node.domain, e);
        const input = parent(e.input);
        if (e.op === 'derivative' && !input.smooth)
          throw new Error(
            'Use a smooth input for the centered derivative. Jumps, corners and distributional derivatives are outside this operator.',
          );
        smooth = input.smooth && !['integral', 'accumulate', 'periodize'].includes(e.op);
        if (e.op === 'integral' || e.op === 'accumulate') {
          tableWork += e.window!.cells * input.cost;
          cost = 2;
        } else cost += input.cost * (['even', 'odd', 'derivative', 'difference'].includes(e.op) ? 2 : 1);
        depth += input.depth;
        break;
      }
      case 'binary': {
        if (!binaryOps.includes(e.op)) throw new Error('Unknown composition operation.');
        const left = parent(e.left),
          right = parent(e.right);
        if (e.op === 'convolve') {
          validateTableWindow(e.window, node.domain);
          tableWork += e.window.cells * (left.cost + right.cost + e.window.cells);
          cost = 3;
        } else {
          cost += left.cost + right.cost;
          smooth = left.smooth && right.smooth;
        }
        depth += Math.max(left.depth, right.depth);
        break;
      }
      default:
        throw new Error('Unknown signal expression.');
    }
    if (depth > MAX_DEPTH || cost > 2048)
      throw new Error('This operation chain exceeds the interactive evaluation limit.');
    visiting.delete(node.id);
    if (tableWork > 2_000_000)
      throw new Error(
        'Reduce the calculation window or cell count to keep numerical operations interactive.',
      );
    const result = { depth, cost, smooth };
    visited.set(node.id, result);
    return result;
  }
  for (const node of nodes) visit(node);
}

/** Build each reachable evaluator once. The caller supplies an already validated workspace graph. */
export function compile(nodes: SignalNode[], id: string): Evaluator {
  const byId = indexGraph(nodes);
  const evaluators = new Map<string, Evaluator>();
  function build(key: string): Evaluator {
    const cached = evaluators.get(key);
    if (cached) return cached;
    const node = byId.get(key);
    if (!node) throw new Error('Signal input does not exist.');
    const e = node.expression;
    let fn: Evaluator;
    switch (e.kind) {
      case 'source':
        fn = makeGenerator(e.generator, node.domain, e.params);
        break;
      case 'unary':
        fn = transform(e.op, e.value, build(e.input), node.domain, e);
        break;
      case 'binary':
        fn = compose(e.op, build(e.left), build(e.right), node.domain, e.window);
        break;
    }
    evaluators.set(key, fn);
    return fn;
  }
  const fn = build(id);
  const dt = byId.get(id)?.domain === 'dt';
  return (x) => (!Number.isFinite(x) || (dt && !Number.isSafeInteger(x)) ? NaN : fn(x));
}

export function evaluate(nodes: SignalNode[], id: string, x: number): number {
  return compile(nodes, id)(x);
}
