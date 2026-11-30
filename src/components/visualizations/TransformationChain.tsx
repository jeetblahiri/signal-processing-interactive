'use client';

import { useEffect, useId, useMemo, useState } from 'react';
import { Check, ChevronLeft, ChevronRight, Eye, RotateCcw } from 'lucide-react';
import type { Experiment, Point, SignalNode, Viewport } from '../../lib/signal-engine/types.ts';
import {
  chainStages,
  chainProbe,
  chainProbeAt,
  gradeChainValue,
  type ChainProbe,
  type ChainStage,
} from '../../lib/signal-engine/chain.ts';
import { chainChoices } from '../../lib/signal-engine/chain-choices.ts';
import Waveform from './Waveform';
import './transformation-chain.css';

type Mode = 'explore' | 'predict';
type Props = {
  exp: Experiment;
  targetId: string;
  initialMode?: Mode;
  mode?: Mode;
  onModeChange?: (mode: Mode) => void;
  stageId?: string;
  onStageChange?: (stageId: string) => void;
  onView: (view: Viewport) => void;
};
type Choice = ReturnType<typeof chainChoices>[number];
type Answer = {
  method: 'shape' | 'value';
  choice: string | null;
  text: string;
  status: 'ready' | 'wrong' | 'correct' | 'revealed';
};
const roleColors = { left: '#60d8c3', right: '#ffc378', out: '#b59bff', original: '#83bbff' };
const blank = (): Answer => ({ method: 'shape', choice: null, text: '', status: 'ready' });
const format = (n: number) =>
  Number.isFinite(n) ? String(Number(n.toPrecision(8))).replaceAll('-', '−') : 'undefined';
const exact = (n: number) => String(n).replaceAll('-', '−');
const call = (symbol: string, x: number, dt: boolean) =>
  symbol + (dt ? '[' + exact(x) + ']' : '(' + exact(x) + ')');

function uniqueSourceAncestors(stages: ChainStage[]) {
  const sources = new Map<string, SignalNode | null>();
  for (const s of stages) {
    if (!s.inputs.length) {
      sources.set(s.node.id, s.node);
      continue;
    }
    const source = sources.get(s.inputs[0].id);
    sources.set(
      s.node.id,
      source && s.inputs.every((p) => sources.get(p.id)?.id === source.id) ? source : null,
    );
  }
  return sources;
}

function quickLabel(node: SignalNode) {
  const e = node.expression;
  if (e.kind === 'source')
    return e.generator.replace(/([A-Z])/g, ' $1').replace(/^./, (c) => c.toUpperCase());
  return {
    gain: 'Gain',
    offset: 'Offset',
    shift: 'Time shift',
    reverse: 'Reverse',
    scale: 'Time scale',
    expand: 'Expand',
    even: 'Even part',
    odd: 'Odd part',
    derivative: 'Derivative',
    difference: 'Difference',
    integral: 'Integral',
    accumulate: 'Accumulate',
    periodize: 'Repeat',
    add: 'Sum',
    subtract: 'Subtract',
    multiply: 'Product',
    convolve: 'Convolve',
  }[e.op];
}

function wrongHint(
  choices: Choice[],
  answer: Answer,
  numeric: boolean,
  probe: ReturnType<typeof chainProbe>,
  dt: boolean,
) {
  if (numeric && probe) {
    const text = answer.text.trim().replaceAll('−', '-'),
      guess = Number(text);
    if (!Number.isFinite(guess) || !/^[-+]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[-+]?\d+)?$/i.test(text))
      return 'Enter a signed decimal or a number in scientific notation.';
    return (
      'The entered value is ' +
      (guess > probe.value ? 'higher' : 'lower') +
      ' than the computed output. Recheck the input coordinates and the order of the operation.'
    );
  }
  const i = choices.findIndex((c) => c.id === answer.choice),
    selected = choices[i],
    correct = choices.find((c) => c.correct);
  if (!selected || !correct) return 'Review the inputs and try again.';
  let strongest: Point | undefined,
    largestGap = 0;
  for (let k = 0; k < selected.points.length; k++) {
    const a = selected.points[k],
      b = correct.points[k];
    if (!b || a.x !== b.x || !Number.isFinite(a.y) || !Number.isFinite(b.y)) continue;
    const gap = Math.abs(a.y - b.y);
    if (gap > largestGap) {
      strongest = a;
      largestGap = gap;
    }
  }
  if (!strongest) return 'Check the stage input again at one of the plotted coordinates.';
  return (
    'Waveform ' +
    String.fromCharCode(65 + i) +
    ' differs at ' +
    (dt ? 'n' : 't') +
    ' = ' +
    exact(strongest.x) +
    (dt ? '' : ' s') +
    ', where your choice gives ' +
    format(strongest.y) +
    '. Apply the operation at that coordinate and compare.'
  );
}

