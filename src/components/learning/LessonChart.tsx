import { useEffect, useId, useMemo, useRef, useState, type PointerEvent } from 'react';
import type { Point } from '../../lib/signal-engine/types';
import { linkedCoordinate, readable, ticks } from '../visualizations/viewport';
import { useLinkedCursor } from '../visualizations/LinkedCursor';
import { usePlotScale } from '../presentation/Presentation';
import { symbolLabels } from '../../lib/curriculum/symbols';
import { useFocusedSymbol } from './SymbolFocus';
import './lesson-chart.css';
export type LessonSeries = {
  label: string;
  points: Point[];
  color?: string;
  stems?: boolean;
  wrapPeriod?: number;
};
type Selection = { x: number; step: number; label: string; select: (x: number) => void };
export type ChartBand = { from: number; to: number; color?: string; label?: string };
export type ChartProps = {
  title: string;
  xLabel: string;
  xDomain?: readonly [number, number];
  yLabel?: string;
  series: LessonSeries[];
  selection?: Selection;
  /** Share the hover cursor with other charts on the same axis inside a CursorLink. */
  link?: string;
  /** Shaded x-intervals drawn behind the traces. */
  bands?: ChartBand[];
  /** Equation symbols this chart shows; pointing at one in the theory outlines the chart. */
  symbols?: readonly string[];
};
const palette = ['#b49bff', '#68dccb', '#ffbd80', '#ff98c1', '#77bafa', '#c6df86'];
const fallbackSize = { width: 760, height: 218 };
const tickCharWidth = 7.4; // The chart labels use a 12 px monospace font.

function axisTitleLines(title: string, width: number) {
  const words = title.split(' ');
  const lines: string[] = [];
  let line = '';
  for (const word of words) {
    if (line && (line.length + 1 + word.length) * tickCharWidth > width - 12) {
      lines.push(line);
      line = word;
    } else line = line ? line + ' ' + word : word;
  }
  return [...lines, line];
}

