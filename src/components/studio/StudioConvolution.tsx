'use client';
import { useMemo, useState, type FormEvent } from 'react';
import { BookOpen, Plus, SlidersHorizontal } from 'lucide-react';
import ConvolutionWorkbench from '../visualizations/ConvolutionWorkbench';
import { workedConvolution } from '../../lib/curriculum/convolution-lab';
import type { Experiment } from '../../lib/signal-engine/types';
import type { StudioInstruments } from '../../lib/workspace/instruments';
import {
  configureConvolution,
  convolutionPosition,
  currentConvolution,
  isConvolutionNode,
  showConvolution,
  type ConvolutionNode,
} from '../../lib/workspace/convolution';

type Props = {
  exp: Experiment;
  onCommit: (next: Experiment) => void;
  onSettings: (next: StudioInstruments) => void;
};

function PairEditor({
  exp,
  node,
  save,
  close,
}: {
  exp: Experiment;
  node?: ConvolutionNode;
  save: (next: Experiment) => void;
  close: () => void;
}) {
  const inputs = (node ? exp.nodes.slice(0, exp.nodes.indexOf(node)) : exp.nodes).filter(
    (n) => n.domain === exp.domain,
  );
  const discrete = exp.domain === 'dt';
  const leftDefault = node?.expression.left ?? exp.selected ?? inputs[0]?.id ?? '';
  const [left, setLeft] = useState(leftDefault);
  const [right, setRight] = useState(
    node?.expression.right ?? inputs.find((n) => n.id !== left)?.id ?? left,
  );
  const w = node?.expression.window;
  const start = discrete ? Math.ceil(exp.view.xMin) : exp.view.xMin;
  const end = discrete
    ? Math.max(start, Math.min(start + 511, Math.floor(exp.view.xMax)))
    : exp.view.xMax;
  const [lo, setLo] = useState(String(w?.min ?? start));
  const [hi, setHi] = useState(String(w?.max ?? end));
  const [count, setCount] = useState(String(w?.cells ?? 128));
  const [error, setError] = useState('');
  const choices = inputs.map((n) => (
    <option value={n.id} key={n.id}>
      {n.symbol} · {n.name}
    </option>
  ));
  function submit(event: FormEvent) {
    event.preventDefault();
    try {
      const min = Number(lo),
        max = Number(hi);
      save(
        configureConvolution(
          exp,
          left,
          right,
          { min, max, cells: discrete ? max - min + 1 : Number(count) },
          node?.id,
        ),
      );
      close();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'The convolution could not be constructed.');
    }
  }
  return (
    <form className="conv-pair-editor" aria-label="Convolution setup" onSubmit={submit}>
      <label>
        Input x
        <select aria-label="Input x" value={left} onChange={(e) => setLeft(e.target.value)}>
          {choices}
        </select>
      </label>
      <label>
        Kernel h
        <select aria-label="Kernel h" value={right} onChange={(e) => setRight(e.target.value)}>
          {choices}
        </select>
      </label>
      <div className="conv-record-settings">
        <label>
          Record start{discrete ? '' : ' (s)'}
          <input
            required
            type="number"
            step={discrete ? 1 : 'any'}
            min={-1e12}
            max={1e12}
            value={lo}
            onChange={(e) => setLo(e.target.value)}
          />
        </label>
        <label>
          Record end{discrete ? '' : ' (s)'}
          <input
            required
            type="number"
            step={discrete ? 1 : 'any'}
            min={-1e12}
            max={1e12}
            value={hi}
            onChange={(e) => setHi(e.target.value)}
          />
        </label>
        {!discrete && (
          <label>
            Midpoint cells
            <input
              required
              type="number"
              min={1}
              max={512}
              step={1}
              value={count}
              onChange={(e) => setCount(e.target.value)}
            />
          </label>
        )}
      </div>
      <p>Both inputs are zero outside this record.</p>
      {error && (
        <p className="field-error" role="alert">
          {error}
        </p>
      )}
      <div className="conv-editor-actions">
        <button className="button primary" type="submit">
          {node ? 'Apply changes' : 'Add convolution'}
        </button>
        <button className="button" type="button" onClick={close}>
          Cancel
        </button>
      </div>
    </form>
  );
}

export default function StudioConvolution({ exp, onCommit, onSettings }: Props) {
  const [editor, setEditor] = useState<'new' | 'edit' | null>(null);
  const worked = useMemo(() => workedConvolution(exp.domain), [exp.domain]);
  const outputs = exp.nodes.filter(isConvolutionNode).filter((n) => n.domain === exp.domain);
  const target = currentConvolution(exp);
  const example = currentConvolution(worked)!;
  const node = target ?? example;
  const config = exp.instruments ?? {};
  const position = convolutionPosition(
    node.expression.window,
    exp.domain,
    config.convolutionPosition ?? (target ? undefined : worked.instruments?.convolutionPosition),
  );
  return (
    <div className="studio-convolution">
      <div className="conv-setup-bar">
        {target ? (
          <label>
            Convolution output
            <select
              aria-label="Convolution output"
              value={target.id}
              onChange={(e) => {
                const chosen = outputs.find((n) => n.id === e.target.value)!;
                setEditor(null);
                onCommit(showConvolution(exp, chosen));
              }}
            >
              {outputs.map((n) => (
                <option key={n.id} value={n.id}>
                  {n.symbol} · {n.name}
                </option>
              ))}
            </select>
          </label>
        ) : (
          <span className="conv-example-label">
            <BookOpen size={16} />
            Worked example · {worked.title}
          </span>
        )}
        <div className="conv-actions">
          {target && (
            <button
              className="button mini"
              aria-pressed={editor === 'edit'}
              onClick={() => setEditor(editor === 'edit' ? null : 'edit')}
            >
              <SlidersHorizontal size={13} />
              Edit inputs
            </button>
          )}
          {exp.nodes.some((n) => n.domain === exp.domain) && (
            <button
              className="button mini"
              aria-pressed={editor === 'new'}
              onClick={() => setEditor(editor === 'new' ? null : 'new')}
            >
              <Plus size={14} />
              Use rack signals
            </button>
          )}
          {!target && (
            <button
              className="button mini"
              title="Open this example in the rack. Undo restores your workspace."
              onClick={() => {
                const next = showConvolution(worked, example, position);
                onCommit({
                  ...next,
                  instruments: {
                    ...next.instruments,
                    convolutionMode: config.convolutionMode ?? 'explore',
                    convolutionOrientation: config.convolutionOrientation ?? 'slide',
                  },
                });
                setEditor(null);
              }}
            >
              Open worked experiment
            </button>
          )}
        </div>
      </div>
      {editor && (
        <PairEditor
          key={editor + (target?.id ?? '')}
          exp={exp}
          node={editor === 'edit' ? target : undefined}
          save={onCommit}
          close={() => setEditor(null)}
        />
      )}
      <ConvolutionWorkbench
        key={(target ? 'rack-' : 'example-') + node.id}
        exp={target ? exp : worked}
        targetId={node.id}
        position={position}
        onPositionChange={(t) =>
          onSettings({ ...config, convolutionPosition: t, convolutionTarget: target?.id })
        }
        mode={config.convolutionMode ?? 'explore'}
        orientation={config.convolutionOrientation ?? 'slide'}
        onOrientationChange={(convolutionOrientation) =>
          onSettings({ ...config, convolutionOrientation })
        }
        onModeChange={(convolutionMode) => onSettings({ ...config, convolutionMode })}
      />
    </div>
  );
}
