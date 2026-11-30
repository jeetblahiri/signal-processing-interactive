import { useRef, useState, type FormEvent } from 'react';
import { SlidersHorizontal } from 'lucide-react';
import type { Experiment, Viewport } from '../../lib/signal-engine/types';
import { validateViewport } from '../../lib/workspace/persistence';

export default function RecordWindow({
  exp,
  onView,
}: {
  exp: Experiment;
  onView: (v: Viewport) => void;
}) {
  const { view, domain } = exp;
  const discrete = domain === 'dt';
  const [low, setLow] = useState(String(view.xMin)),
    [high, setHigh] = useState(String(view.xMax));
  const [error, setError] = useState('');
  const panel = useRef<HTMLDetailsElement>(null);
  function apply(e: FormEvent) {
    e.preventDefault();
    try {
      if (!low.trim() || !high.trim()) throw new Error('Enter both ends of the observation window.');
      const next = { ...view, xMin: Number(low), xMax: Number(high) };
      validateViewport(next, domain);
      if (discrete && Math.ceil(next.xMin) > Math.floor(next.xMax))
        throw new Error('Include at least one integer sample in this frequency record.');
      setError('');
      onView(next);
      if (panel.current) panel.current.open = false;
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Enter a valid time window.');
    }
  }
  return (
    <details ref={panel} className="record-window">
      <summary>
        <SlidersHorizontal size={13} />
        Edit observation window
      </summary>
      <form onSubmit={apply}>
        <label>
          {discrete ? 'Minimum index' : 'Start time (s)'}
          <input
            type="number"
            step="any"
            required
            value={low}
            onChange={(e) => setLow(e.target.value)}
          />
        </label>
        <label>
          {discrete ? 'Maximum index' : 'End time (s)'}
          <input
            type="number"
            step="any"
            required
            value={high}
            onChange={(e) => setHigh(e.target.value)}
          />
        </label>
        <button type="submit" className="button mini">
          Apply time window
        </button>
        {error && (
          <p className="record-error" role="alert">
            {error}
          </p>
        )}
      </form>
    </details>
  );
}