function stageOverlay(
  exp: Experiment,
  stage: ChainStage,
  visibleOutput: boolean,
  original?: SignalNode,
): Experiment {
  const roles = new Map<string, { color: string; name: string }>();
  const ins = stage.inputs;
  if (original)
    roles.set(original.id, { color: roleColors.original, name: 'Original · ' + original.symbol });
  if (ins.length) {
    const both = ins.length === 2 && ins[0].id === ins[1].id;
    roles.set(ins[0].id, {
      color: roleColors.left,
      name: (both ? 'Both inputs' : ins.length === 2 ? 'Left input' : 'Input') + ' · ' + ins[0].symbol,
    });
    if (ins.length === 2 && !both)
      roles.set(ins[1].id, { color: roleColors.right, name: 'Right input · ' + ins[1].symbol });
  }
  if (visibleOutput)
    roles.set(stage.node.id, {
      color: roleColors.out,
      name: (ins.length ? 'Output' : 'Source') + ' · ' + stage.node.symbol,
    });
  const hidden = exp.nodes.filter((n) => !roles.has(n.id)).map((n) => ({ ...n, visible: false }));
  const byId = new Map(exp.nodes.map((n) => [n.id, n]));
  const shown: SignalNode[] = Array.from(roles, ([id, style]) => ({
    ...byId.get(id)!,
    ...style,
    visible: true,
  }));
  return {
    ...exp,
    domain: stage.node.domain,
    nodes: [...hidden, ...shown],
    selected: visibleOutput ? stage.node.id : (ins[0]?.id ?? null),
  };
}

