'use client';
import { useEffect, useId, useMemo, useRef, useState } from 'react';
import type { Experiment, SignalNode } from '../../lib/signal-engine/types.ts';
import { traceSignal, type TraceRead } from '../../lib/signal-engine/trace.ts';
import './studio-trace.css';

type Props = {
  exp: Experiment;
  node: SignalNode;
  coordinate?: number;
  coordinateRevision?: number;
  onCoordinateChange?: (x: number) => void;
  onInspect?: (id: string, at: number) => void;
};
function fmt(x: number) {
  return Number.isFinite(x)
    ? String(Number(x.toPrecision(9))).replaceAll('-', '−')
    : Number.isNaN(x)
      ? 'undefined'
      : x > 0
        ? '+∞'
        : '−∞';
}
function call(n: SignalNode, x: number) {
  return n.symbol + (n.domain === 'dt' ? '[' + fmt(x) + ']' : '(' + fmt(x) + ')');
}

export default function StudioTrace({
  exp,
  node,
  coordinate,
  coordinateRevision,
  onCoordinateChange,
  onInspect,
}: Props) {
  const discrete = node.domain === 'dt',
    field = useId(),
    errorId = useId();
  const valid = (x: number | undefined): x is number =>
    typeof x === 'number' &&
    Number.isFinite(x) &&
    Math.abs(x) <= 1e12 &&
    (!discrete || Number.isSafeInteger(x));
  const fallback =
    exp.view.xMin <= 0 && exp.view.xMax >= 0 ? 0 : discrete ? Math.ceil(exp.view.xMin) : exp.view.xMin;
  const external = valid(coordinate) ? coordinate : undefined;
  const [draft, setDraft] = useState(() => String(external ?? fallback));
  const lastSent = useRef<number | undefined>(external);
  useEffect(() => {
    if (external !== undefined) {
      setDraft(String(external));
      lastSent.current = external;
    }
  }, [external, coordinateRevision, discrete]);
  function commitManual(text: string) {
    const value = text.trim() === '' ? NaN : Number(text);
    if (valid(value) && value !== lastSent.current) {
      lastSent.current = value;
      onCoordinateChange?.(value);
    }
  }
  const n = draft.trim() === '' ? NaN : Number(draft);
  const result = useMemo(() => {
    try {
      return { trace: traceSignal(exp.nodes, node.id, n) };
    } catch (error) {
      return { error: error instanceof Error ? error.message : 'Unable to inspect this value.' };
    }
  }, [exp.nodes, node.id, n]);
  const byId = useMemo(() => new Map(exp.nodes.map((v) => [v.id, v])), [exp.nodes]);
  function readout(r: TraceRead) {
    const input = byId.get(r.id)!;
    return (
      <span className="st-read" title={'Coordinate ' + r.coordinate + ', value ' + r.value}>
        {call(input, r.coordinate)} = {fmt(r.value)}
      </span>
    );
  }
  function navigate(r: TraceRead) {
    if (!valid(r.coordinate)) return;
    setDraft(String(r.coordinate));
    onInspect?.(r.id, r.coordinate);
  }
  return (
    <section className="st-trace" aria-label="Trace a value">
      <div className="st-top">
        <div>
          <h3>Trace a value</h3>
          <p>Pin a point in the monitor or enter a coordinate.</p>
        </div>
        <label htmlFor={field}>
          {discrete ? 'Sample index n' : 'Time t (s)'}
          <input
            id={field}
            type="number"
            step={discrete ? 1 : 'any'}
            value={draft}
            aria-invalid={Boolean(result.error)}
            aria-describedby={result.error ? errorId : undefined}
            onChange={(e) => setDraft(e.target.value)}
            onBlur={(e) => {
              if (!(e.relatedTarget instanceof Element && e.relatedTarget.closest('.wf-svg')))
                commitManual(e.target.value);
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                commitManual(e.currentTarget.value);
              }
            }}
          />
        </label>
      </div>
      {result.error ? (
        <p id={errorId} role="status" className="st-error">
          {result.error}
        </p>
      ) : (
        result.trace && (
          <>
            <div className="st-result">
              <span>{node.name}</span>
              <strong title={String(result.trace.value)}>
                {call(node, n)} = {fmt(result.trace.value)}
              </strong>
            </div>
            <ol className="st-steps">
              {result.trace.steps.map((s, index) => {
                const source = byId.get(s.id)!;
                return (
                  <li key={s.id + '@' + s.coordinate}>
                    <div className="st-step-head">
                      <span className="st-op">{s.operation}</span>
                      <strong>{source.name}</strong>
                      <code title={String(s.value)}>
                        {call(source, s.coordinate)} = {fmt(s.value)}
                      </code>
                    </div>
                    <p>{s.reason}</p>
                    {s.reads.length > 0 && (
                      <div className="st-inputs">
                        {s.reads.map((r, i) => (
                          <div key={i}>
                            <span>{r.role}</span>
                            {readout(r)}
                            {onInspect && (
                              <button
                                type="button"
                                disabled={!valid(r.coordinate)}
                                onClick={() => navigate(r)}
                                aria-label={'Inspect ' + byId.get(r.id)!.name + ' at ' + r.coordinate}
                              >
                                Inspect
                              </button>
                            )}
                          </div>
                        ))}
                      </div>
                    )}
                    {s.table && (
                      <>
                        <p>{s.table.method}</p>
                        {s.table.count > 0 && (
                          <>
                            <p className="st-term-count">
                              {s.table.examples.length === s.table.count
                                ? 'All ' + s.table.count + ' weighted terms'
                                : s.table.examples.length +
                                  ' examples from ' +
                                  s.table.count +
                                  ' weighted terms'}
                            </p>
                            <div className="st-table-scroll">
                              <table>
                                <thead>
                                  <tr>
                                    <th scope="col">Input values</th>
                                    <th scope="col">Weight</th>
                                    <th scope="col">Contribution</th>
                                  </tr>
                                </thead>
                                <tbody>
                                  {s.table.examples.map((term, i) => (
                                    <tr key={i}>
                                      <td>
                                        {term.reads.map((r, j) => (
                                          <div key={j}>
                                            {onInspect ? (
                                              <button
                                                type="button"
                                                className="st-term-link"
                                                disabled={!valid(r.coordinate)}
                                                onClick={() => navigate(r)}
                                                aria-label={
                                                  'Inspect ' +
                                                  byId.get(r.id)!.name +
                                                  ' at ' +
                                                  r.coordinate
                                                }
                                              >
                                                {readout(r)}
                                              </button>
                                            ) : (
                                              readout(r)
                                            )}
                                          </div>
                                        ))}
                                      </td>
                                      <td>{fmt(term.factor)}</td>
                                      <td>{fmt(term.contribution)}</td>
                                    </tr>
                                  ))}
                                </tbody>
                              </table>
                            </div>
                          </>
                        )}
                        {s.table.count === 0 && (
                          <p className="st-term-count">
                            No input cells overlap this coordinate interval.
                          </p>
                        )}
                      </>
                    )}
                    <details className="st-equation" open={index === 0}>
                      <summary>Node equation</summary>
                      <code>{s.equation}</code>
                    </details>
                  </li>
                );
              })}
            </ol>
            {result.trace.truncated && (
              <p className="st-hint">
                Showing the first {result.trace.steps.length} distinct node evaluations. Inspect an input
                to follow its remaining path.
              </p>
            )}
          </>
        )
      )}
    </section>
  );
}
