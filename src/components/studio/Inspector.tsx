import { useState, useMemo, type CSSProperties } from 'react';
import { SlidersHorizontal, Activity, GitMerge, GraduationCap, Plus, Check, Sigma } from 'lucide-react';
import type {
  BinaryOp,
  Experiment,
  Params,
  Segment,
  SignalNode,
  UnaryOp,
} from '../../lib/signal-engine/types';
import { paramSpecs, analyze } from '../../lib/signal-engine/index';
import { operationLabel, nodeType, WaveGlyph } from './catalog';
import { readingFor, signalGuide } from '../../lib/curriculum/signal-guide';
import { signalTheory } from '../../lib/curriculum/theory-links';
import type { Programs } from '../../lib/export/index';
import CodeMath from '../export/CodeMath';
import { Modal } from './Modal';
import AdvancedOperations from './AdvancedOperations';
type Props = {
  walking?: boolean;
  predicting?: boolean;
  /** Parameters an open challenge hides. The node's other values are locked. */
  hidden?: string[];
  learn: (lesson: string, section: 'lesson-theory', concept: string) => void;
  /** The Code & Math tab stays open while other signals are selected. */
  showCode: boolean;
  onShowCode: (open: boolean) => void;
  programs: () => Programs;
  openConvolution: () => void;
  commit: (next: Experiment) => void;
  report: (message: string) => void;
  exp: Experiment;
  node?: SignalNode;
  onParams: (p: Params, group?: string) => void;
  finish: () => void;
  unary: (op: UnaryOp, v: number) => void;
  binary: (op: BinaryOp, id: string) => void;
  inspect: (id: string) => void;
  decompose: () => void;
  editOp: (v: number) => void;
};
export const fmt = (n: number, d = 3) =>
  Number.isFinite(n)
    ? Number(n.toFixed(d)).toLocaleString('en-US', { maximumFractionDigits: d, useGrouping: false })
    : 'Unavailable';