type PreviewScale = { divisor: number; low: number; high: number };
function commonAmplitude(choices: Choice[]): PreviewScale {
  let min = 0,
    max = 0;
  for (const choice of choices)
    for (const p of choice.points)
      if (Number.isFinite(p.y)) {
        min = Math.min(min, p.y);
        max = Math.max(max, p.y);
      }
  const divisor = Math.max(-min, max) || 1;
  return min === max
    ? { divisor, low: -1, high: 1 }
    : { divisor, low: min / divisor, high: max / divisor };
}
function ChoicePlot({
  points,
  scale,
  view,
  dt,
}: {
  points: Point[];
  scale: PreviewScale;
  view: Viewport;
  dt: boolean;
}) {
  const width = 226,
    height = 94,
    left = 9,
    right = 217,
    top = 7,
    bottom = 86;
  const px = (x: number) => left + ((right - left) * (x - view.xMin)) / (view.xMax - view.xMin);
  const py = (y: number) =>
    bottom - ((bottom - top) * (y / scale.divisor - scale.low)) / (scale.high - scale.low);
  const path: string[] = [];
  let connected = false;
  for (const p of points) {
    if (!Number.isFinite(p.x) || !Number.isFinite(p.y)) {
      connected = false;
      continue;
    }
    const x = px(p.x).toFixed(2),
      y = py(p.y).toFixed(2);
    path.push(dt ? 'M' + x + ',' + py(0).toFixed(2) + 'V' + y : (connected ? 'L' : 'M') + x + ',' + y);
    connected = true;
  }
  return (
    <svg
      className="tc-spark"
      viewBox={'0 0 ' + width + ' ' + height}
      aria-hidden="true"
      focusable="false"
    >
      <g stroke="#32394b" strokeWidth={0.7}>
        {[0.25, 0.5, 0.75].map((f) => (
          <g key={f}>
            <path d={'M' + (left + (right - left) * f) + ' ' + top + 'V' + bottom} />
            <path d={'M' + left + ' ' + (top + (bottom - top) * f) + 'H' + right} />
          </g>
        ))}
      </g>
      <path d={'M' + left + ' ' + py(0) + 'H' + right} stroke="#626c82" strokeWidth={1} />
      {view.xMin <= 0 && view.xMax >= 0 && (
        <path d={'M' + px(0) + ' ' + top + 'V' + bottom} stroke="#626c82" strokeWidth={1} />
      )}
      <path
        d={path.join('')}
        stroke={roleColors.out}
        strokeWidth={1.8}
        strokeLinejoin="round"
        strokeLinecap="round"
        fill="none"
      />
      {dt &&
        points.length <= 65 &&
        points
          .filter((p) => Number.isFinite(p.y))
          .map((p, i) => <circle key={i} cx={px(p.x)} cy={py(p.y)} r={2.3} fill={roleColors.out} />)}
    </svg>
  );
}
function ShapeChoices({
  choices,
  value,
  onChange,
  view,
  dt,
}: {
  choices: Choice[];
  value: string | null;
  onChange: (id: string) => void;
  view: Viewport;
  dt: boolean;
}) {
  const id = useId(),
    scale = useMemo(() => commonAmplitude(choices), [choices]);
  return (
    <fieldset className="tc-shapes">
      <legend>Which waveform is the output?</legend>
      <div className="tc-shape-grid">
        {choices.map((c, i) => {
          const letter = String.fromCharCode(65 + i),
            description = id + '-' + i;
          return (
            <label key={c.id} className={'tc-choice' + (c.id === value ? ' selected' : '')}>
              <span>
                <input
                  name={id}
                  type="radio"
                  aria-label={'Waveform ' + letter}
                  aria-describedby={description}
                  checked={c.id === value}
                  onChange={() => onChange(c.id)}
                />
                Waveform {letter}
              </span>
              <ChoicePlot points={c.points} view={view} scale={scale} dt={dt} />
              <small id={description} className="tc-sr">
                {c.description}
              </small>
            </label>
          );
        })}
      </div>
      <p className="tc-caption">
        Shared axes · {dt ? 'n' : 't'} ∈ [{format(view.xMin)}, {format(view.xMax)}]{dt ? '' : ' s'} ·
        amplitude [{format(scale.low * scale.divisor)}, {format(scale.high * scale.divisor)}]
      </p>
    </fieldset>
  );
}
function StageEquations({
  stage,
  stages,
  output,
}: {
  stage: ChainStage;
  stages: ChainStage[];
  output: boolean;
}) {
  const equations = new Map(stages.map((s) => [s.node.id, s.localEquation]));
  const same = stage.inputs.length === 2 && stage.inputs[0].id === stage.inputs[1].id;
  const inputs = same ? stage.inputs.slice(0, 1) : stage.inputs;
  return (
    <section className="tc-equations" aria-label={output ? 'Stage equations' : 'Stage input equations'}>
      {inputs.map((n, i) => (
        <div key={n.id}>
          <span>
            <i style={{ background: i === 0 ? roleColors.left : roleColors.right }} />
            {same
              ? 'Both input slots'
              : inputs.length === 2
                ? i
                  ? 'Right input'
                  : 'Left input'
                : 'Before'}
          </span>
          <code>{equations.get(n.id)}</code>
        </div>
      ))}
      {output && (
        <div>
          <span>
            <i style={{ background: roleColors.out }} />
            {inputs.length ? 'After' : 'Source definition'}
          </span>
          <code>{stage.localEquation}</code>
        </div>
      )}
      {output && stage.sourceEquation && stage.sourceEquation !== stage.localEquation && (
        <div>
          <span>In source coordinates</span>
          <code>{stage.sourceEquation}</code>
        </div>
      )}
    </section>
  );
}

