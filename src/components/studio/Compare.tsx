import { useMemo, useState } from 'react';
import { compareTraces } from '../../lib/signal-engine/measurements';
import { readNumber } from './Measurements';
import { Modal } from './Modal';
import type { Experiment } from '../../lib/signal-engine/types';
import Waveform from '../visualizations/Waveform';
import { CursorLink } from '../visualizations/LinkedCursor';
import { equation } from '../../lib/signal-engine/index';
export default function Compare({ exp, close }: { exp: Experiment; close: () => void }) {
  const nodes = exp.nodes.filter((n) => n.domain === exp.domain),
    selected = nodes.find((n) => n.id === exp.selected) ?? nodes[0];
  const expr = selected.expression,
    parent =
      expr.kind === 'unary'
        ? expr.input
        : expr.kind === 'binary'
          ? expr.left
          : nodes.find((n) => n.id !== selected.id)!.id;
  const [left, setLeft] = useState(expr.kind === 'source' ? selected.id : parent),
    [right, setRight] = useState(expr.kind === 'source' ? parent : selected.id),
    [view, setView] = useState(exp.view);
  const metrics = useMemo(
    () =>
      compareTraces(
        exp.nodes,
        exp.nodes.find((n) => n.id === left)!,
        exp.nodes.find((n) => n.id === right)!,
        view,
      ),
    [exp.nodes, left, right, view],
  );
  return (
    <Modal title="Compare signals" onClose={close} wide>
      <p className="muted">
        Both monitors share the same observation window. Pan or zoom either plot to move them together.
        Hover either plot to read both signals at the same {exp.domain === 'ct' ? 'time' : 'index'}.
      </p>
      <CursorLink>
        <div className="comparison">
          {[left, right].map((id, i) => {
            const n = nodes.find((n) => n.id === id)!;
            return (
              <section key={i}>
                <label>
                  {i === 0 ? 'First trace' : 'Second trace'}
                  <select value={id} onChange={(e) => (i === 0 ? setLeft : setRight)(e.target.value)}>
                    {nodes.map((v) => (
                      <option key={v.id} value={v.id}>
                        {v.symbol} · {v.name}
                      </option>
                    ))}
                  </select>
                </label>
                <Waveform
                  experiment={{
                    ...exp,
                    selected: n.id,
                    view,
                    nodes: exp.nodes.map((v) => ({ ...v, visible: v.id === id })),
                  }}
                  onView={setView}
                  link="time"
                />
                <code>{equation(exp.nodes, id)}</code>
              </section>
            );
          })}
        </div>
      </CursorLink>
      <section className="comparison-metrics" aria-label="Trace difference">
        <h3>Difference between traces</h3>
        {metrics ? (
          <>
            <dl className="instrument-results">
              {[
                ['RMS difference', readNumber(metrics.rms)],
                ['Largest observed |difference|', readNumber(metrics.peak)],
                [exp.domain === 'ct' ? 'At time (s)' : 'At index n', readNumber(metrics.at)],
              ].map(([label, value]) => (
                <div key={label}>
                  <dt>{label}</dt>
                  <dd>{value}</dd>
                </div>
              ))}
            </dl>
            <p className="instrument-note">
              {exp.domain === 'ct'
                ? 'RMS uses harmonic moments where supported and numerical quadrature for other traces. The peak is the largest absolute difference found at the evaluated coordinates in the shared window.'
                : 'Every integer sample in the shared window contributes to RMS and peak.'}
            </p>
          </>
        ) : (
          <p className="instrument-note">This window contains no comparable finite record.</p>
        )}
      </section>
    </Modal>
  );
}
