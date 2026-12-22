'use client';

import { useEffect, useId, useRef, useState, type PointerEvent } from 'react';
import type { Point } from '../../lib/signal-engine/types.ts';
import { linkedCoordinate, nearestIndex, readable, ticks } from './viewport.ts';
import { useLinkedCursor } from './LinkedCursor';
import { usePlotScale } from '../presentation/Presentation';
import { useFocusedSymbol } from '../learning/SymbolFocus';
import { symbolLabels } from '../../lib/curriculum/symbols';

export const scopeColors = {
  input: '#70ddd0',
  kernel: '#ffbe83',
  positive: '#79d8b0',
  negative: '#ff96a6',
  output: '#bba1ff',
};

type Trace = {
  label: string;
  color: string;
  points: Point[];
  style?: 'signed-positive' | 'signed-negative' | 'kernel' | 'points';
  /** Equation symbol for this trace, such as 'input' or 'kernel'. */
  symbol?: string;
};
type Slide = {
  value: number;
  min: number;
  max: number;
  step: number;
  onChange: (value: number) => void;
  onStart: () => void;
};
type Props = {
  title: string;
  axis: string;
  bounds: [number, number];
  amplitude?: [number, number];
  discrete: boolean;
  traces: Trace[];
  guide?: number;
  highlight?: [number, number];
  marker?: Point;
  slide?: Slide;
  hint?: string;
  /** Share a hover cursor with plots on the same axis inside a CursorLink. */
  link?: string;
  /** Equation symbol for the whole plot, such as 'product' or 'output'. */
  symbol?: string;
};

export function amplitudeRange(points: Point[]): [number, number] {
  let low = 0,
    high = 0;
  for (const point of points) {
    if (Number.isFinite(point.y)) {
      low = Math.min(low, point.y);
      high = Math.max(high, point.y);
    }
  }
  return [low, high];
}

function linePaths(
  points: Point[],
  sx: (v: number) => number,
  sy: (v: number) => number,
  fill: boolean,
) {
  const paths: string[] = [];
  const baseline = sy(0).toFixed(2);
  let path = '',
    lastX = '';
  function finish() {
    if (path) paths.push(path + (fill ? 'L' + lastX + ',' + baseline + 'Z' : ''));
    path = '';
  }
  for (const point of points) {
    if (!Number.isFinite(point.y)) {
      finish();
      continue;
    }
    const x = sx(point.x).toFixed(2),
      y = sy(point.y).toFixed(2);
    if (!path && fill) path = 'M' + x + ',' + baseline;
    path += (path ? 'L' : 'M') + x + ',' + y;
    lastX = x;
  }
  finish();
  return paths.join('');
}