function NumberEntry({
  value,
  step = 0.01,
  label,
  submit,
  min,
  max,
  onFinish,
}: {
  value: number;
  step?: number;
  label: string;
  submit: (v: number) => void;
  min?: number;
  max?: number;
  onFinish?: () => void;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  return (
    <input
      className="value-box"
      aria-label={label + ' value'}
      type="number"
      min={min}
      max={max}
      step={step}
      value={draft ?? value}
      onChange={(e) => {
        setDraft(e.target.value);
        const v = e.target.valueAsNumber;
        if (Number.isFinite(v) && (min === undefined || v >= min) && (max === undefined || v <= max))
          submit(v);
      }}
      onBlur={() => {
        setDraft(null);
        onFinish?.();
      }}
      onKeyDown={(e) => {
        if (e.key === 'Enter') e.currentTarget.blur();
      }}
    />
  );
}
function DataEditor({
  node,
  onParams,
  onClose,
}: {
  node: SignalNode;
  onParams: (p: Params) => void;
  onClose: () => void;
}) {
  const source = node.expression;
  if (source.kind !== 'source') throw new Error('Select a source.');
  const seq = source.generator === 'sequence';
  const [raw, setRaw] = useState(() =>
    seq
      ? (source.params.values as number[]).join(', ')
      : (source.params.segments as Segment[])
          .map((s) => [s.start, s.end, s.slope, s.intercept].join(', '))
          .join('\n'),
  );
  const [error, setError] = useState('');
  function submit() {
    try {
      const parse = (s: string) => {
        const v = s.trim();
        if (!v || !Number.isFinite(Number(v))) throw new Error('Each entry must be a finite number.');
        return Number(v);
      };
      const p: Params = seq
        ? {
            values: raw
              .split(/[\s,]+/)
              .filter(Boolean)
              .map(parse),
          }
        : {
            segments: raw
              .trim()
              .split('\n')
              .map((row) => {
                const a = row.split(',').map(parse);
                if (a.length !== 4) throw new Error('Use four numbers on each row.');
                return { start: a[0], end: a[1], slope: a[2], intercept: a[3] };
              }),
          };
      onParams(p);
      onClose();
    } catch (e) {
      setError((e as Error).message);
    }
  }
  return (
    <Modal title={seq ? 'Edit discrete sequence' : 'Edit piecewise signal'} onClose={onClose}>
      <p className="muted">
        {seq
          ? 'Enter the samples in order, separated by commas. Values outside the sequence are zero.'
          : 'Enter one segment per line as start, end, slope, intercept. Each interval includes its start and excludes its end. Elsewhere the signal is zero.'}
      </p>
      <textarea
        aria-label={seq ? 'Sample values' : 'Piecewise segments'}
        rows={6}
        value={raw}
        onChange={(e) => setRaw(e.target.value)}
      />
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
      <button className="primary" onClick={submit}>
        <Check size={15} />
        Apply changes
      </button>
    </Modal>
  );
}
export default function Inspector({
  commit,
  report,
  exp,
  node,
  onParams,
  finish,
  unary,
  binary,
  inspect,
  decompose,
  editOp,
  walking = false,
  predicting = false,
  hidden,
  learn,
  showCode,
  onShowCode,
  programs,
  openConvolution,
}: Props) {
  const [ownTab, setTab] = useState('Parameters'),
    [editing, setEditing] = useState(false),
    [op, setOp] = useState<UnaryOp | BinaryOp>('shift'),
    [value, setValue] = useState('1'),
    [other, setOther] = useState('');
  const source = node?.expression.kind === 'source' ? node.expression : null;
  const tab = showCode && !predicting ? 'Code & Math' : ownTab;
  const math = node && signalTheory(node);
  const bin = op === 'add' || op === 'subtract' || op === 'multiply';
  const opts = exp.nodes.filter((n) => n.domain === node?.domain);
  const selectedOther =
    opts.find((n) => n.id === other)?.id ?? opts.find((n) => n.id !== node?.id)?.id ?? node?.id;
  const props = useMemo(
    () => (node && !predicting ? analyze(exp.nodes, node.id, exp.view.xMin, exp.view.xMax) : null),
    [exp.nodes, node, exp.view.xMin, exp.view.xMax, predicting],
  );
  const noValue = ['reverse', 'even', 'odd'].includes(op);
  const changeOp = (next: UnaryOp | BinaryOp) => {
    setOp(next);
    setValue(
      next === 'shift' && node?.domain === 'ct'
        ? '0.5'
        : next === 'scale' || next === 'expand'
          ? '2'
          : '1',
    );
  };
  return (
    <aside className="panel inspector">
      <header className="panel-head">
        <span className="head-icon">
          <SlidersHorizontal size={17} />
        </span>
        <h2>Inspector</h2>
        {walking && <span className="chain-inspected-label">Current stage</span>}
      </header>
      {!node ? (
        <p className="empty-note">Add or select a signal to inspect it.</p>
      ) : (
        <>
          <div className="inspected">
            <span className="inspect-swatch" style={{ '--trace': node.color } as CSSProperties}>
              {source ? <WaveGlyph generator={source.generator} /> : <GitMerge size={19} />}
            </span>
            <div>
              <strong>{node.name}</strong>
              <small>
                {nodeType(node)} · {node.domain === 'ct' ? 'Continuous' : 'Discrete'}
              </small>
            </div>
            <span className="mono selected-symbol">{node.symbol}</span>
          </div>
          <div className="tab-pair" role="group" aria-label="Inspector views">
            {['Parameters', 'Operations', 'Code & Math'].map((t) => (
              <button
                key={t}
                aria-pressed={tab === t}
                disabled={t === 'Code & Math' && predicting}
                title={
                  t === 'Code & Math' && predicting
                    ? 'Available after you check your prediction'
                    : undefined
                }
                onClick={() => {
                  onShowCode(t === 'Code & Math');
                  if (t !== 'Code & Math') setTab(t);
                }}
              >
                {t}
              </button>
            ))}
          </div>
          {tab === 'Code & Math' ? (
            <CodeMath title={node.name} build={programs} />
          ) : tab === 'Parameters' ? (
            <div className="param-area">
              {source && hidden ? (
                <>
                  <dl className="locked-params">
                    {paramSpecs(source.generator, node.domain).map((spec) => (
                      <div key={spec.key}>
                        <dt>{spec.label}</dt>
                        <dd>
                          {hidden.includes(spec.key)
                            ? 'Hidden'
                            : fmt(source.params[spec.key] as number, 6) +
                              (spec.unit ? ' ' + spec.unit : '')}
                        </dd>
                      </div>
                    ))}
                  </dl>
                  <p className="parameter-note">
                    Submit your prediction to reveal and edit these values.
                  </p>
                </>
              ) : source ? (
                <>
                  {paramSpecs(source.generator, node.domain).map((spec) => {
                    const v = source.params[spec.key] as number;
                    const sliderMin = Math.min(v, spec.min),
                      sliderMax = Math.max(v, spec.max);
                    return (
                      <div className="param" key={spec.key}>
                        <div className="param-line">
                          <label htmlFor={'slider-' + spec.key}>{spec.label}</label>
                          <div className="number-unit">
                            <NumberEntry
                              value={v}
                              step={spec.step}
                              label={spec.label}
                              onFinish={finish}
                              submit={(n) => onParams({ [spec.key]: n }, 'field-' + node.id + spec.key)}
                            />
                            {spec.unit && <small>{spec.unit}</small>}
                          </div>
                        </div>
                        <input
                          id={'slider-' + spec.key}
                          type="range"
                          min={sliderMin}
                          max={sliderMax}
                          step={spec.step}
                          value={v}
                          style={
                            {
                              '--fill': ((v - sliderMin) / (sliderMax - sliderMin)) * 100 + '%',
                            } as CSSProperties
                          }
                          onChange={(e) =>
                            onParams(
                              { [spec.key]: e.currentTarget.valueAsNumber },
                              'range-' + node.id + spec.key,
                            )
                          }
                          onPointerUp={finish}
                          onKeyUp={finish}
                          onBlur={finish}
                        />
                        <div className="range-ends">
                          <span>{sliderMin}</span>
                          <span>
                            {sliderMax}
                            {spec.unit ? ' ' + spec.unit : ''}
                          </span>
                        </div>
                      </div>
                    );
                  })}
                  {source.generator === 'impulse' && node.domain === 'ct' && (
                    <p className="parameter-note">
                      This pulse approximates a Dirac impulse. Its width sets the height needed to
                      preserve the chosen area.
                    </p>
                  )}
                  {['uniformNoise', 'gaussianNoise'].includes(source.generator) && (
                    <p className="parameter-note">
                      The seed reproduces the same realization.
                      {node.domain === 'ct' ? ' Each value is held constant for the hold interval.' : ''}
                    </p>
                  )}
                  {(source.generator === 'piecewise' || source.generator === 'sequence') && (
                    <button className="button full" onClick={() => setEditing(true)}>
                      Edit {source.generator === 'sequence' ? 'sample values' : 'segments'}
                    </button>
                  )}
                </>
              ) : (
                <>
                  <div className="eyebrow">Operation inputs</div>
                  {(node.expression.kind === 'unary'
                    ? [node.expression.input]
                    : node.expression.kind === 'binary'
                      ? [node.expression.left, node.expression.right]
                      : []
                  ).map((id, i) => (
                    <button className="input-link" key={i} onClick={() => inspect(id)}>
                      <GitMerge size={14} />
                      {exp.nodes.find((n) => n.id === id)?.name}
                    </button>
                  ))}
                  {node.expression.kind === 'binary' &&
                    node.expression.op === 'convolve' &&
                    exp.instruments?.monitor !== 'convolution' && (
                      <button
                        className="button full"
                        disabled={Boolean(exp.instruments?.challenge) && predicting}
                        onClick={openConvolution}
                      >
                        Inspect convolution
                      </button>
                    )}
                  {node.expression.kind === 'unary' &&
                    ![
                      'even',
                      'odd',
                      'reverse',
                      'difference',
                      'integral',
                      'accumulate',
                      'convolve',
                    ].includes(node.expression.op) && (
                      <div className="param-line">
                        <label>Operation value</label>
                        <NumberEntry
                          label="Operation"
                          value={node.expression.value}
                          step={node.domain === 'dt' ? 1 : 0.1}
                          submit={editOp}
                        />
                      </div>
                    )}
                </>
              )}
            </div>
          ) : (
            <div className="op-area">
              <label>
                Operation
                <select
                  aria-label="Operation"
                  value={op}
                  onChange={(e) => changeOp(e.target.value as UnaryOp | BinaryOp)}
                >
                  <optgroup label="Transform">
                    {(
                      [
                        'gain',
                        'offset',
                        'shift',
                        'reverse',
                        'scale',
                        ...(node.domain === 'dt' ? ['expand'] : []),
                        'even',
                        'odd',
                      ] as UnaryOp[]
                    ).map((o) => (
                      <option key={o} value={o}>
                        {operationLabel(o, node.domain)}
                      </option>
                    ))}
                  </optgroup>
                  <optgroup label="Combine">
                    {(['add', 'subtract', 'multiply'] as BinaryOp[]).map((o) => (
                      <option key={o} value={o}>
                        {operationLabel(o, node.domain)}
                      </option>
                    ))}
                  </optgroup>
                </select>
              </label>
              {bin ? (
                <label>
                  Second signal
                  <select
                    aria-label="Second signal"
                    value={selectedOther}
                    onChange={(e) => setOther(e.target.value)}
                  >
                    {opts.map((n) => (
                      <option value={n.id} key={n.id}>
                        {n.symbol} · {n.name}
                      </option>
                    ))}
                  </select>
                </label>
              ) : (
                !noValue && (
                  <label>
                    {op === 'shift'
                      ? node.domain === 'dt'
                        ? 'Shift (samples)'
                        : 'Shift (seconds)'
                      : op === 'offset'
                        ? 'Offset'
                        : 'Factor'}
                    <input
                      aria-label="Operation value"
                      type="number"
                      value={value}
                      step={
                        node.domain === 'dt' && ['scale', 'expand', 'shift'].includes(op) ? 1 : 'any'
                      }
                      onChange={(e) => setValue(e.target.value)}
                    />
                  </label>
                )
              )}
              <button
                className="primary full"
                disabled={!bin && !noValue && !value.trim()}
                onClick={() =>
                  bin
                    ? binary(op as BinaryOp, selectedOther!)
                    : unary(op as UnaryOp, noValue ? 1 : Number(value))
                }
              >
                <Plus size={15} />
                Apply operation
              </button>
              <button className="text-btn" onClick={decompose}>
                <Sigma size={15} />
                Even / odd decomposition
              </button>
              <AdvancedOperations exp={exp} commit={commit} report={report} />
            </div>
          )}
          {math && (
            <button
              className="text-btn learn-math"
              onClick={() => learn(math.lesson, 'lesson-theory', math.concept)}
            >
              <GraduationCap size={15} />
              Learn the math: {math.concept}
            </button>
          )}
          {!predicting && (
            <>
              <details className="signal-reading">
                <summary>Read this signal</summary>
                {source && <p>{signalGuide[source.generator].description}</p>}
                <p className="reading-value">{readingFor(node)}</p>
              </details>
              <div className="readouts">
                <div className="eyebrow">
                  <Activity size={13} />
                  Window measurements
                </div>
                <dl>
                  <div>
                    <dt>Peak amplitude</dt>
                    <dd>{fmt(props!.peak)}</dd>
                  </div>
                  <div>
                    <dt>RMS amplitude</dt>
                    <dd>{fmt(props!.rms)}</dd>
                  </div>
                  <div>
                    <dt>Periodicity</dt>
                    <dd>{props!.period.replace('Periodic · ', '')}</dd>
                  </div>
                </dl>
              </div>
            </>
          )}
          {editing && source && (
            <DataEditor node={node} onParams={onParams} onClose={() => setEditing(false)} />
          )}
        </>
      )}
    </aside>
  );
}
