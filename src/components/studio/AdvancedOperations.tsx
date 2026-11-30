'use client';
import { useState } from 'react';
import { advancedNames } from '../../lib/signal-engine/advanced.ts';
import { applyBinary, applyUnary } from '../../lib/workspace/model.ts';
import type { Experiment, OperationWindow } from '../../lib/signal-engine/types.ts';

type Kind = keyof typeof advancedNames;
type Props = { exp: Experiment; commit: (next: Experiment) => void; report: (message: string) => void };
function finite(text: string) {
  if (!text.trim() || !Number.isFinite(Number(text)))
    throw new Error('Enter a finite value in every numeric field.');
  return Number(text);
}

function Form({ exp, commit, report }: Props) {
  const discrete = exp.domain === 'dt';
  const [kind, setKind] = useState<Kind>(discrete ? 'difference' : 'derivative');
  const start = discrete ? Math.ceil(exp.view.xMin) : exp.view.xMin;
  const end = discrete
    ? Math.min(start + 511, Math.max(start, Math.floor(exp.view.xMax)))
    : exp.view.xMax;
  const [min, setMin] = useState(String(start)),
    [max, setMax] = useState(String(end)),
    [cells, setCells] = useState('128');
  const [value, setValue] = useState(discrete ? '1' : '0.001'),
    [origin, setOrigin] = useState('0');
  const inputs = exp.nodes.filter((n) => n.domain === exp.domain);
  const [other, setOther] = useState(
    inputs.find((n) => n.id !== exp.selected)?.id ?? exp.selected ?? '',
  );
  const table = ['integral', 'accumulate', 'convolve'].includes(kind);
  const vLabel =
    kind === 'derivative'
      ? 'Half-step h (s)'
      : kind === 'periodize'
        ? 'Period'
        : discrete
          ? 'First accumulation index'
          : 'Integration anchor (s)';
  function change(op: Kind) {
    setKind(op);
    setValue(
      op === 'derivative'
        ? '0.001'
        : op === 'periodize'
          ? discrete
            ? '8'
            : '1'
          : op === 'difference'
            ? '1'
            : min,
    );
  }
  function submit() {
    try {
      const w: OperationWindow | undefined = table
        ? {
            min: finite(min),
            max: finite(max),
            cells: discrete ? finite(max) - finite(min) + 1 : finite(cells),
          }
        : undefined;
      const selected = inputs.some((n) => n.id === other) ? other : inputs[0]?.id;
      if (!selected) throw new Error('Construct a signal first.');
      commit(
        kind === 'convolve'
          ? applyBinary(exp, kind, selected, w)
          : applyUnary(exp, kind, kind === 'difference' ? 1 : finite(value), {
              ...(w ? { window: w } : {}),
              ...(kind === 'periodize' ? { origin: finite(origin) } : {}),
            }),
      );
    } catch (error) {
      report(error instanceof Error ? error.message : 'The operation could not be applied.');
    }
  }
  const help =
    kind === 'derivative'
      ? 'Centered finite difference for smooth signals. A smaller half-step resolves faster changes until roundoff dominates.'
      : kind === 'difference'
        ? 'Subtract the preceding sample from the present sample.'
        : kind === 'periodize'
          ? 'Repeat the half-open base interval [origin, origin + period).'
          : kind === 'convolve'
            ? discrete
              ? 'Both inputs are cropped to these inclusive indices and zero-extended before the full finite convolution.'
              : 'Both inputs are zero outside this interval. The convolution uses midpoint-held cells in the interval and linearly connects the exact box-overlap knots.'
            : discrete
              ? 'Zero-extend the input outside the index window. The cumulative sum equals zero one index before the anchor.'
              : 'Integrate from the anchor to t. The input uses midpoint-held cells inside the window and zero outside.';
  return (
    <div className="op-area">
      <label>
        Numerical operation
        <select value={kind} onChange={(e) => change(e.target.value as Kind)}>
          {(Object.keys(advancedNames) as Kind[])
            .filter((k) =>
              discrete
                ? !['integral', 'derivative'].includes(k)
                : !['difference', 'accumulate'].includes(k),
            )
            .map((k) => (
              <option key={k} value={k}>
                {advancedNames[k]}
              </option>
            ))}
        </select>
      </label>
      {kind === 'convolve' && (
        <label>
          Second input
          <select value={other} onChange={(e) => setOther(e.target.value)}>
            {inputs.map((n) => (
              <option key={n.id} value={n.id}>
                {n.symbol} · {n.name}
              </option>
            ))}
          </select>
        </label>
      )}
      {table && (
        <>
          <label>
            Window start
            <input
              type="number"
              step={discrete ? '1' : 'any'}
              value={min}
              onChange={(e) => setMin(e.target.value)}
            />
          </label>
          <label>
            Window end
            <input
              type="number"
              step={discrete ? '1' : 'any'}
              value={max}
              onChange={(e) => setMax(e.target.value)}
            />
          </label>
          {!discrete && (
            <label>
              Midpoint cells
              <select value={cells} onChange={(e) => setCells(e.target.value)}>
                {[16, 32, 64, 128, 256, 512].map((n) => (
                  <option key={n}>{n}</option>
                ))}
              </select>
            </label>
          )}
        </>
      )}
      {!['convolve', 'difference'].includes(kind) && (
        <label>
          {vLabel}
          <input
            type="number"
            step={discrete ? '1' : 'any'}
            value={value}
            onChange={(e) => setValue(e.target.value)}
          />
        </label>
      )}
      {kind === 'periodize' && (
        <label>
          Base interval origin
          <input
            type="number"
            step={discrete ? '1' : 'any'}
            value={origin}
            onChange={(e) => setOrigin(e.target.value)}
          />
        </label>
      )}
      <p className="empty-note">{help}</p>
      <button type="button" className="button full" onClick={submit}>
        Apply numerical operation
      </button>
    </div>
  );
}
export default function AdvancedOperations(props: Props) {
  return (
    <details className="advanced-ops">
      <summary>Advanced operations</summary>
      <Form key={props.exp.domain + props.exp.selected} {...props} />
    </details>
  );
}
