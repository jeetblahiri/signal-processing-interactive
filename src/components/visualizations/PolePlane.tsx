'use client';

import {
  useEffect,
  useId,
  useRef,
  useState,
  type KeyboardEvent,
  type PointerEvent as ReactPointer,
} from 'react';
import type { Domain } from '../../lib/signal-engine/types';
import { complexText, type Complex } from '../../lib/transforms/rational';
import { readable, ticks } from './viewport';
import './pole-plane.css';
import { useFocusedSymbol } from '../learning/SymbolFocus';

export type PlaneRoot = {
  id: string;
  root: Complex;
  kind: 'pole' | 'zero';
  draggable?: boolean;
};
export type PlaneRegion = { low: number; high: number; stable: boolean; label: string };

const W = 300,
  H = 216,
  CX = 150,
  CY = 108;

/**
 * An s-plane or z-plane with draggable roots. Pointer moves are coalesced to one
 * update per animation frame. The shaded region of convergence turns green when
 * it contains the stability boundary (the jω-axis or the unit circle) and amber
 * when it does not. An optional frequency probe draws the boundary point e(ω) and
 * the vectors from every root to it: |H| is the product of the zero distances
 * over the product of the pole distances, times the gain.
 */
const PLANE_SYMBOLS = ['pole', 'zero', 'probe', 'boundary', 'roc'];

