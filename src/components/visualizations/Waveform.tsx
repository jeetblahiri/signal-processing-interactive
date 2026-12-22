'use client';

import { useEffect, useId, useMemo, useRef, useState } from 'react';
import type { KeyboardEvent, PointerEvent, ReactNode } from 'react';
import {
  Activity,
  ChevronLeft,
  ChevronRight,
  Crosshair,
  Hand,
  MoveVertical,
  Pause,
  Play,
  Maximize,
  Minimize,
  Minus,
  Plus,
  RotateCcw,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import { compile, sampleForPlot } from '../../lib/signal-engine/index.ts';
import type { Experiment, Point, SignalNode, Viewport } from '../../lib/signal-engine/types.ts';
import { defaultView } from '../../lib/workspace/model.ts';
import {
  checkView,
  fitAmplitudeToTraces,
  linkedCoordinate,
  nextCursor,
  readable,
  ticks,
  translate,
  zoomView,
} from './viewport.ts';
import { useLinkedCursor } from './LinkedCursor';
import { usePlotScale } from '../presentation/Presentation';
import './waveform.css';

type Marker = { label: string; x: number; color: string };
/** Features drawn on request, such as the equation symbol a reader points at. */
export type WaveHighlight = {
  label: string;
  bands?: ReadonlyArray<{ from: number; to: number }>;
  levels?: ReadonlyArray<number>;
};
type Props = {
  experiment: Experiment;
  onView: (view: Viewport) => void;
  onInspectPoint?: (x: number) => void;
  markers?: ReadonlyArray<Marker>;
  /** Share the inspection cursor with other plots on this axis inside a CursorLink. */
  link?: string;
  highlight?: WaveHighlight | null;
};
type Bounds = { width: number; height: number };
type Drag = { start: Point; view: Viewport; changed: boolean };
type Axis = 'xMin' | 'xMax' | 'yMin' | 'yMax';
const KEYS: Axis[] = ['xMin', 'xMax', 'yMin', 'yMax'];
const AXIS_LABELS = ['Time minimum', 'Time maximum', 'Amplitude minimum', 'Amplitude maximum'];
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

function IconButton({
  label,
  children,
  active,
  disabled,
  onClick,
}: {
  label: string;
  children: ReactNode;
  active?: boolean;
  disabled?: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      className={'wf-icon' + (active ? ' wf-active' : '')}
      title={label}
      aria-label={label}
      aria-pressed={active}
      disabled={disabled}
      onClick={onClick}
    >
      {children}
    </button>
  );
}

function AxisDialog({
  experiment,
  count,
  onCommit,
  onClose,
}: {
  experiment: Experiment;
  count: number;
  onCommit: (view: Viewport, count: number) => void;
  onClose: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const id = useId();
  const [entry, setEntry] = useState(() => KEYS.map((key) => String(experiment.view[key])));
  const [resolution, setResolution] = useState(count);
  const [error, setError] = useState('');
  useEffect(() => {
    const dialog = ref.current;
    dialog?.showModal();
    return () => dialog?.close();
  }, []);
  return (
    <dialog
      ref={ref}
      className="wf-dialog"
      onCancel={onClose}
      onClick={(e) => {
        if (e.target === ref.current) onClose();
      }}
      aria-labelledby={id}
    >
      <form
        onSubmit={(e) => {
          e.preventDefault();
          const view = Object.fromEntries(
            KEYS.map((key, i) => [key, entry[i].trim() === '' ? NaN : Number(entry[i])]),
          ) as Viewport;
          const message = checkView(view, experiment.domain);
          if (message) {
            setError(message);
            return;
          }
          onCommit(view, resolution);
        }}
      >
        <div className="wf-dialog-title">
          <h3 id={id}>Observation window</h3>
          <IconButton label="Close axis settings" onClick={onClose}>
            <X />
          </IconButton>
        </div>
        <div className="wf-entry-grid">
          {KEYS.map((key, i) => (
            <label key={key}>
              {AXIS_LABELS[i]}
              {i < 2 && (experiment.domain === 'ct' ? ' (s)' : ' (n)')}
              <input
                type="number"
                step="any"
                required
                value={entry[i]}
                onChange={(e) => {
                  const next = [...entry];
                  next[i] = e.target.value;
                  setEntry(next);
                }}
              />
            </label>
          ))}
        </div>
        {experiment.domain === 'ct' && (
          <label className="wf-resolution">
            Plot samples per trace
            <select value={resolution} onChange={(e) => setResolution(Number(e.target.value))}>
              {[513, 1025, 2049, 4097].map((n) => (
                <option key={n} value={n}>
                  {n.toLocaleString('en-US')}
                </option>
              ))}
            </select>
          </label>
        )}
        {error && (
          <p className="wf-error" role="alert">
            {error}
          </p>
        )}
        <div className="wf-modal-actions">
          <button type="button" onClick={onClose}>
            Cancel
          </button>
          <button className="wf-primary" type="submit">
            Apply window
          </button>
        </div>
      </form>
    </dialog>
  );
}

function tracePath(
  points: Point[],
  sx: (n: number) => number,
  sy: (n: number) => number,
  stem: boolean,
): string {
  let path = '';
  let lineOpen = false;
  const baseline = sy(0).toFixed(2);
  for (const { x, y } of points) {
    if (!Number.isFinite(y)) {
      lineOpen = false;
      continue;
    }
    const px = sx(x).toFixed(2),
      py = sy(y).toFixed(2);
    if (stem) path += 'M' + px + ',' + baseline + 'V' + py;
    else path += (lineOpen ? 'L' : 'M') + px + ',' + py;
    lineOpen = true;
  }
  return path;
}

function traceSymbol(node: SignalNode, t: string) {
  return node.symbol + (node.domain === 'ct' ? '(' + t + ')' : '[' + t + ']');
}

export default function Waveform({
  experiment,
  onView,
  onInspectPoint,
  markers = [],
  link,
  highlight,
}: Props) {
  const { domain, nodes, selected } = experiment;
  const discrete = domain === 'dt';
  const plotRef = useRef<SVGSVGElement>(null);
  const panelRef = useRef<HTMLElement>(null);
  const drag = useRef<Drag | null>(null);
  const renderView = useRef<Viewport>(experiment.view);
  const previousView = useRef({ domain, view: experiment.view });
  const wheelTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const commit = useRef(onView);
  const [temp, setTemp] = useState<Viewport | null>(null);
  const [measured, setSize] = useState<Bounds>({ width: 640, height: 270 });
  // Presentation mode draws on a smaller canvas that the viewBox enlarges.
  const scale = usePlotScale();
  const size = { width: measured.width / scale, height: measured.height / scale };
  const [mode, setMode] = useState<'inspect' | 'pan'>('inspect');
  const [ownProbe, setProbe] = useState<number | null>(null);
  const linked = useLinkedCursor(link);
  const [pinned, setPinned] = useState(false);
  const [sweeping, setSweeping] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const [settings, setSettings] = useState(false);
  const count = experiment.view.samples ?? 1025;
  const [notice, setNotice] = useState('');
  const clip = useId().replace(/[^a-zA-Z0-9-]/g, '');
  const hint = useId();
  const view = temp ?? experiment.view;
  // A cursor from a linked plot shows here until this plot has its own probe.
  const probe =
    ownProbe ??
    (linked && !linked.own ? linkedCoordinate(linked.value, view.xMin, view.xMax, discrete) : null);
  const publish = linked?.set;
  useEffect(() => {
    publish?.(ownProbe);
  }, [ownProbe, publish]);
  useEffect(() => () => publish?.(null), [publish]);
  const shown = useMemo(() => nodes.filter((n) => n.visible && n.domain === domain), [nodes, domain]);
  const box = {
    left: size.width < 420 ? 41 : 48,
    right: 22,
    top: 12,
    bottom: 42,
  };
  const w = Math.max(10, size.width - box.left - box.right),
    h = Math.max(10, size.height - box.top - box.bottom);
  const dx = view.xMax - view.xMin,
    dy = view.yMax - view.yMin;
  const xNumbers = ticks(view.xMin, view.xMax, Math.max(3, Math.floor(w / 72)), discrete);
  const yNumbers = ticks(view.yMin, view.yMax, Math.max(3, Math.floor(h / 38)));
  const sx = (x: number) => box.left + clamp((x - view.xMin) / dx, -1e3, 1e3) * w;
  const sy = (y: number) => box.top + (1 - clamp((y - view.yMin) / dy, -1e3, 1e3)) * h;
  const markerLanes: { left: number; right: number }[][] = [];
  const visibleMarkers = markers
    .filter(
      (m) =>
        Number.isFinite(m.x) &&
        m.x >= view.xMin &&
        m.x <= view.xMax &&
        (!discrete || Number.isSafeInteger(m.x)),
    )
    .map((m) => {
      const px = sx(m.x),
        width = Math.max(19, Math.min(w, Math.min(16, m.label.length) * 7 + 10));
      const left = clamp(px + 3, box.left, box.left + w - width);
      let lane = 0;
      while (
        markerLanes[lane]?.some(
          (existing) => existing.right >= left - 2 && existing.left <= left + width + 2,
        )
      )
        lane++;
      (markerLanes[lane] ??= []).push({ left, right: left + width });
      return { ...m, px, width, left, top: box.top + 4 + lane * 20 };
    });
  const sampleCount = discrete ? Math.max(0, Math.floor(view.xMax) - Math.ceil(view.xMin) + 1) : count;
  const traces = useMemo(
    () =>
      shown.map((node) => ({
        node,
        points: sampleForPlot(nodes, node.id, view.xMin, view.xMax, count),
      })),
    [shown, nodes, view.xMin, view.xMax, count],
  );
  const paths = useMemo(() => {
    const px = (x: number) => box.left + clamp((x - view.xMin) / dx, -1e3, 1e3) * w;
    const py = (y: number) => box.top + (1 - clamp((y - view.yMin) / dy, -1e3, 1e3)) * h;
    return traces.map(({ node, points }) => ({
      node,
      line: tracePath(points, px, py, discrete),
      dots:
        discrete && points.length <= w / 4
          ? points.filter((p) => Number.isFinite(p.y)).map((p) => [px(p.x), py(p.y)])
          : [],
    }));
  }, [box.left, box.top, w, h, traces, dx, dy, view.xMin, view.yMin, discrete]);
  const inspected =
    mode === 'inspect' && probe !== null && view.xMin <= probe && probe <= view.xMax ? probe : null;
  const inspectors = useMemo(
    () => shown.map((node) => ({ node, fn: compile(nodes, node.id) })),
    [shown, nodes],
  );
  const readings = useMemo(
    () => (inspected === null ? [] : inspectors.map(({ node, fn }) => ({ node, value: fn(inspected) }))),
    [inspectors, inspected],
  );
  const primary = readings.find((r) => r.node.id === selected) ?? readings[0];
  const tipLeft = inspected !== null && sx(inspected) > size.width * 0.55;
  const firstCursor = discrete ? Math.ceil(view.xMin) : view.xMin,
    lastCursor = discrete ? Math.floor(view.xMax) : view.xMax;
  const canInspect = shown.length > 0 && firstCursor <= lastCursor;
  const unit = discrete ? 'n' : 't';
  const viewLabel = readable(view.xMin) + ' … ' + readable(view.xMax) + (discrete ? '' : ' s');

  useEffect(() => {
    if (!sweeping) return;
    if (!canInspect || probe === null || probe >= lastCursor) {
      setSweeping(false);
      return;
    }
    const timer = setTimeout(() => setProbe(nextCursor(view, domain, probe, 1)), discrete ? 180 : 65);
    return () => clearTimeout(timer);
  }, [sweeping, canInspect, probe, lastCursor, view, domain, discrete]);
  function inspectPoint(x: number | null) {
    setProbe(x);
    if (x !== null && Number.isFinite(x)) onInspectPoint?.(x);
  }
  function stepProbe(direction: 1 | -1) {
    setSweeping(false);
    setMode('inspect');
    setPinned(true);
    inspectPoint(nextCursor(view, domain, probe, direction));
  }
  function toggleSweep() {
    if (sweeping) {
      inspectPoint(probe);
      setSweeping(false);
      return;
    }
    setMode('inspect');
    setPinned(true);
    setProbe(probe === null || probe < firstCursor || probe >= lastCursor ? firstCursor : probe);
    setSweeping(true);
  }

  useEffect(() => {
    commit.current = onView;
  }, [onView]);
  useEffect(() => {
    renderView.current = view;
  }, [view]);
  useEffect(() => {
    const elem = plotRef.current;
    if (!elem) return;
    const observer = new ResizeObserver((entries) => {
      const rect = entries[0].contentRect;
      if (rect.width && rect.height) setSize({ width: rect.width, height: rect.height });
    });
    observer.observe(elem);
    return () => observer.disconnect();
  }, []);
  useEffect(() => {
    const elem = plotRef.current;
    if (!elem) return;
    function wheel(e: WheelEvent) {
      if (!(e.ctrlKey || e.metaKey) || !elem) return;
      e.preventDefault();
      const rect = elem.getBoundingClientRect();
      const ax = clamp(((e.clientX - rect.left) / scale - box.left) / w, 0, 1);
      const ay = 1 - clamp(((e.clientY - rect.top) / scale - box.top) / h, 0, 1);
      const proposed = zoomView(
        renderView.current,
        Math.exp(clamp(e.deltaY * 0.004, -0.8, 0.8)),
        ax,
        ay,
      );
      const error = checkView(proposed, domain);
      if (error) {
        setNotice(error);
        return;
      }
      setSweeping(false);
      setNotice('');
      setTemp(proposed);
      renderView.current = proposed;
      setProbe(null);
      setPinned(false);
      if (wheelTimer.current) clearTimeout(wheelTimer.current);
      wheelTimer.current = setTimeout(() => {
        commit.current(renderView.current);
        wheelTimer.current = null;
        setTemp(null);
      }, 180);
    }
    elem.addEventListener('wheel', wheel, { passive: false });
    return () => elem.removeEventListener('wheel', wheel);
  }, [domain, box.left, box.top, w, h, scale]);
  useEffect(() => {
    if (previousView.current.domain !== domain || previousView.current.view !== experiment.view) {
      setSweeping(false);
      setTemp(null);
      setProbe(null);
      setPinned(false);
      setNotice('');
      if (wheelTimer.current) clearTimeout(wheelTimer.current);
      drag.current = null;
      previousView.current = { domain, view: experiment.view };
    }
    return () => {
      if (wheelTimer.current) clearTimeout(wheelTimer.current);
    };
  }, [domain, experiment.view]);
  useEffect(() => {
    if (!expanded) return;
    const prevFocus = document.activeElement;
    const overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const panel = panelRef.current;
    const focusables = () =>
      Array.from(panel?.querySelectorAll<HTMLElement>('button:not([disabled]), [tabindex="0"]') ?? []);
    focusables()[0]?.focus();
    const keydown = (event: globalThis.KeyboardEvent) => {
      if (settings) return;
      if (event.key === 'Escape') setExpanded(false);
      if (event.key !== 'Tab') return;
      const items = focusables(),
        first = items[0],
        last = items[items.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last?.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first?.focus();
      }
    };
    document.addEventListener('keydown', keydown);
    return () => {
      document.body.style.overflow = overflow;
      document.removeEventListener('keydown', keydown);
      if (prevFocus instanceof HTMLElement) prevFocus.focus();
    };
  }, [expanded, settings]);

  function apply(v: Viewport) {
    setSweeping(false);
    const error = checkView(v, domain);
    setNotice(error);
    if (error) return;
    setTemp(null);
    setProbe(null);
    setPinned(false);
    if (KEYS.some((key) => experiment.view[key] !== v[key]) || (v.samples ?? 1025) !== count) onView(v);
  }
  function local(e: PointerEvent<SVGSVGElement>) {
    const r = e.currentTarget.getBoundingClientRect();
    return { x: (e.clientX - r.left) / scale, y: (e.clientY - r.top) / scale };
  }
  function probeAt(x: number) {
    const t = view.xMin + clamp((x - box.left) / w, 0, 1) * dx;
    if (discrete && sampleCount === 0) return null;
    return discrete ? clamp(Math.round(t), Math.ceil(view.xMin), Math.floor(view.xMax)) : t;
  }
  function start(e: PointerEvent<SVGSVGElement>) {
    if (e.button > 1) return;
    setSweeping(false);
    const p = local(e);
    if (p.x < box.left || p.x > box.left + w || p.y < box.top || p.y > box.top + h) return;
    if (mode === 'pan' || e.button === 1 || e.shiftKey) {
      e.preventDefault();
      e.currentTarget.setPointerCapture(e.pointerId);
      drag.current = { start: p, view, changed: false };
      setPinned(false);
      setProbe(null);
    } else {
      inspectPoint(probeAt(p.x));
      setPinned(!pinned);
    }
  }
  function move(e: PointerEvent<SVGSVGElement>) {
    const p = local(e);
    if (drag.current) {
      const current = drag.current;
      const v = translate(
        current.view,
        ((current.start.x - p.x) * (current.view.xMax - current.view.xMin)) / w,
        ((p.y - current.start.y) * (current.view.yMax - current.view.yMin)) / h,
      );
      if (!checkView(v, domain)) {
        setTemp(v);
        renderView.current = v;
        current.changed = true;
      }
    } else if (!pinned && mode === 'inspect') {
      setProbe(
        p.x < box.left || p.x > box.left + w || p.y < box.top || p.y > box.top + h ? null : probeAt(p.x),
      );
    }
  }
  function end(e: PointerEvent<SVGSVGElement>) {
    if (!drag.current) return;
    const changed = drag.current.changed;
    drag.current = null;
    if (e.currentTarget.hasPointerCapture(e.pointerId))
      e.currentTarget.releasePointerCapture(e.pointerId);
    if (changed) apply(renderView.current);
  }
  function keyboard(e: KeyboardEvent<SVGSVGElement>) {
    if (e.key === ' ' && canInspect) {
      e.preventDefault();
      toggleSweep();
      return;
    }
    if (['Escape', 'ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(e.key))
      setSweeping(false);
    if (e.key === '+' || e.key === '=' || e.key === '-') {
      e.preventDefault();
      apply(zoomView(view, e.key === '-' ? 1.25 : 0.8));
      return;
    }
    if (e.key === 'Home') {
      e.preventDefault();
      apply(defaultView(domain));
      return;
    }
    if (e.key === 'Escape') {
      setProbe(null);
      setPinned(false);
      return;
    }
    if (!['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(e.key)) return;
    e.preventDefault();
    const direction = e.key === 'ArrowRight' || e.key === 'ArrowUp' ? 1 : -1;
    if (mode === 'pan' || e.shiftKey) {
      const horizontal = e.key === 'ArrowLeft' || e.key === 'ArrowRight';
      apply(
        translate(view, horizontal ? (direction * dx) / 10 : 0, horizontal ? 0 : (direction * dy) / 10),
      );
    } else {
      const step = discrete ? 1 : dx / 100;
      const target = (probe ?? view.xMin + dx / 2) + direction * step;
      inspectPoint(
        firstCursor > lastCursor
          ? null
          : clamp(discrete ? Math.round(target) : target, firstCursor, lastCursor),
      );
      setPinned(true);
    }
  }
  return (
    <section
      ref={panelRef}
      className={'wf-panel' + (expanded ? ' wf-expanded' : '')}
      aria-label="Waveform monitor"
      role={expanded ? 'dialog' : undefined}
      aria-modal={expanded ? true : undefined}
    >
      <header className="wf-header">
        <div className="wf-heading">
          <span className="wf-title-icon">
            <Activity size={21} strokeWidth={1.8} />
          </span>
          <div>
            <h2>Waveform monitor</h2>
            <p>Time-domain visualization</p>
          </div>
        </div>
        <div className="wf-tools">
          <div className="wf-mode-switch" role="group" aria-label="Plot interaction mode">
            <IconButton
              label="Inspect points"
              active={mode === 'inspect'}
              onClick={() => setMode('inspect')}
            >
              <Crosshair />
            </IconButton>
            <IconButton
              label="Pan plot"
              active={mode === 'pan'}
              onClick={() => {
                setSweeping(false);
                setMode('pan');
                setPinned(false);
                setProbe(null);
              }}
            >
              <Hand />
            </IconButton>
          </div>
          <span className="wf-divider" />
          {expanded && (
            <IconButton
              label="Step cursor backward"
              disabled={!canInspect}
              onClick={() => stepProbe(-1)}
            >
              <ChevronLeft />
            </IconButton>
          )}
          <IconButton
            label={sweeping ? 'Pause cursor sweep' : 'Play cursor sweep'}
            active={sweeping}
            disabled={!canInspect || firstCursor === lastCursor}
            onClick={toggleSweep}
          >
            {sweeping ? <Pause /> : <Play />}
          </IconButton>
          {expanded && (
            <IconButton label="Step cursor forward" disabled={!canInspect} onClick={() => stepProbe(1)}>
              <ChevronRight />
            </IconButton>
          )}
          <IconButton
            label={expanded ? 'Exit expanded view' : 'Expand waveform monitor'}
            active={expanded}
            onClick={() => setExpanded(!expanded)}
          >
            {expanded ? <Minimize /> : <Maximize />}
          </IconButton>
        </div>
      </header>
      <div className="wf-screen">
        <div className="wf-plot-head">
          <span className="wf-axis-name">Amplitude</span>
          <div className="wf-legend" aria-label="Visible traces">
            {shown.map((node) => (
              <span key={node.id} title={node.name}>
                <i style={{ background: node.color }} />
                {node.name}
              </span>
            ))}
          </div>
        </div>
        <div className="wf-stage">
          <svg
            ref={plotRef}
            className={'wf-svg wf-' + mode}
            viewBox={'0 0 ' + size.width + ' ' + size.height}
            tabIndex={0}
            aria-label={
              'Interactive ' +
              (discrete ? 'discrete-time stem plot' : 'continuous-time waveform plot') +
              ', ' +
              shown.length +
              ' visible traces'
            }
            role="group"
            aria-describedby={hint}
            onPointerDown={start}
            onPointerMove={move}
            onPointerUp={end}
            onPointerLeave={() => {
              if (!pinned && !drag.current) setProbe(null);
            }}
            onPointerCancel={() => {
              drag.current = null;
              setTemp(null);
            }}
            onKeyDown={keyboard}
          >
            <defs>
              <clipPath id={clip}>
                <rect x={box.left - 0.5} y={box.top - 1} width={w + 1} height={h + 2} />
              </clipPath>
            </defs>
            <g className="wf-minor-grid" aria-hidden="true">
              {xNumbers.slice(1).map((n, i) => {
                const middle = xNumbers[i] + (n - xNumbers[i]) / 2;
                return (
                  (!discrete || Number.isInteger(middle)) && (
                    <line key={n} x1={sx(middle)} x2={sx(middle)} y1={box.top} y2={box.top + h} />
                  )
                );
              })}
              {yNumbers.slice(1).map((n, i) => {
                const middle = yNumbers[i] + (n - yNumbers[i]) / 2;
                return <line key={n} x1={box.left} x2={box.left + w} y1={sy(middle)} y2={sy(middle)} />;
              })}
            </g>
            <g className="wf-grid">
              {xNumbers.map((n) => (
                <line key={'x' + n} x1={sx(n)} x2={sx(n)} y1={box.top} y2={box.top + h} />
              ))}
              {yNumbers.map((n) => (
                <line key={'y' + n} x1={box.left} x2={box.left + w} y1={sy(n)} y2={sy(n)} />
              ))}
            </g>
            <rect className="wf-border" x={box.left} y={box.top} width={w} height={h} />
            <g className="wf-zero" clipPath={'url(#' + clip + ')'}>
              {view.xMin <= 0 && view.xMax >= 0 && (
                <line x1={sx(0)} x2={sx(0)} y1={box.top} y2={box.top + h} />
              )}
              {view.yMin <= 0 && view.yMax >= 0 && (
                <line x1={box.left} x2={box.left + w} y1={sy(0)} y2={sy(0)} />
              )}
            </g>
            <g className="wf-ticktext">
              {xNumbers.map((n) => (
                <text key={'xl' + n} x={sx(n)} y={box.top + h + 17} textAnchor="middle">
                  {readable(n, 4)}
                </text>
              ))}
              {yNumbers.map((n) => (
                <text key={'yl' + n} x={box.left - 10} y={sy(n) + 4} textAnchor="end">
                  {readable(n, 4)}
                </text>
              ))}
            </g>
            <text className="wf-axis-text" x={box.left + w / 2} y={size.height - 5} textAnchor="middle">
              {discrete ? 'Sample index, n' : 'Time (s)'}
            </text>
            {highlight && (
              <g className="wf-highlight" clipPath={'url(#' + clip + ')'} pointerEvents="none">
                {highlight.bands?.map((b, i) => (
                  <g key={'b' + i}>
                    <rect
                      x={Math.min(sx(b.from), sx(b.to))}
                      y={box.top}
                      width={Math.max(2, Math.abs(sx(b.to) - sx(b.from)))}
                      height={h}
                    />
                    <line x1={sx(b.from)} x2={sx(b.from)} y1={box.top} y2={box.top + h} />
                    <line x1={sx(b.to)} x2={sx(b.to)} y1={box.top} y2={box.top + h} />
                  </g>
                ))}
                {highlight.levels?.map((y, i) => (
                  <line key={'l' + i} x1={box.left} x2={box.left + w} y1={sy(y)} y2={sy(y)} />
                ))}
              </g>
            )}
            <g clipPath={'url(#' + clip + ')'}>
              {paths.map(({ node, line, dots }) => (
                <g key={node.id} stroke={node.color}>
                  {!discrete && (
                    <path
                      d={line}
                      fill="none"
                      strokeWidth={6}
                      strokeOpacity={0.075}
                      aria-hidden="true"
                    />
                  )}
                  <path
                    d={line}
                    fill="none"
                    strokeWidth={discrete ? 1.7 : 2.5}
                    strokeLinejoin="round"
                    strokeLinecap="round"
                    data-trace={node.id}
                  />
                  {dots.map(([x, y], i) => (
                    <circle key={i} cx={x} cy={y} r={3.3} fill={node.color} strokeWidth={0} />
                  ))}
                </g>
              ))}
            </g>
            {highlight && (
              <g className="wf-highlight-label" pointerEvents="none">
                <rect
                  x={box.left + 6}
                  y={box.top + h - 26}
                  width={Math.min(w - 12, highlight.label.length * 6.6 + 16)}
                  height={20}
                  rx={4}
                />
                <text x={box.left + 14} y={box.top + h - 12}>
                  {highlight.label}
                </text>
              </g>
            )}
            {visibleMarkers.map((m, i) => (
              <g key={i} data-marker={m.label} aria-label={m.label + ' at ' + m.x} pointerEvents="none">
                <line
                  x1={m.px}
                  x2={m.px}
                  y1={box.top}
                  y2={box.top + h}
                  stroke={m.color}
                  strokeWidth={1.3}
                  strokeDasharray="5 4"
                />
                <rect
                  x={m.left}
                  y={m.top}
                  width={m.width}
                  height={16}
                  rx={3}
                  fill="#202532"
                  stroke={m.color}
                  strokeWidth={1}
                />
                <text
                  x={m.left + m.width / 2}
                  y={m.top + 12}
                  textAnchor="middle"
                  fill={m.color}
                  fontFamily="monospace"
                  fontSize={11}
                  fontWeight={650}
                >
                  {m.label.slice(0, 16)}
                </text>
              </g>
            ))}
            {inspected !== null && (
              <g clipPath={'url(#' + clip + ')'} pointerEvents="none">
                <line
                  className="wf-cross"
                  x1={sx(inspected)}
                  x2={sx(inspected)}
                  y1={box.top}
                  y2={box.top + h}
                />
                {primary && Number.isFinite(primary.value) && (
                  <line
                    className="wf-cross wf-cross-y"
                    x1={box.left}
                    x2={box.left + w}
                    y1={sy(primary.value)}
                    y2={sy(primary.value)}
                  />
                )}
                {readings
                  .filter((r) => Number.isFinite(r.value))
                  .map(({ node, value }) => (
                    <circle
                      key={node.id}
                      cx={sx(inspected)}
                      cy={sy(value)}
                      r={3.7}
                      fill={node.color}
                      stroke="#171c28"
                      strokeWidth={1.5}
                    />
                  ))}
              </g>
            )}
          </svg>
          {shown.length === 0 && (
            <div className="wf-empty">Add or show a signal to plot its waveform.</div>
          )}
          {discrete && sampleCount === 0 && shown.length > 0 && (
            <div className="wf-empty">No integer sample indices in this window.</div>
          )}
          {inspected !== null && shown.length > 0 && (
            <div
              className="wf-tooltip"
              style={
                tipLeft
                  ? { right: Math.max(12, size.width - sx(inspected) + 12) }
                  : { left: Math.max(7, sx(inspected) + 12) }
              }
            >
              <strong>
                {unit} = {readable(inspected)}
                {!discrete && ' s'}
              </strong>
              {readings.map(({ node, value }) => (
                <span key={node.id}>
                  <i style={{ background: node.color }} />
                  {traceSymbol(node, unit)}
                  <b>{readable(value)}</b>
                </span>
              ))}
            </div>
          )}
        </div>
      </div>
      <div className="wf-readout">
        <div className="wf-meta">
          <span>{viewLabel}</span>
          <i aria-hidden="true" />
          <span
            title={
              discrete
                ? 'Every integer index in the observation window'
                : 'Uniform grid per trace, with extra points at waveform features'
            }
          >
            {sampleCount.toLocaleString('en-US')} {discrete ? 'indices' : 'grid points'}
          </span>
        </div>
        <div className="wf-bottom-tools">
          <IconButton label="Zoom out" onClick={() => apply(zoomView(view, 1.25))}>
            <Minus />
          </IconButton>
          <IconButton label="Zoom in" onClick={() => apply(zoomView(view, 0.8))}>
            <Plus />
          </IconButton>
          <button
            type="button"
            className="wf-axis-btn"
            aria-label="Fit amplitude to traces"
            title="Fit amplitude to traces"
            onClick={() => {
              const result = fitAmplitudeToTraces(
                view,
                traces.map((trace) => trace.points),
                domain,
              );
              if (result.view) apply(result.view);
              else setNotice(result.error);
            }}
          >
            <MoveVertical size={14} />
            Fit Y
          </button>
          <IconButton label="Reset plot view" onClick={() => apply(defaultView(domain))}>
            <RotateCcw />
          </IconButton>
          <span className="wf-divider" />
          <button
            type="button"
            className="wf-axis-btn"
            onClick={() => {
              setSweeping(false);
              setSettings(true);
            }}
          >
            <SlidersHorizontal size={15} />
            Axes
          </button>
        </div>
      </div>
      <p className="wf-sr" id={hint}>
        Click to pin a reading. Use the arrow keys to inspect points, Shift and arrows to pan, plus and
        minus to zoom, and Home to reset. Space plays or pauses the cursor sweep. Control and scroll
        zooms around the pointer.
      </p>
      {notice && (
        <p className="wf-notice" role="status">
          {notice}
        </p>
      )}
      {settings && (
        <AxisDialog
          experiment={experiment}
          count={count}
          onCommit={(v, n) => {
            apply(discrete ? v : { ...v, samples: n });
            setSettings(false);
          }}
          onClose={() => setSettings(false)}
        />
      )}
    </section>
  );
}
