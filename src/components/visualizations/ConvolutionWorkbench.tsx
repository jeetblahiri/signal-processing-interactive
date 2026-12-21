'use client';

import { useEffect, useMemo, useState, type ReactNode } from 'react';
import {
  ArrowLeftRight,
  Check,
  ChevronLeft,
  ChevronRight,
  Eye,
  FlipHorizontal2,
  MoveHorizontal,
  Pause,
  Play,
  RotateCcw,
} from 'lucide-react';
import type { Experiment, Point } from '../../lib/signal-engine/types.ts';
import {
  gradeConvolutionPrediction,
  prepareConvolution,
  type ConvolutionFrame,
  type ConvolutionModel,
} from '../../lib/signal-engine/convolution-workbench.ts';
import { predictionNumber } from '../../lib/signal-engine/prediction-number.ts';
import { readable } from './viewport.ts';
import { CursorLink } from './LinkedCursor';
import ConvolutionPlot, { amplitudeRange, scopeColors } from './ConvolutionPlot';
import './convolution-workbench.css';

type Mode = 'explore' | 'predict';
type Orientation = 'original' | 'flipped' | 'slide';
type Props = {
  exp: Experiment;
  targetId: string;
  position: number;
  onPositionChange: (position: number) => void;
  mode: Mode;
  orientation?: Orientation;
  onOrientationChange?: (orientation: Orientation) => void;
  onModeChange: (mode: Mode) => void;
};
type SessionProps = Omit<Props, 'exp' | 'targetId'> & { model: ConvolutionModel; operands: ReactNode };
type Practice = {
  model: ConvolutionModel;
  position: number;
  text: string;
  status: 'ready' | 'wrong' | 'invalid' | 'correct' | 'revealed';
  checked: Point[];
};
const fmt = (n: number) => (Number.isFinite(n) ? readable(n, 6) : 'undefined');
const interval = (a: number, b: number) => '[' + fmt(a) + ', ' + fmt(b) + ']';
const blankPractice = (model: ConvolutionModel, position: number, checked: Point[] = []): Practice => ({
  model,
  position,
  checked,
  text: '',
  status: 'ready',
});

function TermInspector({
  frame,
  discrete,
  at,
  index,
  setIndex,
  open,
  setOpen,
}: {
  frame: ConvolutionFrame;
  discrete: boolean;
  at: number;
  index: number;
  setIndex: (index: number) => void;
  open: boolean;
  setOpen: (open: boolean) => void;
}) {
  const term = frame.terms[index];
  return (
    <details className="cv-terms" open={open} onToggle={(event) => setOpen(event.currentTarget.open)}>
      <summary>Inspect a product term</summary>
      {!term ? (
        <p>The two cropped records have no overlap at this position.</p>
      ) : (
        <div className="cv-term-detail">
          <label>
            Term {index + 1} of {frame.terms.length}
            <input
              type="range"
              aria-label="Product term"
              min={0}
              max={frame.terms.length - 1}
              step={1}
              disabled={frame.terms.length === 1}
              value={index}
              onChange={(event) => setIndex(Number(event.target.value))}
            />
          </label>
          <div className="cv-term-equation">
            <span>
              {discrete
                ? 'k = ' + fmt(term.from) + ' · n − k = ' + fmt(at - term.from)
                : 'τ ∈ ' + interval(term.from, term.to) + ' s · width ' + fmt(term.weight) + ' s'}
            </span>
            <code>
              {discrete ? 'x[k] × h[n−k]' : 'x(τ) × h(t−τ)'} = {fmt(term.left)} × {fmt(term.right)} ={' '}
              {fmt(term.product)}
            </code>
          </div>
        </div>
      )}
    </details>
  );
}

