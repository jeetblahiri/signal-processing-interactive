import type { Binary, Domain, Experiment, OperationWindow, SignalNode } from '../signal-engine/types.ts';
import { validateGraph } from '../signal-engine/graph.ts';
import { applyBinary, selectSignal } from './model.ts';

export type ConvolutionNode = SignalNode & {
  expression: Binary & { op: 'convolve'; window: OperationWindow };
};

export function isConvolutionNode(node?: SignalNode): node is ConvolutionNode {
  return (
    node?.expression.kind === 'binary' && node.expression.op === 'convolve' && !!node.expression.window
  );
}

export function currentConvolution(exp: Experiment): ConvolutionNode | undefined {
  const outputs = exp.nodes.filter(isConvolutionNode).filter((node) => node.domain === exp.domain);
  return (
    outputs.find((node) => node.id === exp.selected) ??
    outputs.find((node) => node.id === exp.instruments?.convolutionTarget) ??
    outputs.at(-1)
  );
}

export function convolutionPosition(w: OperationWindow, domain: Domain, position?: number): number {
  const t = position ?? w.min + w.max;
  return Math.max(2 * w.min, Math.min(2 * w.max, domain === 'dt' ? Math.round(t) : t));
}

export function showConvolution(exp: Experiment, node: ConvolutionNode, position?: number): Experiment {
  const selected = selectSignal(exp, node.id);
  return {
    ...selected,
    instruments: {
      ...selected.instruments,
      monitor: 'convolution',
      convolutionTarget: node.id,
      convolutionPosition: convolutionPosition(node.expression.window, node.domain, position),
    },
  };
}

/** Editing a saved output preserves the identities of every downstream graph node. */
export function configureConvolution(
  exp: Experiment,
  left: string,
  right: string,
  window: OperationWindow,
  editId?: string,
): Experiment {
  const inputs = editId
    ? exp.nodes.slice(
        0,
        exp.nodes.findIndex((n) => n.id === editId),
      )
    : exp.nodes;
  if (![left, right].every((id) => inputs.some((n) => n.id === id && n.domain === exp.domain)))
    throw new Error('Choose two inputs from this domain that precede the output.');
  if (!editId) {
    const created = applyBinary(selectSignal(exp, left), 'convolve', right, window);
    return showConvolution(created, created.nodes.at(-1) as ConvolutionNode);
  }
  const old = exp.nodes.find((n) => n.id === editId);
  if (!isConvolutionNode(old) || old.domain !== exp.domain)
    throw new Error('Choose a convolution in this domain.');
  const changed: ConvolutionNode = {
    ...old,
    expression: { kind: 'binary', op: 'convolve', left, right, window },
  };
  const nodes = exp.nodes.map((n) => (n.id === old.id ? changed : n));
  validateGraph(nodes);
  return showConvolution({ ...exp, nodes }, changed, exp.instruments?.convolutionPosition);
}