export default function ConvolutionPlot({
  title,
  axis,
  bounds,
  amplitude,
  discrete,
  traces,
  guide,
  highlight,
  marker,
  slide,
  hint,
  link,
  symbol,
}: Props) {
  const figure = useRef<HTMLElement>(null);
  const symbols = [symbol, ...traces.map((t) => t.symbol)].filter((t): t is string => !!t);
  const focus = useFocusedSymbol(symbols);
  const focusWhole = focus !== null && focus === symbol;
  const linked = useLinkedCursor(link);
  const [hover, setHover] = useState<number | null>(null);
  const [width, setWidth] = useState(540);
  const drag = useRef<{ id: number; x: number; start: number; perPixel: number } | null>(null);
  const clip = useId().replace(/[^a-z0-9-]/gi, '');
  useEffect(() => {
    const el = figure.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(([entry]) => setWidth(Math.max(185, entry.contentRect.width)));
    observer.observe(el);
    return () => observer.disconnect();
  }, []);
  const scale = usePlotScale();
  const W = Math.max(185, width / scale),
    H = slide ? 126 : 110;
  const left = 52,
    right = W - 17,
    top = 9,
    bottom = H - 23;
  let [xmin, xmax] = bounds;
  const xMargin = discrete ? Math.max(0.45, (xmax - xmin) * 0.022) : (xmax - xmin) * 0.025 || 0.5;
  xmin -= xMargin;
  xmax += xMargin;
  const ranges = amplitude ? [amplitude] : traces.map((trace) => amplitudeRange(trace.points));
  const low = Math.min(0, ...ranges.map((range) => range[0])),
    high = Math.max(0, ...ranges.map((range) => range[1]));
  // Scale in normalized units to keep very large, finite signed records drawable.
  const magnitude = Math.max(-low, high) || 1;
  const normalizedLow = low === high ? -1 : low / magnitude;
  const normalizedHigh = low === high ? 1 : high / magnitude;
  const padding = (normalizedHigh - normalizedLow) * 0.1;
  const ymin = normalizedLow - padding,
    ymax = normalizedHigh + padding;
  const sx = (x: number) => left + ((x - xmin) / (xmax - xmin)) * (right - left);
  const sy = (y: number) => bottom - ((y / magnitude - ymin) / (ymax - ymin)) * (bottom - top);
  const yticks = ticks(ymin * magnitude, ymax * magnitude, 3).filter(Number.isFinite);
  if (!yticks.length) yticks.push(...[low, 0, high].filter((n, i, a) => a.indexOf(n) === i));
  const xTicks = ticks(xmin, xmax, Math.max(2, Math.min(9, Math.round(W / 85))), discrete).filter(
    (x) => !discrete || Number.isSafeInteger(x),
  );
  const baseline = sy(0).toFixed(2);
  function move(event: PointerEvent<SVGSVGElement>) {
    const active = drag.current;
    if (active && slide && active.id === event.pointerId) {
      slide.onChange(active.start + (event.clientX - active.x) * active.perPixel);
      return;
    }
    if (!link) return;
    const rect = event.currentTarget.getBoundingClientRect();
    if (!rect.width) return;
    const raw =
      xmin + ((((event.clientX - rect.left) * W) / rect.width - left) / (right - left)) * (xmax - xmin);
    const x = linkedCoordinate(raw, bounds[0], bounds[1], discrete);
    setHover(x);
    linked?.set(x);
  }
  function leave() {
    setHover(null);
    linked?.set(null);
  }
  const shown =
    hover ??
    (linked && !linked.own ? linkedCoordinate(linked.value, bounds[0], bounds[1], discrete) : null);
  const readings =
    shown === null
      ? []
      : traces
          .filter((t, i) => traces.findIndex((o) => o.points === t.points) === i)
          .map((t) => {
            const i = nearestIndex(
              t.points.map((p) => p.x),
              shown,
            );
            const p = t.points[i];
            const label =
              t.style === 'signed-positive' || t.style === 'signed-negative' ? 'Product' : t.label;
            return p && Number.isFinite(p.y) ? label + ' = ' + readable(p.y, 4) : null;
          })
          .filter(Boolean);
  function end(event: PointerEvent<SVGSVGElement>) {
    if (drag.current?.id === event.pointerId) drag.current = null;
  }

  return (
    <figure className={'cv-plot' + (focusWhole ? ' is-focused' : '')} ref={figure} aria-label={title}>
      <figcaption>
        <strong>
          {title}
          {focus && <span className="cv-focus">{symbolLabels[focus]}</span>}
        </strong>
        <span className="cv-legend">
          {traces.map((trace) => (
            <span key={trace.label}>
              <i
                style={{
                  borderColor: trace.color,
                  borderTopStyle: trace.style === 'kernel' ? 'dashed' : 'solid',
                }}
              />
              {trace.label}
            </span>
          ))}
        </span>
      </figcaption>
      <svg
        className={slide ? 'cv-draggable' : undefined}
        viewBox={'0 0 ' + W + ' ' + H}
        role={slide ? 'slider' : 'img'}
        aria-label={slide ? 'Slide flipped kernel' : title + ' · ' + axis}
        aria-valuenow={slide?.value}
        aria-valuemin={slide?.min}
        aria-valuemax={slide?.max}
        aria-valuetext={slide ? readable(slide.value) + (discrete ? ' samples' : ' seconds') : undefined}
        tabIndex={slide ? 0 : undefined}
        onPointerDown={(event) => {
          if (!slide || !event.isPrimary || event.button !== 0) return;
          const rect = event.currentTarget.getBoundingClientRect();
          if (!rect.width || slide.min === slide.max) return;
          slide.onStart();
          drag.current = {
            id: event.pointerId,
            x: event.clientX,
            start: slide.value,
            perPixel: (((xmax - xmin) / (right - left)) * W) / rect.width,
          };
          event.currentTarget.setPointerCapture(event.pointerId);
        }}
        onPointerMove={move}
        onPointerLeave={leave}
        onPointerUp={end}
        onPointerCancel={end}
        onLostPointerCapture={end}
        onKeyDown={(event) => {
          if (!slide) return;
          const dir =
            event.key === 'ArrowLeft' || event.key === 'ArrowDown'
              ? -1
              : event.key === 'ArrowRight' || event.key === 'ArrowUp'
                ? 1
                : 0;
          if (!dir && event.key !== 'Home' && event.key !== 'End') return;
          event.preventDefault();
          slide.onStart();
          slide.onChange(
            dir ? slide.value + dir * slide.step : event.key === 'Home' ? slide.min : slide.max,
          );
        }}
      >
        <defs>
          <clipPath id={clip}>
            <rect x={left} y={top} width={right - left} height={bottom - top} />
          </clipPath>
        </defs>
        {xTicks.map((x) => (
          <g key={x} className={x === 0 ? 'cv-zero' : 'cv-grid'}>
            <path d={'M' + sx(x) + ',' + top + 'V' + bottom} />
            <text x={sx(x)} y={bottom + 15} textAnchor="middle">
              {readable(x, 4)}
            </text>
          </g>
        ))}
        {yticks.map((y) => (
          <g key={y} className={y === 0 ? 'cv-zero' : 'cv-grid'}>
            <path d={'M' + left + ',' + sy(y) + 'H' + right} />
            <text x={left - 7} y={sy(y) + 3} textAnchor="end">
              {readable(y, 3)}
            </text>
          </g>
        ))}
        <g clipPath={'url(#' + clip + ')'}>
          {highlight && (
            <rect
              x={sx(highlight[0]) - 1}
              y={top}
              width={Math.max(2, sx(highlight[1]) - sx(highlight[0]) + 2)}
              height={bottom - top}
              fill="#e9e5ff"
              opacity=".15"
            />
          )}
          {traces.map((trace) => {
            const positive = trace.style === 'signed-positive',
              negative = trace.style === 'signed-negative';
            const signed = positive || negative;
            const points = signed
              ? trace.points.map((p) => ({ x: p.x, y: positive ? Math.max(0, p.y) : Math.min(0, p.y) }))
              : trace.points;
            const finite = points.filter(
              (p, i) =>
                Number.isFinite(p.y) && (!signed || p.y !== 0 || (positive && trace.points[i].y === 0)),
            );
            const marks = discrete || trace.style === 'points';
            const stems = marks && discrete && trace.style !== 'points';
            const path = stems
              ? finite
                  .map((p) => 'M' + sx(p.x).toFixed(2) + ',' + baseline + 'V' + sy(p.y).toFixed(2))
                  .join('')
              : marks
                ? ''
                : linePaths(points, sx, sy, false);
            return (
              <g
                key={trace.label}
                stroke={trace.color}
                fill={trace.color}
                className={
                  focus && !focusWhole
                    ? trace.symbol === focus
                      ? 'cv-trace-focus'
                      : 'cv-trace-dim'
                    : undefined
                }
              >
                {signed && !discrete && (
                  <path d={linePaths(points, sx, sy, true)} stroke="none" fillOpacity=".23" />
                )}
                <path
                  d={path}
                  fill="none"
                  strokeDasharray={trace.style === 'kernel' ? '5 2' : undefined}
                  strokeWidth={trace.style === 'kernel' ? 1.8 : 2.1}
                  strokeLinejoin="round"
                />
                {marks &&
                  (finite.length <= 220 || !stems) &&
                  finite.map((p, i) => (
                    <circle
                      key={i}
                      cx={sx(p.x)}
                      cy={sy(p.y)}
                      r={trace.style === 'kernel' ? 2.6 : 3}
                      fill={trace.style === 'kernel' ? '#272a3a' : trace.color}
                      strokeWidth="1.5"
                    />
                  ))}
              </g>
            );
          })}
          {guide !== undefined && (
            <path
              d={'M' + sx(guide) + ',' + top + 'V' + bottom}
              stroke={scopeColors.output}
              strokeOpacity=".7"
              strokeDasharray="3 3"
            />
          )}
          {shown !== null && (
            <path
              className="cv-hover"
              d={'M' + sx(shown) + ',' + top + 'V' + bottom}
              stroke="#ffd59c"
              strokeDasharray="2 3"
            />
          )}
          {marker && Number.isFinite(marker.y) && (
            <circle cx={sx(marker.x)} cy={sy(marker.y)} r={4} fill={scopeColors.output} stroke="#fff" />
          )}
        </g>
      </svg>
      <div className="cv-axis">
        <span>
          {shown !== null && readings.length
            ? (discrete ? 'k = ' : 'τ = ') + readable(shown, 4) + ' · ' + readings.join(' · ')
            : hint}
        </span>
        {axis}
      </div>
    </figure>
  );
}