function ExactPosition({
  at,
  min,
  max,
  discrete,
  onSeek,
  onStart,
}: {
  at: number;
  min: number;
  max: number;
  discrete: boolean;
  onSeek: (value: number) => void;
  onStart: () => void;
}) {
  const [draft, setDraft] = useState<{ base: number; text: string; error: string } | null>(null);
  const text = draft?.base === at ? draft.text : String(at);
  const error = draft?.base === at ? draft.error : '';
  return (
    <form
      className="cv-exact"
      onSubmit={(event) => {
        event.preventDefault();
        const value = predictionNumber(text);
        if (
          value === undefined ||
          (discrete && !Number.isSafeInteger(value)) ||
          value < min ||
          value > max
        ) {
          setDraft({
            base: at,
            text,
            error:
              'Enter ' +
              (discrete ? 'an integer' : 'a finite time') +
              ' from ' +
              fmt(min) +
              ' to ' +
              fmt(max) +
              '.',
          });
          return;
        }
        setDraft(null);
        onSeek(value);
      }}
    >
      <label>
        <span>Exact {discrete ? 'index' : 'time (s)'}</span>
        <input
          aria-label="Exact output position"
          inputMode="decimal"
          autoComplete="off"
          value={text}
          aria-invalid={Boolean(error)}
          onFocus={onStart}
          onChange={(event) => setDraft({ base: at, text: event.target.value, error: '' })}
        />
      </label>
      <button type="submit" className="cv-button" aria-label="Set output position">
        Set
      </button>
      {error && <small role="alert">{error}</small>}
    </form>
  );
}

function OperandKey({ exp, targetId }: Pick<Props, 'exp' | 'targetId'>) {
  const expression = exp.nodes.find((n) => n.id === targetId)?.expression;
  if (expression?.kind !== 'binary') return null;
  return (
    <dl className="cv-operands" aria-label="Convolution operands">
      {(
        [
          ['x', expression.left],
          ['h', expression.right],
        ] as const
      ).map(([role, id]) => {
        const node = exp.nodes.find((n) => n.id === id);
        if (!node) return null;
        const name = node.name.replace(role === 'x' ? /^Input · / : /^Kernel · /, '');
        return (
          <div key={role}>
            <dt aria-label={role === 'x' ? 'Input x' : 'Kernel h'}>{role}</dt>
            <dd>
              <code>{node.symbol}</code> · {name}
            </dd>
          </div>
        );
      })}
    </dl>
  );
}

function ShortCalculation({ frame, discrete }: { frame: ConvolutionFrame; discrete: boolean }) {
  const pairs: { a: number; b: number; end: number }[] = [];
  for (const term of frame.terms) {
    if (term.product === 0) continue;
    const prev = pairs.at(-1);
    if (!discrete && prev && prev.a === term.product && prev.end === term.from) {
      prev.b += term.weight;
      prev.end = term.to;
    } else if (pairs.length === 5) return null;
    else
      pairs.push({
        a: discrete ? term.left : term.product,
        b: discrete ? term.right : term.weight,
        end: term.to,
      });
  }
  if (!pairs.length) return <p className="cv-working">No nonzero products at this position.</p>;
  const factor = (value: number) => (value < 0 ? '(' + fmt(value) + ')' : fmt(value));
  const rounded = (value: number) => Number(fmt(value).replaceAll('−', '-')) !== value;
  const approximate = rounded(frame.value) || pairs.some((p) => rounded(p.a) || rounded(p.b));
  return (
    <div className="cv-working">
      <span>{discrete ? 'Sum of matching sample pairs' : 'Product height × overlap width'}</span>
      <code>
        {pairs.map((p) => factor(p.a) + ' × ' + factor(p.b)).join(' + ')} {approximate ? '≈' : '='}{' '}
        {fmt(frame.value)}
      </code>
    </div>
  );
}

