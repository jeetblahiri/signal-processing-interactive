'use client';

import { useState } from 'react';
import ListenControls, { PlaybackChoice } from '../audio/ListenControls';
import { DEFAULT_DT_RATE, DEFAULT_SPEED, describeMapping } from '../../lib/audio/render';
import { graphRecord, studioMapping } from '../../lib/audio/sources';
import type { Experiment, SignalNode } from '../../lib/signal-engine/types';

function firstInput(node: SignalNode): string | null {
  const e = node.expression;
  return e.kind === 'unary' ? e.input : e.kind === 'binary' ? e.left : null;
}

/** Hear the selected signal, or compare it with a second signal from the rack. */
export default function StudioListen({
  exp,
  node,
  speed: initialSpeed = DEFAULT_SPEED,
}: {
  exp: Experiment;
  node: SignalNode;
  /** Starting playback speed; an example can ask for real time. */
  speed?: number;
}) {
  const domain = exp.domain;
  const nodes = exp.nodes.filter((n) => n.domain === domain);
  const [compare, setCompare] = useState<string>(() => firstInput(node) ?? '');
  const [speed, setSpeed] = useState<number>(initialSpeed),
    [rate, setRate] = useState<number>(DEFAULT_DT_RATE);
  const other = nodes.find((n) => n.id === compare && n.id !== node.id);
  const mapping = studioMapping(domain, exp.view, { speed, rate });
  const tracks = [
    { key: node.id, label: node.symbol },
    ...(other ? [{ key: other.id, label: other.symbol }] : []),
  ];
  return (
    <ListenControls
      className="studio-listen"
      title="Listen"
      tracks={tracks}
      resetKey={JSON.stringify([exp.nodes, node.id, other?.id, mapping])}
      render={(keys) =>
        keys.map((id) => {
          const n = nodes.find((v) => v.id === id)!;
          return graphRecord(exp.nodes, id, mapping, n.symbol);
        })
      }
      note={
        <>
          {describeMapping(mapping)} Playback starts at the left edge of the view and continues the
          signal past its right edge.
          {other ? ' Both clips share one gain, so their loudness compares fairly.' : ''}
        </>
      }
    >
      <label>
        Compare with
        <select
          aria-label="Compare with"
          value={other?.id ?? ''}
          onChange={(e) => setCompare(e.target.value)}
        >
          <option value="">No second signal</option>
          {nodes
            .filter((n) => n.id !== node.id)
            .map((n) => (
              <option key={n.id} value={n.id}>
                {n.symbol} · {n.name}
              </option>
            ))}
        </select>
      </label>
      <PlaybackChoice domain={domain} speed={speed} rate={rate} onSpeed={setSpeed} onRate={setRate} />
    </ListenControls>
  );
}