export default function PolePlane({
  domain,
  roots,
  region,
  originZeros = 0,
  pairs = [],
  probe = null,
  onDrag,
  step = 0.05,
  extent: extentProp,
}: {
  domain: Domain;
  roots: PlaneRoot[];
  region: PlaneRegion;
  originZeros?: number;
  pairs?: [string, string][];
  probe?: number | null;
  onDrag?: (id: string, point: Complex) => void;
  step?: number;
  /** Half-height of the visible plane in root units. */
  extent?: number;
}) {
  const clipId = useId();
  const [drag, setDrag] = useState<string | null>(null);
  const pending = useRef<{ id: string; point: Complex } | null>(null);
  const frame = useRef(0);
  const ct = domain === 'ct',
    extent = extentProp ?? (ct ? 3 : 2.15),
    scale = 100 / extent;
  const grid = ticks(-1.5 * extent, 1.5 * extent, 8).filter((v) => v !== 0);
  const labels = grid.filter((v) => Math.abs(v) <= 1.25 * extent);
  const xx = (v: number) => CX + v * scale,
    yy = (v: number) => CY - v * scale;
  const { low, high } = region;

  useEffect(() => () => cancelAnimationFrame(frame.current), []);

  function flush() {
    cancelAnimationFrame(frame.current);
    frame.current = 0;
    const next = pending.current;
    pending.current = null;
    if (next) onDrag?.(next.id, next.point);
  }
  function move(e: ReactPointer<SVGSVGElement>) {
    if (!drag) return;
    const matrix = e.currentTarget.getScreenCTM();
    if (!matrix) return;
    const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(matrix.inverse());
    pending.current = { id: drag, point: { re: (p.x - CX) / scale, im: (CY - p.y) / scale } };
    if (!frame.current) frame.current = requestAnimationFrame(flush);
  }
  function end(e: ReactPointer<SVGSVGElement>) {
    if (e.currentTarget.hasPointerCapture?.(e.pointerId))
      e.currentTarget.releasePointerCapture(e.pointerId);
    flush();
    setDrag(null);
  }
  function nudge(e: KeyboardEvent<SVGGElement>, r: PlaneRoot) {
    const big = e.shiftKey ? 5 : 1;
    const delta: Record<string, Complex> = {
      ArrowLeft: { re: -step * big, im: 0 },
      ArrowRight: { re: step * big, im: 0 },
      ArrowUp: { re: 0, im: step * big },
      ArrowDown: { re: 0, im: -step * big },
    };
    const d = delta[e.key];
    if (!d || !onDrag) return;
    e.preventDefault();
    onDrag(r.id, { re: r.root.re + d.re, im: r.root.im + d.im });
  }

  const circle = (r: number) =>
    `M ${CX - r} ${CY} a ${r} ${r} 0 1 0 ${2 * r} 0 a ${r} ${r} 0 1 0 ${-2 * r} 0 Z `;
  const lower = Number.isFinite(low) ? low : -5,
    upper = Number.isFinite(high) ? high : 5;
  const shade = region.stable ? '#c5ecdf' : '#fbe3c3';
  const probePoint =
    probe === null || !Number.isFinite(probe)
      ? null
      : ct
        ? { re: 0, im: probe }
        : { re: Math.cos(probe), im: Math.sin(probe) };
  const byId = new Map(roots.map((r) => [r.id, r]));
  const allZeros = [
    ...roots.filter((r) => r.kind === 'zero').map((r) => r.root),
    ...Array.from({ length: originZeros }, () => ({ re: 0, im: 0 })),
  ];
  const vectors = probePoint
    ? [...roots.filter((r) => r.kind === 'pole').map((r) => r.root), ...allZeros]
    : [];
  const boundaryName = ct ? 'jω-axis' : 'unit circle';
  // An equation symbol the reader points at (pᵢ, zᵢ, jω, the ROC, the boundary).
  const focus = useFocusedSymbol(PLANE_SYMBOLS);
  const focusText =
    focus === 'pole'
      ? '× Poles'
      : focus === 'zero'
        ? '○ Zeros'
        : focus === 'probe'
          ? probe === null
            ? 'No probe: the system is unstable'
            : '◆ Probe at ' + (ct ? 'jω' : 'e^jω')
          : focus === 'boundary'
            ? 'Stability boundary: ' + boundaryName
            : focus === 'roc'
              ? 'ROC: ' + region.label
              : null;

  return (
    <figure className="pole-plane">
      <svg
        viewBox={`0 0 ${W} ${H}`}
        className={(drag ? 'is-dragging' : '') + (focus ? ' focus-' + focus : '') || undefined}
        aria-label={
          (ct ? 's-plane' : 'z-plane') +
          ' pole-zero diagram, shaded region ' +
          region.label +
          ', ' +
          (region.stable ? 'BIBO stable' : 'BIBO unstable')
        }
        role="group"
        onPointerMove={move}
        onPointerUp={end}
        onPointerCancel={end}
      >
        <defs>
          <clipPath id={clipId}>
            <rect x="0" y="0" width={W} height={H} rx="10" />
          </clipPath>
        </defs>
        <g clipPath={'url(#' + clipId + ')'}>
          <rect x="0" y="0" width={W} height={H} fill="#f6f7fc" />
          {ct ? (
            <rect
              className="pp-roc"
              x={xx(lower)}
              width={(upper - lower) * scale}
              y="0"
              height={H}
              fill={shade}
            />
          ) : (
            <path
              className="pp-roc"
              d={
                circle(Number.isFinite(high) ? high * scale : 350) + (low > 0 ? circle(low * scale) : '')
              }
              fillRule="evenodd"
              fill={shade}
            />
          )}
          {[...grid, 0].map((v) => (
            <path
              key={v}
              d={`M ${xx(v)} 0 V${H} M0 ${yy(v)} H${W}`}
              stroke={v === 0 ? '#687087' : '#d7dbe4'}
              strokeWidth={v === 0 ? 1.25 : 0.7}
            />
          ))}
          {ct ? (
            <path d={`M${CX} 0 V${H}`} className="pp-boundary" />
          ) : (
            <circle cx={CX} cy={CY} r={scale} fill="none" className="pp-boundary" />
          )}
          {[low, high]
            .filter((v) => Number.isFinite(v) && (ct || v > 0))
            .map((v) =>
              ct ? (
                <path key={v} d={`M ${xx(v)} 0 V${H}`} stroke="#4f9c85" strokeDasharray="3 3" />
              ) : (
                <circle
                  key={v}
                  cx={CX}
                  cy={CY}
                  r={v * scale}
                  fill="none"
                  stroke="#4f9c85"
                  strokeDasharray="3 3"
                />
              ),
            )}
          <g fill="#465268" fontSize="10">
            <text x={CX + 5} y="13">
              {ct ? 'jω' : 'Im'}
            </text>
            <text textAnchor="end" x={W - 6} y={CY - 7}>
              {ct ? 'σ' : 'Re'}
            </text>
            {labels.map((v) => (
              <text key={v} x={xx(v)} y={CY + 14} textAnchor="middle">
                {readable(v)}
              </text>
            ))}
            {!ct && (
              <text x={xx(0.72)} y={yy(0.72) - 3} className="pp-boundary-label">
                |z| = 1
              </text>
            )}
          </g>
          <g className={'pp-status ' + (region.stable ? 'is-stable' : 'is-unstable')}>
            <rect x="6" y="6" width={region.stable ? 74 : 86} height="18" rx="9" />
            <text x={region.stable ? 43 : 49} y="18.5" textAnchor="middle">
              {region.stable ? 'BIBO stable' : 'BIBO unstable'}
            </text>
          </g>
          {pairs.map(([a, b]) => {
            const p = byId.get(a)?.root,
              q = byId.get(b)?.root;
            return p && q ? (
              <path
                key={a + b}
                d={`M ${xx(p.re)} ${yy(p.im)} L ${xx(q.re)} ${yy(q.im)}`}
                className="pp-pair"
              />
            ) : null;
          })}
          {probePoint &&
            vectors.map((r, i) => (
              <path
                key={i}
                d={`M ${xx(r.re)} ${yy(r.im)} L ${xx(probePoint.re)} ${yy(probePoint.im)}`}
                className="pp-vector"
              />
            ))}
          {probePoint && (
            <g transform={`translate(${xx(probePoint.re)} ${yy(probePoint.im)})`} className="pp-probe">
              <title>{'Probe point ' + (ct ? 'jω' : 'e^(jω)') + ' = ' + complexText(probePoint)}</title>
              {focus === 'probe' && <circle r="12" className="pp-halo" />}
              <rect x="-4" y="-4" width="8" height="8" transform="rotate(45)" />
            </g>
          )}
          {focusText && (
            <g className="pp-focus-label" pointerEvents="none">
              <rect x="6" y={H - 26} width={focusText.length * 6.2 + 16} height="20" rx="5" />
              <text x="14" y={H - 12}>
                {focusText}
              </text>
            </g>
          )}
          {originZeros > 0 && (
            <g transform={`translate(${CX} ${CY})`} className="pp-origin-zero">
              {focus === 'zero' && <circle r="13" className="pp-halo" />}
              <circle r="5.5" fill="none" stroke="#168575" strokeWidth="2.4" />
              {originZeros > 1 && (
                <text x="7" y="-6" fontSize="9" fill="#168575">
                  {originZeros}
                </text>
              )}
            </g>
          )}
          {roots.map((r) => {
            const label =
              (r.kind === 'zero' ? 'Zero at ' : 'Pole at ') +
              complexText(r.root) +
              (r.draggable ? '. Drag it, or use the arrow keys.' : '');
            return (
              <g
                key={r.id}
                transform={`translate(${xx(r.root.re)} ${yy(r.root.im)})`}
                className={
                  'pp-root is-' +
                  r.kind +
                  (r.draggable ? ' is-draggable' : '') +
                  (drag === r.id ? ' is-active' : '')
                }
                tabIndex={r.draggable ? 0 : undefined}
                role={r.draggable ? 'button' : undefined}
                aria-label={label}
                onKeyDown={r.draggable ? (e) => nudge(e, r) : undefined}
                onPointerDown={
                  r.draggable
                    ? (e) => {
                        e.preventDefault();
                        e.currentTarget.ownerSVGElement?.setPointerCapture(e.pointerId);
                        setDrag(r.id);
                      }
                    : undefined
                }
              >
                <title>{label}</title>
                {focus === r.kind && <circle r="13" className="pp-halo" />}
                <circle r="11" className="pp-hit" />
                {r.kind === 'zero' ? (
                  <circle r="5.5" stroke="#078170" fill="none" strokeWidth="2.7" />
                ) : (
                  <path
                    d="M-4.5 -4.5 L4.5 4.5 M4.5 -4.5 L-4.5 4.5"
                    stroke="#6949ba"
                    strokeWidth="2.8"
                    strokeLinecap="round"
                  />
                )}
              </g>
            );
          })}
        </g>
      </svg>
      <figcaption>
        × Pole　○ Zero　· Shaded: region of convergence · Dashed teal: stability boundary ({boundaryName}
        ){pairs.length > 0 && ' · Conjugate poles move together'}
        {probePoint && ' · ◆ Frequency probe'}
      </figcaption>
    </figure>
  );
}