function nearest(points: Point[], x: number) {
  let best: Point | undefined;
  for (const p of points)
    if (Number.isFinite(p.y) && (!best || Math.abs(p.x - x) < Math.abs(best.x - x))) best = p;
  return best;
}
export function LessonChart({
  title,
  xLabel,
  xDomain,
  yLabel = 'Amplitude',
  series,
  selection,
  link,
  bands = [],
  symbols,
}: ChartProps) {
  const focused = useFocusedSymbol(symbols);
  const clip = useId().replace(/[^a-z0-9-]/gi, '');
  const [probe, setProbe] = useState<number | null>(null);
  const linked = useLinkedCursor(link);
  const svg = useRef<SVGSVGElement>(null);
  const [size, setSize] = useState(fallbackSize);
  useEffect(() => {
    const el = svg.current;
    if (!el) return;
    function measure() {
      const rect = el!.getBoundingClientRect();
      if (!rect.width || !rect.height) return;
      const width = Math.max(140, Math.round(rect.width)),
        height = Math.max(100, Math.round(rect.height));
      setSize((prev) => (prev.width === width && prev.height === height ? prev : { width, height }));
    }
    measure();
    if (typeof ResizeObserver !== 'undefined') {
      const observer = new ResizeObserver(measure);
      observer.observe(el);
      return () => observer.disconnect();
    }
    window.addEventListener('resize', measure);
    return () => window.removeEventListener('resize', measure);
  }, []);
  const scale = usePlotScale(),
    W = size.width / scale,
    H = size.height / scale;
  const { xmin, xmax, ymin, ymax, integerStems } = useMemo(() => {
    let xl = Infinity,
      xh = -Infinity,
      yl = 0,
      yh = 0;
    for (const s of series)
      for (const p of s.points) {
        if (!Number.isFinite(p.x)) continue;
        xl = Math.min(xl, p.x);
        xh = Math.max(xh, p.x);
        if (Number.isFinite(p.y)) {
          yl = Math.min(yl, p.y);
          yh = Math.max(yh, p.y);
        }
      }
    if (xDomain) {
      [xl, xh] = xDomain;
    } else if (!Number.isFinite(xl)) {
      xl = -1;
      xh = 1;
    }
    if (xl === xh) {
      xl -= 0.5;
      xh += 0.5;
    }
    const pad = yh === yl ? 1 : (yh - yl) * 0.075;
    const integerStems =
      series.length > 0 && series.every((s) => s.stems && s.points.every((p) => Number.isInteger(p.x)));
    return { xmin: xl, xmax: xh, ymin: yl - pad, ymax: yh + pad, integerStems };
  }, [series, xDomain]);
  const titleLines = axisTitleLines(xLabel, W);
  const T = 14,
    B = 40 + 14 * (titleLines.length - 1);
  const yt = ticks(ymin, ymax, Math.max(2, Math.min(5, Math.floor((H - T - B) / 27))));
  const formatWidth = (n: number) => readable(n).length * tickCharWidth;
  const maxXLabel = Math.max(formatWidth(xmin), formatWidth(xmax), 24);
  const xt = ticks(
    xmin,
    xmax,
    Math.max(2, Math.min(7, Math.floor((W - 82) / Math.max(55, maxXLabel + 14)))),
    integerStems,
  ).filter((x) => !integerStems || Number.isInteger(x));
  const endLabel = Math.max(0, ...xt.map(formatWidth)) / 2 + 3;
  const L = Math.max(W >= 480 ? 63 : 29, endLabel, ...yt.map((y) => formatWidth(y) + 11));
  const R = Math.max(18, endLabel);
  const sx = (x: number) => L + ((x - xmin) / (xmax - xmin)) * (W - L - R),
    sy = (y: number) => T + (1 - (y - ymin) / (ymax - ymin)) * (H - T - B);
  const xAt = (e: PointerEvent<SVGSVGElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    if (r.width <= 0) return null;
    return Math.max(
      xmin,
      Math.min(xmax, xmin + ((((e.clientX - r.left) * W) / r.width - L) / (W - L - R)) * (xmax - xmin)),
    );
  };
  const hoverAt = (x: number | null) => {
    setProbe(x);
    linked?.set(x);
  };
  const local = probe === null ? null : Math.max(xmin, Math.min(xmax, probe));
  const hover =
    local ?? (linked && !linked.own ? linkedCoordinate(linked.value, xmin, xmax, integerStems) : null);
  const p = selection?.x ?? hover;
  return (
    <figure className={'lesson-chart' + (focused ? ' is-focused' : '')}>
      <figcaption>
        {title}
        {focused && <span className="lc-focus">{symbolLabels[focused]}</span>}
      </figcaption>
      <div className="lc-top">
        <span>{yLabel}</span>
        <div>
          {series.map((s, i) => (
            <span key={i}>
              <i style={{ background: s.color ?? palette[i % palette.length] }} />
              {s.label}
            </span>
          ))}
        </div>
      </div>
      <svg
        ref={svg}
        className="lc-responsive-plot"
        viewBox={'0 0 ' + W + ' ' + H}
        preserveAspectRatio="none"
        role={selection ? 'slider' : 'img'}
        tabIndex={0}
        aria-label={selection?.label ?? title + ' · ' + xLabel + ' · ' + yLabel}
        aria-valuemin={selection ? xmin : undefined}
        aria-valuemax={selection ? xmax : undefined}
        aria-valuenow={selection?.x}
        onPointerDown={
          selection
            ? (event) => {
                const x = xAt(event);
                if (x !== null) selection.select(x);
              }
            : undefined
        }
        onPointerMove={(event) => {
          const x = xAt(event);
          if (x === null) return;
          if (selection && event.buttons === 1) selection.select(x);
          else hoverAt(x);
        }}
        onPointerLeave={() => hoverAt(null)}
        onBlur={() => hoverAt(null)}
        onKeyDown={(e) => {
          if (
            selection &&
            ['ArrowLeft', 'ArrowRight', 'ArrowDown', 'ArrowUp', 'Home', 'End'].includes(e.key)
          ) {
            e.preventDefault();
            const next =
              e.key === 'Home'
                ? xmin
                : e.key === 'End'
                  ? xmax
                  : selection.x +
                    (e.key === 'ArrowRight' || e.key === 'ArrowUp' ? selection.step : -selection.step);
            selection.select(Math.max(xmin, Math.min(xmax, next)));
            return;
          }
          if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
            e.preventDefault();
            hoverAt(
              Math.max(
                xmin,
                Math.min(
                  xmax,
                  (p ?? (xmin + xmax) / 2) + ((e.key === 'ArrowRight' ? 1 : -1) * (xmax - xmin)) / 100,
                ),
              ),
            );
          }
        }}
      >
        <defs>
          <clipPath id={clip}>
            <rect x={L} y={T} width={W - L - R} height={H - T - B} />
          </clipPath>
        </defs>
        {xt.map((x) => (
          <g key={x}>
            <path d={`M${sx(x)} ${T}V${H - B}`} stroke={x === 0 ? '#52596d' : '#383e52'} />
            <text x={sx(x)} y={H - B + 16} textAnchor="middle">
              {readable(x)}
            </text>
          </g>
        ))}
        {yt.map((y) => (
          <g key={y}>
            <path d={`M${L} ${sy(y)}H${W - R}`} stroke={y === 0 ? '#606479' : '#383e52'} />
            <text x={L - 9} y={sy(y) + 4} textAnchor="end">
              {readable(y)}
            </text>
          </g>
        ))}
        {titleLines.map((line, i) => (
          <text key={i} x={W / 2} y={H - 3 - (titleLines.length - 1 - i) * 14} textAnchor="middle">
            {line}
          </text>
        ))}
        <g clipPath={'url(#' + clip + ')'}>
          {bands.map((b, i) => (
            <rect
              key={'band' + i}
              className="lc-band"
              x={Math.min(sx(b.from), sx(b.to))}
              y={T}
              width={Math.max(1.5, Math.abs(sx(b.to) - sx(b.from)))}
              height={H - T - B}
              fill={b.color ?? '#b49bff'}
            >
              {b.label && <title>{b.label}</title>}
            </rect>
          ))}
          {series.map((s, i) => {
            let pen = false;
            let previousY = NaN;
            const parts: string[] = [];
            for (const v of s.points) {
              if (!Number.isFinite(v.x) || !Number.isFinite(v.y)) {
                pen = false;
                continue;
              }
              const x = sx(v.x).toFixed(2),
                y = sy(v.y).toFixed(2);
              const wraps = s.wrapPeriod !== undefined && Math.abs(v.y - previousY) > s.wrapPeriod / 2;
              parts.push(
                s.stems ? 'M' + x + ',' + sy(0) + 'V' + y : (pen && !wraps ? 'L' : 'M') + x + ',' + y,
              );
              previousY = v.y;
              pen = true;
            }
            const color = s.color ?? palette[i % palette.length];
            return (
              <g key={i}>
                <path
                  d={parts.join('')}
                  fill="none"
                  stroke={color}
                  strokeWidth={s.stems ? 1.6 : 2}
                  vectorEffect="non-scaling-stroke"
                />
                {s.stems &&
                  s.points.length <= 180 &&
                  s.points
                    .filter((v) => Number.isFinite(v.x) && Number.isFinite(v.y))
                    .map((v, j) => <circle key={j} cx={sx(v.x)} cy={sy(v.y)} r={3} fill={color} />)}
              </g>
            );
          })}
          {p !== null && <path d={`M${sx(p)} ${T}V${H - B}`} stroke="#e5e4f2" strokeDasharray="3 3" />}
          {selection && hover !== null && (
            <path className="lc-hover" d={`M${sx(hover)} ${T}V${H - B}`} strokeDasharray="2 4" />
          )}
        </g>
      </svg>
      {hover !== null && (
        <div className={'lc-inspect' + (local === null ? ' is-linked' : '')}>
          {series.map((s, i) => {
            const q = nearest(s.points, hover);
            return q ? (
              <span key={i}>
                {s.label} ({readable(q.x)}, {readable(q.y)})
              </span>
            ) : null;
          })}
        </div>
      )}
    </figure>
  );
}