function Session({
  model,
  operands,
  position,
  onPositionChange,
  mode,
  onModeChange,
  orientation = 'slide',
  onOrientationChange,
}: SessionProps) {
  const [playing, setPlaying] = useState(false);
  const [termOpen, setTermOpen] = useState(false);
  const [termIndex, setTermIndex] = useState<number | null>(null);
  const discrete = model.domain === 'dt';
  const w = model.window;
  const lo = 2 * w.min,
    hi = 2 * w.max;
  function normalize(value: number) {
    return Math.min(hi, Math.max(lo, discrete ? Math.round(value) : value));
  }
  const at = normalize(Number.isFinite(position) ? position : 0);
  const step = discrete
    ? 1
    : Math.max(
        model.spacing / 2,
        (hi - lo) / 160,
        Number.EPSILON * Math.max(Math.abs(lo), Math.abs(hi)),
      );
  const frame = useMemo(() => model.frame(at), [model, at]);
  const reflected = useMemo(() => model.frame(0).shifted, [model]);
  const outputScale = useMemo(() => amplitudeRange(model.output), [model]);
  const productScale = useMemo((): [number, number] | undefined => {
    const [xLow, xHigh] = amplitudeRange(frame.input),
      [hLow, hHigh] = amplitudeRange(frame.original);
    const corners = [xLow * hLow, xLow * hHigh, xHigh * hLow, xHigh * hHigh];
    return corners.every(Number.isFinite) ? [Math.min(...corners), Math.max(...corners)] : undefined;
  }, [frame.input, frame.original]);
  const [practice, setPractice] = useState(() => blankPractice(model, at));
  if (practice.model !== model || practice.position !== at)
    setPractice(blankPractice(model, at, practice.model === model ? practice.checked : []));

  const slide = orientation === 'slide',
    predict = mode === 'predict';
  const checked = practice.status === 'correct' || practice.status === 'revealed';
  const visible = slide && (!predict || checked);
  const finite = Number.isFinite(frame.value);
  const coords = discrete
    ? {
        time: 'n',
        input: 'x[k]',
        original: 'h[k]',
        flipped: 'h[−k]',
        shifted: 'h[n−k]',
        axis: 'Summation index k',
        out: 'Output index n',
      }
    : {
        time: 't',
        input: 'x(τ)',
        original: 'h(τ)',
        flipped: 'h(−τ)',
        shifted: 'h(t−τ)',
        axis: 'Integration time τ (s)',
        out: 'Output time t (s)',
      };
  const outputLabel = 'y' + (discrete ? '[' + fmt(at) + ']' : '(' + fmt(at) + ')');
  const term = Math.max(
    0,
    Math.min(frame.terms.length - 1, termIndex ?? frame.terms.findIndex((t) => t.product !== 0)),
  );
  const selectedTerm = termOpen ? frame.terms[term] : null;
  const highlight: [number, number] | undefined = selectedTerm
    ? [selectedTerm.from, selectedTerm.to]
    : undefined;
  const span = w.max - w.min;
  const bounds: [number, number] = slide
    ? [w.min - span, w.max + span]
    : orientation === 'flipped'
      ? [Math.min(w.min, -w.max), Math.max(w.max, -w.min)]
      : [w.min, w.max];
  const outputPoints = predict
    ? practice.checked.filter((p) => p.x < at || (checked && p.x === at))
    : [...model.output.filter((p) => p.x < at), { x: at, y: frame.value }];

  function seek(value: number) {
    setPlaying(false);
    if (Number.isFinite(value)) onPositionChange(normalize(value));
  }
  function next(delta: number) {
    const value = at + delta * step;
    // Snap near a record boundary when a decimal increment accumulated roundoff.
    if (Math.abs(value - hi) < step * 1e-9) return hi;
    if (Math.abs(value - lo) < step * 1e-9) return lo;
    return normalize(value);
  }
  useEffect(() => {
    if (!playing || predict || !slide) return;
    const timer = window.setTimeout(
      () => {
        const value = Math.min(hi, at + step);
        onPositionChange(value);
        if (value >= hi) setPlaying(false);
      },
      discrete ? 320 : 85,
    );
    return () => window.clearTimeout(timer);
  }, [playing, predict, slide, hi, at, step, discrete, onPositionChange]);

  function setPhase(value: Orientation) {
    setPlaying(false);
    onOrientationChange?.(value);
  }
  function mark(revealed: boolean) {
    if (!finite) return;
    if (!revealed && predictionNumber(practice.text) === undefined) {
      setPractice({ ...practice, status: 'invalid' });
    } else if (revealed || gradeConvolutionPrediction(practice.text, frame)) {
      const points = practice.checked.filter((p) => p.x !== at);
      points.push({ x: at, y: frame.value });
      setPractice({ ...practice, status: revealed ? 'revealed' : 'correct', checked: points });
    } else setPractice({ ...practice, status: 'wrong' });
  }
  function retry() {
    setPractice(
      blankPractice(
        model,
        at,
        practice.checked.filter((p) => p.x !== at),
      ),
    );
  }
  return (
    <section
      className="cv-workbench"
      aria-label="Convolution workbench"
      data-position={at}
      data-mode={mode}
      data-orientation={orientation}
      data-current-revealed={visible}
    >
      <header className="cv-head">
        <div>
          <h3>{discrete ? 'Convolution sum' : 'Convolution integral'}</h3>
          <code>{discrete ? 'y[n] = Σₖ x[k] h[n−k]' : 'y(t) = ∫ x(τ) h(t−τ) dτ'}</code>
        </div>
        <div className="cv-switch" role="group" aria-label="Convolution mode">
          {(['explore', 'predict'] as const).map((value) => (
            <button
              type="button"
              key={value}
              aria-pressed={mode === value}
              onClick={() => {
                setPlaying(false);
                onModeChange(value);
              }}
            >
              {value === 'explore' ? 'Explore' : 'Predict'}
            </button>
          ))}
        </div>
      </header>
      {operands}
      <div className="cv-orientation">
        <div className="cv-phases" role="group" aria-label="Kernel orientation">
          <button
            type="button"
            aria-pressed={orientation === 'original'}
            onClick={() => setPhase('original')}
          >
            Original kernel
          </button>
          <button
            type="button"
            aria-pressed={orientation === 'flipped'}
            onClick={() => setPhase('flipped')}
          >
            <FlipHorizontal2 size={14} />
            Flip at zero
          </button>
          <button type="button" aria-pressed={slide} onClick={() => setPhase('slide')}>
            <ArrowLeftRight size={14} />
            Flip &amp; slide
          </button>
        </div>
        <span>
          {orientation === 'original'
            ? coords.original
            : orientation === 'flipped'
              ? coords.flipped
              : coords.shifted}
        </span>
      </div>
      {slide && (
        <div className="cv-transport">
          <label className="cv-position">
            <span>
              {discrete ? 'Output index' : 'Output time'}{' '}
              <strong>
                {coords.time} = {fmt(at)}
                {discrete ? '' : ' s'}
              </strong>
            </span>
            <input
              type="range"
              aria-label="Convolution position"
              min={lo}
              max={hi}
              step={discrete ? 1 : 'any'}
              disabled={lo === hi}
              value={at}
              onChange={(event) => seek(Number(event.target.value))}
              onKeyDown={(event) => {
                if (['ArrowLeft', 'ArrowDown', 'ArrowRight', 'ArrowUp'].includes(event.key)) {
                  event.preventDefault();
                  seek(next(event.key === 'ArrowLeft' || event.key === 'ArrowDown' ? -1 : 1));
                }
              }}
            />
          </label>
          <ExactPosition
            at={at}
            min={lo}
            max={hi}
            discrete={discrete}
            onSeek={seek}
            onStart={() => setPlaying(false)}
          />
          <div className="cv-transport-buttons" role="group" aria-label="Convolution playback">
            <button type="button" title="Reset to the start" aria-label="Reset" onClick={() => seek(lo)}>
              <RotateCcw size={15} />
            </button>
            <button
              type="button"
              title="Previous position"
              aria-label="Previous"
              disabled={at <= lo}
              onClick={() => seek(next(-1))}
            >
              <ChevronLeft size={17} />
            </button>
            {!predict && (
              <button
                type="button"
                aria-label={playing ? 'Pause' : 'Play'}
                title={playing ? 'Pause' : 'Play'}
                disabled={lo === hi}
                onClick={() => {
                  if (!playing && at === hi) onPositionChange(lo);
                  setPlaying(!playing);
                }}
              >
                {playing ? <Pause size={15} /> : <Play size={15} />}
              </button>
            )}
            <button
              type="button"
              title="Next position"
              aria-label="Next"
              disabled={at >= hi}
              onClick={() => seek(next(1))}
            >
              <ChevronRight size={17} />
            </button>
          </div>
        </div>
      )}
      <CursorLink>
        <div className="cv-scope">
          <ConvolutionPlot
            title="Inputs and kernel"
            link="tau"
            axis={coords.axis}
            bounds={bounds}
            discrete={discrete}
            highlight={slide ? highlight : undefined}
            hint={
              orientation === 'original'
                ? 'Both inputs in their original orientation'
                : orientation === 'flipped'
                  ? 'Kernel reflected about zero'
                  : hi === lo
                    ? 'One output index in this record'
                    : 'Drag to slide · ← → to step'
            }
            traces={[
              { label: coords.input, color: scopeColors.input, points: frame.input, symbol: 'input' },
              {
                label: slide
                  ? coords.shifted
                  : orientation === 'original'
                    ? coords.original
                    : coords.flipped,
                color: scopeColors.kernel,
                style: 'kernel',
                symbol: 'kernel',
                points: slide ? frame.shifted : orientation === 'original' ? frame.original : reflected,
              },
            ]}
            slide={
              slide && hi > lo
                ? { value: at, min: lo, max: hi, step, onChange: seek, onStart: () => setPlaying(false) }
                : undefined
            }
          />
          {slide && (
            <>
              <ConvolutionPlot
                title="Pointwise product"
                link="tau"
                symbol="product"
                amplitude={productScale}
                hint={!frame.terms.length ? 'No overlap at this position' : undefined}
                axis={coords.axis}
                bounds={bounds}
                discrete={discrete}
                highlight={highlight}
                traces={[
                  {
                    label: 'Positive',
                    color: scopeColors.positive,
                    points: frame.product,
                    style: 'signed-positive',
                  },
                  {
                    label: 'Negative',
                    color: scopeColors.negative,
                    points: frame.product,
                    style: 'signed-negative',
                  },
                ]}
              />
              <ConvolutionPlot
                title="Accumulating output"
                symbol="output"
                amplitude={predict ? undefined : outputScale}
                axis={coords.out}
                bounds={[lo, hi]}
                discrete={discrete}
                guide={at}
                marker={visible ? { x: at, y: frame.value } : undefined}
                hint={predict && !checked ? 'Check a position to plot its value' : undefined}
                traces={[
                  {
                    label: predict ? 'Checked positions' : discrete ? 'y[n]' : 'y(t)',
                    color: scopeColors.output,
                    points: outputPoints,
                    style: predict && !discrete ? 'points' : undefined,
                  },
                ]}
              />
            </>
          )}
        </div>
      </CursorLink>
      {slide && (
        <>
          {predict && finite && (
            <form
              className="cv-prediction"
              onSubmit={(event) => {
                event.preventDefault();
                mark(false);
              }}
            >
              <label>
                <span>Predict {outputLabel}</span>
                <input
                  aria-label="Predicted output"
                  inputMode="decimal"
                  autoComplete="off"
                  placeholder="Signed value"
                  disabled={checked}
                  value={practice.text}
                  onChange={(event) =>
                    setPractice({ ...practice, text: event.target.value, status: 'ready' })
                  }
                />
              </label>
              <div className="cv-answer-actions">
                {!checked ? (
                  <>
                    <button type="submit" className="cv-primary">
                      <Check size={15} />
                      Check prediction
                    </button>
                    <button type="button" className="cv-button" onClick={() => mark(true)}>
                      <Eye size={14} />
                      Show calculation
                    </button>
                  </>
                ) : (
                  <button type="button" className="cv-button" onClick={retry}>
                    <RotateCcw size={14} />
                    Try again
                  </button>
                )}
              </div>
              <p className="cv-feedback" role="status">
                {practice.status === 'invalid'
                  ? 'Enter a signed number or scientific notation.'
                  : practice.status === 'wrong'
                    ? discrete
                      ? 'Try again. Add the signed products at matching indices.'
                      : 'Try again. Multiply each product height by its overlap width, then add the signed areas.'
                    : practice.status === 'correct'
                      ? 'Correct. Your prediction matches the calculated output.'
                      : checked
                        ? 'Calculation revealed.'
                        : 'Use the product plot. Answers within 0.5% or 10⁻⁹ are accepted.'}
              </p>
            </form>
          )}
          {!finite && (
            <p className="cv-note" role="status">
              The chosen input record produces an undefined output at this position.
            </p>
          )}
          {visible && finite && (
            <section className="cv-result" aria-label="Convolution calculation">
              <div>
                <span>{discrete ? 'Sum of products' : 'Signed integral'}</span>
                <strong>
                  {outputLabel} = {fmt(frame.value)}
                </strong>
              </div>
              <div className="cv-breakdown">
                <span>
                  Positive {discrete ? 'sum' : 'area'} <b>{fmt(frame.positive)}</b>
                </span>
                <span>
                  Negative {discrete ? 'sum' : 'area'} <b>{fmt(frame.negative)}</b>
                </span>
              </div>
              <ShortCalculation frame={frame} discrete={discrete} />
            </section>
          )}
          <TermInspector
            frame={frame}
            discrete={discrete}
            at={at}
            index={term}
            setIndex={setTermIndex}
            open={termOpen}
            setOpen={(open) => {
              if (open) setPlaying(false);
              setTermOpen(open);
            }}
          />
        </>
      )}
      {!slide && (
        <p className="cv-note">
          <MoveHorizontal size={16} />
          {orientation === 'original'
            ? 'Flip the kernel at zero to see which features change sides.'
            : 'Select Flip & slide to shift the reflected kernel and measure its overlap with the input.'}
        </p>
      )}
      <p className="cv-record">
        {discrete ? 'Finite records' : 'Input records'} {interval(w.min, w.max)}
        {discrete
          ? ' · ' + w.cells + ' samples per input.'
          : ' s · ' + w.cells + ' midpoint-held cells, Δτ = ' + fmt(model.spacing) + ' s.'}{' '}
        {discrete
          ? 'Samples outside this interval are zero.'
          : 'The signed area uses the overlap widths of these cells. Both inputs are zero outside the record.'}
      </p>
    </section>
  );
}

export default function ConvolutionWorkbench({ exp, targetId, ...props }: Props) {
  const [orientation, setOrientation] = useState<Orientation>('slide');
  const result = useMemo(() => {
    try {
      return { model: prepareConvolution(exp.nodes, targetId) };
    } catch (error) {
      return { error: error instanceof Error ? error.message : 'Choose a convolution from the graph.' };
    }
  }, [exp.nodes, targetId]);
  if (!result.model)
    return (
      <p className="cv-note" role="status">
        {result.error}
      </p>
    );
  return (
    <Session
      key={targetId + '-' + props.mode}
      model={result.model}
      operands={<OperandKey exp={exp} targetId={targetId} />}
      {...props}
      orientation={props.orientation ?? orientation}
      onOrientationChange={(value) => {
        setOrientation(value);
        props.onOrientationChange?.(value);
      }}
    />
  );
}
