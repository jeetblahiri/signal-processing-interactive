import { indexGraph } from '../signal-engine/graph.ts';
import type { SignalNode } from '../signal-engine/types.ts';

/** Helpers shared by the Python, MATLAB and LaTeX generators. */

/** The node and everything it depends on, inputs first. */
export function dependencies(nodes: SignalNode[], id: string): SignalNode[] {
  const byId = indexGraph(nodes),
    out: SignalNode[] = [],
    seen = new Set<string>();
  function visit(key: string) {
    if (seen.has(key)) return;
    seen.add(key);
    const node = byId.get(key);
    if (!node) throw new Error('Select an existing signal to export its code.');
    const e = node.expression;
    if (e.kind === 'unary') visit(e.input);
    if (e.kind === 'binary') {
      visit(e.left);
      visit(e.right);
    }
    out.push(node);
  }
  visit(id);
  return out;
}

const subscripts = '₀₁₂₃₄₅₆₇₈₉';
const asciiSymbol = (symbol: string) => symbol.replace(/[₀-₉]/g, (c) => String(subscripts.indexOf(c)));

/**
 * One safe identifier per signal. Names in an imported file are arbitrary text, so only
 * x1, x2, … are used in code; anything else gets the next free number.
 */
export function identifiers(chain: SignalNode[]): Map<string, string> {
  const names = new Map<string, string>(),
    used = new Set<string>();
  for (const n of chain) {
    const name = asciiSymbol(n.symbol);
    if (/^x\d{1,4}$/.test(name) && !used.has(name)) {
      names.set(n.id, name);
      used.add(name);
    }
  }
  let next = 1;
  for (const n of chain) {
    if (names.has(n.id)) continue;
    while (used.has('x' + next)) next++;
    names.set(n.id, 'x' + next);
    used.add('x' + next);
  }
  return names;
}

/** User text that stays on one comment line, whatever characters it contains. */
export const comment = (text: string) =>
  text
    .replace(/[\p{C}\p{Z}]+/gu, ' ')
    .trim()
    .slice(0, 160);

/** A number literal that Python and MATLAB read back as the same double. */
export const num = (v: number) => String(Object.is(v, -0) ? 0 : v);
/** The same literal, safe to place after an operator. */
export const factor = (v: number) => (v < 0 ? '(' + num(v) + ')' : num(v));
