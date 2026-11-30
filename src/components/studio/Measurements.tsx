import { useMemo, useState, type FormEvent } from 'react';
import { Ruler, MousePointer2 } from 'lucide-react';
import type { Experiment, SignalNode } from '../../lib/signal-engine/types';
import { measureInterval } from '../../lib/signal-engine/measurements';
import { currentCursors, validCoordinate } from '../../lib/workspace/instruments';

export const cursorColors = { a: '#fcb879', b: '#77d6ee' } as const;
export function readNumber(n: number | null): string {
  if (n === null || !Number.isFinite(n)) return 'Unavailable';
  if (Object.is(n, -0) || n === 0) return '0';
  const abs = Math.abs(n);
  return abs >= 1e6 || abs < 1e-4 ? n.toExponential(3) : String(Number(n.toPrecision(6)));
}
type Props = {
  exp: Experiment;
  node: SignalNode;
  target: 'a' | 'b';
  setTarget: (t: 'a' | 'b') => void;
  setCoordinate: (t: 'a' | 'b', x: number) => void;
};
function Coordinate({
  label,
  value,
  domain,
  change,
}: {
  label: string;
  value: number;
  domain: Experiment['domain'];
  change: (v: number) => void;
}) {
  const [draft, setDraft] = useState<string | null>(null),
    [error, setError] = useState('');
  function apply(e?: FormEvent) {
    e?.preventDefault();
    if (draft === null) return;
    const v = Number(draft);
    if (draft.trim() === '' || !validCoordinate(v, domain)) {
      setError(
        domain === 'dt' ? 'Enter an integer index within ±10¹².' : 'Enter a finite time within ±10¹² s.',
      );
      return;
    }
    change(v);
    setDraft(null);
    setError('');
  }
  return (
    <form onSubmit={apply}>
      <label>
        {label}
        <input
          type="number"
          aria-label={label}
          step={domain === 'dt' ? 1 : 'any'}
          value={draft ?? value}
          onChange={(e) => {
            setDraft(e.target.value);
            setError('');
          }}
          onBlur={() => apply()}
        />
      </label>
      {error && (
        <span className="error" role="alert">
          {error}
        </span>
      )}
    </form>
  );
}
export default function Measurements({ exp, node, target, setTarget, setCoordinate }: Props) {
  const { a, b } = currentCursors(exp),
    dt = node.domain === 'dt';
  const m = useMemo(() => measureInterval(exp.nodes, node, a, b), [exp.nodes, node, a, b]);
  const suffix = dt ? 'samples' : 's';
  return (
    <section className="panel measure-panel" aria-label="Cursor measurements">
      <header className="panel-head">
        <Ruler size={17} />
        <h2>Cursor measurements</h2>
        <span className="selected-symbol mono">{node.symbol}</span>
      </header>
      <div className="measure-body">
        <div className="cursor-entries">
          {(['a', 'b'] as const).map((k) => (
            <div className="cursor-entry" key={k}>
              <div className="cursor-key" style={{ borderColor: cursorColors[k] }}>
                {k.toUpperCase()}
              </div>
              <Coordinate
                label={'Cursor ' + k.toUpperCase() + (dt ? ' index' : ' time (s)')}
                value={k === 'a' ? a : b}
                domain={node.domain}
                change={(v) => setCoordinate(k, v)}
              />
              <small>
                {node.symbol}
                {dt ? '[n]' : '(t)'} = <b>{readNumber(k === 'a' ? m.first : m.second)}</b>
              </small>
            </div>
          ))}
        </div>
        <div className="pick-cursor">
          <MousePointer2 size={14} />
          <span>Next plot click places</span>
          {(['a', 'b'] as const).map((k) => (
            <button
              key={k}
              className="button mini"
              aria-pressed={target === k}
              onClick={() => setTarget(k)}
            >
              {k.toUpperCase()}
            </button>
          ))}
        </div>
        <dl className="instrument-results">
          {[
            ['B − A', readNumber(m.deltaX) + ' ' + suffix],
            ['Amplitude change', readNumber(m.deltaY)],
            [dt ? 'Slope / sample' : 'Slope / second', readNumber(m.secant)],
            ['Interval energy', readNumber(m.energy)],
            ['Interval RMS', readNumber(m.rms)],
          ].map(([name, value]) => (
            <div key={name}>
              <dt>{name}</dt>
              <dd>{value}</dd>
            </div>
          ))}
        </dl>
        <p className="instrument-note">
          {m.count !== undefined && m.count > 16384
            ? 'The interval exceeds 16,384 samples. Bring the cursors closer to compute energy and RMS.'
            : dt
              ? 'Energy sums squared amplitudes over ' +
                m.count +
                ' integer samples, including both endpoints.'
              : 'Energy measures the integral of squared amplitude between the cursors. RMS uses the same interval.'}{' '}
          {a === b
            ? 'The two cursors coincide, so the secant slope is undefined.'
            : 'The secant slope is the amplitude change divided by B − A.'}
        </p>
      </div>
    </section>
  );
}