function PointReadout({
  stage,
  probe,
  at,
}: {
  stage: ChainStage;
  probe: ChainProbe | null;
  at: number | null;
}) {
  const dt = stage.node.domain === 'dt';
  const position = (x: number) => (dt ? 'sample index n = ' : 't = ') + exact(x) + (dt ? '' : ' s');
  if (!probe)
    return (
      <p role="status">
        No finite point reading {at === null ? 'in this observation window' : 'at ' + position(at)}.
      </p>
    );
  const { inputValues: reads, contributions } = probe;
  const reading = (read: ChainProbe['inputValues'][number]) =>
    call(read.symbol, read.at, dt) + ' = ' + format(read.value);
  const operands = stage.inputs.length;
  return (
    <div className="tc-point-body" aria-label="Point explanation">
      <p>
        Output at {position(probe.at)}{' '}
        <strong>
          <code>
            {call(stage.node.symbol, probe.at, dt)} = {format(probe.value)}
          </code>
        </strong>
      </p>
      {reads.length > 0 && (
        <p className="tc-point-units">Input {dt ? 'sample indices' : 'coordinates in seconds'}</p>
      )}
      {contributions ? (
        <>
          <p>
            {contributions.total
              ? 'Showing ' +
                contributions.terms.length +
                ' of ' +
                contributions.total +
                ' weighted terms from the stored window.'
              : 'No input terms contribute at this coordinate.'}
          </p>
          {!!contributions.total && (
            <div className="tc-point-table">
              <table aria-label="Sampled contributions">
                <thead>
                  <tr>
                    <th>Input readings</th>
                    <th>Weight</th>
                    <th>Weighted term</th>
                  </tr>
                </thead>
                <tbody>
                  {contributions.terms.map((term, i) => (
                    <tr key={i}>
                      <td>
                        {reads.slice(i * operands, (i + 1) * operands).map((r, j) => (
                          <code key={j}>{reading(r)}</code>
                        ))}
                      </td>
                      <td>{format(term.weight)}</td>
                      <td>{format(term.value)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </>
      ) : reads.length ? (
        <ul>
          {reads.map((r, i) => (
            <li key={i}>
              {r.role} · <code>{reading(r)}</code>
            </li>
          ))}
        </ul>
      ) : (
        <p>This stage returns the value at this coordinate without reading an input sample.</p>
      )}
    </div>
  );
}

function Player(props: Props & { stages: ChainStage[] }) {
  const {
    exp,
    targetId,
    initialMode = 'explore',
    mode: externalMode,
    onModeChange,
    stageId,
    onStageChange,
    onView,
    stages,
  } = props;
  const [localMode, setLocalMode] = useState<Mode>(initialMode),
    mode = externalMode ?? localMode;
  const [showOriginal, setShowOriginal] = useState(false);
  const sources = useMemo(() => uniqueSourceAncestors(stages), [stages]);
  const [localStage, setLocalStage] = useState(stages[0].node.id);
  const index = Math.max(
      0,
      stages.findIndex((s) => s.node.id === (stageId ?? localStage)),
    ),
    stage = stages[index];
  const dt = stage.node.domain === 'dt',
    source = stage.inputs.length === 0;
  const fingerprint = useMemo(
    () =>
      JSON.stringify(stages.map((s) => [s.node.id, s.node.symbol, s.node.domain, s.node.expression])),
    [stages],
  );
  const view = exp.view;
  const context = useMemo(
    () => JSON.stringify([targetId, exp.title, mode, fingerprint, view]),
    [exp.title, targetId, mode, fingerprint, view],
  );
  const [book, setBook] = useState<{ context: string; answers: Map<string, Answer> }>({
    context,
    answers: new Map(),
  });
  // A changed record invalidates its previous predictions before an answer can be displayed.
  useEffect(() => {
    setBook((old) => (old.context === context ? old : { context, answers: new Map() }));
  }, [context]);
  const answer = (book.context === context ? book.answers.get(stage.node.id) : undefined) ?? blank();
  const reviewed = answer.status === 'correct' || answer.status === 'revealed',
    question = mode === 'predict' && !source;
  const visibleOutput = !question || reviewed;
  const [point, setPoint] = useState<{ context: string; id: string; at: number | null } | null>(null);
  const canExplain = visibleOutput && !source;
  const pointOpen = canExplain && point?.context === context && point.id === stage.node.id;
  const pointAt = pointOpen ? point.at : null;
  function explainPoint(at: number | null) {
    setPoint({ context, id: stage.node.id, at });
  }
  function update(patch: Partial<Answer>) {
    if (patch.status === 'ready') setPoint(null);
    setBook((prev) => {
      const answers = new Map(prev.context === context ? prev.answers : []);
      answers.set(stage.node.id, { ...(answers.get(stage.node.id) ?? blank()), ...patch });
      return { context, answers };
    });
  }
  function go(n: number) {
    const next = stages[n];
    if (!next) return;
    setPoint(null);
    setLocalStage(next.node.id);
    onStageChange?.(next.node.id);
  }
  function changeMode(next: Mode) {
    if (next === mode) return;
    setPoint(null);
    setBook({ context, answers: new Map() });
    setLocalMode(next);
    onModeChange?.(next);
  }
  function replay() {
    setShowOriginal(false);
    setBook({ context, answers: new Map() });
    go(0);
  }
  const origin = sources.get(stage.node.id);
  const optionalOriginal =
    visibleOutput &&
    origin &&
    stage.node.id !== origin.id &&
    !stage.inputs.some((n) => n.id === origin.id)
      ? origin
      : undefined;
  const original = showOriginal ? optionalOriginal : undefined;
  const projection = useMemo(
    () => stageOverlay(exp, stage, visibleOutput, original),
    [exp, stage, visibleOutput, original],
  );
  const choices = useMemo(
    () => (question && !reviewed ? chainChoices(exp.nodes, stage.node.id, view) : []),
    [question, reviewed, exp.nodes, stage.node.id, view],
  );
  const probe = useMemo(
    () => (question ? chainProbe(exp.nodes, stage.node.id, view) : null),
    [question, exp.nodes, stage.node.id, view],
  );
  const pointProbe = useMemo(() => {
    if (!pointOpen) return null;
    if (pointAt !== null) return chainProbeAt(exp.nodes, stage.node.id, pointAt);
    return question ? probe : chainProbe(exp.nodes, stage.node.id, view);
  }, [pointOpen, pointAt, question, probe, exp.nodes, stage.node.id, view]);
  const serial = stages.every((s, i) =>
    i === 0 ? s.inputs.length === 0 : s.inputs.length === 1 && s.inputs[0].id === stages[i - 1].node.id,
  );
  const hasShapes = choices.length >= 2,
    method = hasShapes ? (probe ? answer.method : 'shape') : 'value';
  const canCheck =
    method === 'shape'
      ? choices.some((c) => c.id === answer.choice)
      : !!probe && answer.text.trim() !== '';
  const valueLabel = probe ? call(stage.node.symbol, probe.at, dt) : '';
  function check() {
    if (!canCheck) return;
    const correct =
      method === 'shape'
        ? choices.find((c) => c.id === answer.choice)?.correct === true
        : !!probe && gradeChainValue(answer.text, probe.value);
    update({ status: correct ? 'correct' : 'wrong' });
  }
  return (
    <section className="tc-player" aria-label="Transformation chain" data-stage-id={stage.node.id}>
      <div className="tc-bar">
        <div className="tc-modes" role="group" aria-label="Chain mode">
          <button
            type="button"
            aria-label="Explore chain"
            aria-pressed={mode === 'explore'}
            onClick={() => changeMode('explore')}
          >
            Explore
          </button>
          <button
            type="button"
            aria-label="Predict chain"
            aria-pressed={mode === 'predict'}
            onClick={() => changeMode('predict')}
          >
            Predict
          </button>
        </div>
        <button
          type="button"
          className="tc-btn"
          aria-label="Replay chain"
          onClick={replay}
          disabled={stages.length === 1}
        >
          <RotateCcw size={14} />
          Replay
        </button>
      </div>
      <div className="tc-track">
        <label>
          Stage
          <select
            aria-label="Choose chain stage"
            value={stage.node.id}
            onChange={(e) => go(stages.findIndex((s) => s.node.id === e.target.value))}
          >
            {stages.map((s, i) => (
              <option key={s.node.id} value={s.node.id}>
                {i + 1} · {s.label}
              </option>
            ))}
          </select>
        </label>
        <div className="tc-seek">
          <button
            type="button"
            className="tc-step"
            aria-label="Previous chain stage"
            disabled={index === 0}
            onClick={() => go(index - 1)}
          >
            <ChevronLeft />
          </button>
          <input
            aria-label="Seek chain stage"
            type="range"
            min={1}
            max={stages.length}
            step={1}
            value={index + 1}
            aria-valuetext={stage.label}
            disabled={stages.length <= 1}
            onChange={(e) => go(Number(e.target.value) - 1)}
          />
          <span aria-label={'Stage ' + (index + 1) + ' of ' + stages.length}>
            {index + 1} / {stages.length}
          </span>
          <button
            type="button"
            className="tc-step"
            aria-label="Next chain stage"
            disabled={index === stages.length - 1}
            onClick={() => go(index + 1)}
          >
            <ChevronRight />
          </button>
        </div>
      </div>
      {stages.length >= 2 && stages.length <= 7 && (
        <nav
          aria-label={serial ? 'Stage path' : 'Dependency order'}
          className={serial ? 'tc-path' : 'tc-path tc-dependencies'}
        >
          {!serial && <span className="tc-path-caption">Dependency order</span>}
          <ol>
            {stages.map((s, i) => (
              <li key={s.node.id}>
                <button
                  type="button"
                  aria-current={i === index ? 'step' : undefined}
                  aria-label={'Go to stage ' + (i + 1) + ' · ' + s.label}
                  onClick={() => go(i)}
                >
                  <span>{s.node.symbol}</span>
                  {quickLabel(s.node)}
                </button>
              </li>
            ))}
          </ol>
        </nav>
      )}
      {optionalOriginal && (
        <label className="tc-origin">
          <input
            type="checkbox"
            aria-label="Overlay original source"
            checked={showOriginal}
            onChange={(e) => setShowOriginal(e.target.checked)}
          />
          Overlay original source <code>{optionalOriginal.symbol}</code>
        </label>
      )}
      <div className="tc-chart">
        <Waveform
          experiment={projection}
          onView={onView}
          onInspectPoint={canExplain ? explainPoint : undefined}
        />
      </div>
      {canExplain && (
        <details open={pointOpen} className="tc-point">
          <summary
            aria-label="Explain a point"
            onClick={(event) => {
              event.preventDefault();
              if (pointOpen) setPoint(null);
              else explainPoint(null);
            }}
          >
            Explain a point
          </summary>
          {pointOpen && <PointReadout stage={stage} at={pointAt} probe={pointProbe} />}
        </details>
      )}
      {visibleOutput && <p className="tc-explain">{stage.explanation}</p>}
      <StageEquations stage={stage} stages={stages} output={visibleOutput} />
      {mode === 'predict' && source && (
        <p className="tc-caption">
          {stages.length === 1
            ? 'This chain contains a single source.'
            : 'Read the source, then advance to the next stage.'}
        </p>
      )}
      {question && (
        <div className="tc-question" aria-label="Stage prediction">
          {reviewed ? (
            <>
              <p className="tc-feedback done" role="status">
                {answer.status === 'correct' ? <Check size={16} /> : <Eye size={16} />}
                {answer.status === 'correct' ? 'Correct prediction.' : 'Stage output revealed.'}
                {probe && ' ' + valueLabel + ' = ' + format(probe.value) + '.'}
              </p>
              <button
                type="button"
                className="tc-btn"
                aria-label="Retry prediction"
                onClick={() => update(blank())}
              >
                Try this stage again
              </button>
            </>
          ) : (
            <>
              <div className="tc-question-head">
                <h3>Predict the output</h3>
                {hasShapes && probe && (
                  <div className="tc-modes" role="group" aria-label="Prediction format">
                    <button
                      type="button"
                      aria-label="Predict waveform"
                      aria-pressed={method === 'shape'}
                      onClick={() => update({ method: 'shape', status: 'ready' })}
                    >
                      Waveform
                    </button>
                    <button
                      type="button"
                      aria-label="Predict value"
                      aria-pressed={method === 'value'}
                      onClick={() => update({ method: 'value', status: 'ready' })}
                    >
                      Value
                    </button>
                  </div>
                )}
              </div>
              {method === 'shape' ? (
                <ShapeChoices
                  choices={choices}
                  value={answer.choice}
                  view={view}
                  dt={dt}
                  onChange={(choice) => update({ choice, status: 'ready' })}
                />
              ) : probe ? (
                <>
                  <label className="tc-numeric">
                    What is <strong>{valueLabel}</strong>?
                    <input
                      aria-label="Predicted value"
                      inputMode="decimal"
                      type="text"
                      value={answer.text}
                      onChange={(e) => update({ text: e.target.value, status: 'ready' })}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          check();
                        }
                      }}
                    />
                  </label>
                  {probe.inputValues.length > 0 && (
                    <details className="tc-reads">
                      <summary>Input readings at the required coordinates</summary>
                      <ul>
                        {probe.inputValues.map((r, i) => (
                          <li key={i}>
                            {r.role} ·{' '}
                            <code>
                              {call(r.symbol, r.at, dt)} = {exact(r.value)}
                            </code>
                          </li>
                        ))}
                      </ul>
                    </details>
                  )}
                  <p className="tc-caption">
                    Accepted within 0.5% of the expected value, or ±10⁻¹² at zero.
                  </p>
                </>
              ) : (
                <p className="tc-caption">
                  This observation window has no finite prediction point. Adjust the axes or reveal the
                  output.
                </p>
              )}
              {answer.status === 'wrong' && (
                <p role="status" className="tc-feedback">
                  {wrongHint(choices, answer, method === 'value', probe, dt)}
                </p>
              )}
              <div className="tc-actions">
                {(hasShapes || probe) && (
                  <button type="button" className="tc-primary" onClick={check} disabled={!canCheck}>
                    Check prediction
                  </button>
                )}
                {answer.status === 'wrong' && (
                  <button
                    type="button"
                    className="tc-btn"
                    aria-label="Retry prediction"
                    onClick={() => update({ ...blank(), method })}
                  >
                    Retry
                  </button>
                )}
                <button
                  type="button"
                  className="tc-btn"
                  aria-label="Reveal stage output"
                  onClick={() => update({ status: 'revealed' })}
                >
                  <Eye size={15} />
                  Reveal output
                </button>
              </div>
            </>
          )}
        </div>
      )}
    </section>
  );
}

export default function TransformationChain(props: Props) {
  const { exp, targetId } = props;
  const result = useMemo(() => {
    if (!targetId || !exp.nodes.some((n) => n.id === targetId))
      return { stages: [], message: 'Select a signal to inspect its construction and transformations.' };
    try {
      return { stages: chainStages(exp.nodes, targetId), message: '' };
    } catch (error) {
      return {
        stages: [],
        message: error instanceof Error ? error.message : 'This chain could not be read.',
      };
    }
  }, [exp.nodes, targetId]);
  if (!result.stages.length)
    return (
      <div className="tc-empty" role="status">
        {result.message}
      </div>
    );
  return (
    <Player
      key={JSON.stringify([targetId, exp.title, props.initialMode])}
      {...props}
      stages={result.stages}
    />
  );
}
