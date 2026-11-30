'use client';

import { useMemo, useState } from 'react';
import type { Domain, Point } from '../../lib/signal-engine/types';
import {
  magnitude,
  phaseFloor,
  spectralPhase,
  spectralView,
  type Coefficient,
  type Component,
  type Complex,
} from '../../lib/transforms/spectral';
import { readable } from '../visualizations/viewport';
import { LessonChart } from './LessonChart';
import './fourier-learning.css';

type SpectrumRecord = {
  original: Point[];
  bins: Coefficient[];
  coefficientAt: (omega: number) => Complex;
};
type Reference = { model: SpectrumRecord; label: string };
export function useFrequencyComparison(initial: number) {
  const [omega, setOmega] = useState(initial);
  const [reference, pin] = useState<Reference | null>(null);
  return { omega, setOmega, reference, pin };
}
const tau = 2 * Math.PI;
const ink = '#78dccc',
  pinnedInk = '#ffba80';
const format = (value: number) => (Number.isFinite(value) ? readable(value, 5) : 'Unavailable');
function reading(c: Complex, floor: number) {
  const phase = spectralPhase(c, floor);
  return {
    phase,
    angle: Number.isFinite(phase) ? format(phase) + ' rad' : 'Undefined',
    amplitude: format(magnitude(c)),
    rectangular:
      Number.isFinite(c.re) && Number.isFinite(c.im)
        ? format(c.re) + (c.im < 0 ? ' − j' : ' + j') + format(Math.abs(c.im))
        : 'Unavailable',
  };
}
function VectorPair({ live, reference }: { live: Complex; reference?: Complex }) {
  const vectors = [
    ...(reference ? [{ value: reference, color: pinnedInk, reference: true }] : []),
    { value: live, color: ink, reference: false },
  ].filter(({ value: c }) => Number.isFinite(c.re) && Number.isFinite(c.im));
  const scale =
    Math.max(0, ...vectors.flatMap(({ value }) => [Math.abs(value.re), Math.abs(value.im)])) || 1;
  return (
    <svg
      className="fourier-vectors"
      viewBox="0 0 118 108"
      role="img"
      aria-label="Complex coefficient vectors on shared real and imaginary axes"
    >
      <path d="M6 54H112M58 7V101" fill="none" stroke="#565c76" />
      <text x="98" y="68">
        Re
      </text>
      <text x="65" y="13">
        Im
      </text>
      {vectors.map(({ value, color, reference: r }) => {
        const x = 58 + 39 * (value.re / scale),
          y = 54 - 39 * (value.im / scale);
        return (
          <g key={r ? 'ref' : 'live'} stroke={color}>
            <line
              x1="58"
              y1="54"
              x2={x}
              y2={y}
              strokeWidth={r ? 4 : 2}
              strokeDasharray={r ? '4 3' : undefined}
            />
            <circle cx={x} cy={y} r={r ? 4 : 2.7} fill={r ? 'none' : color} />
          </g>
        );
      })}
    </svg>
  );
}

type Props = {
  domain: Domain;
  component: Component;
  model: SpectrumRecord;
  label: string;
  lens: ReturnType<typeof useFrequencyComparison>;
  inverse?: Point[];
};
export function FourierComparison({ domain, component, model, label, lens, inverse }: Props) {
  const ct = domain === 'ct',
    { reference, pin } = lens;
  const [cycles, setCycles] = useState(false);
  const factor = cycles ? tau : 1,
    units = ct ? (cycles ? 'Hz' : 'rad/s') : cycles ? 'cycles/sample' : 'rad/sample';
  const lo = model.bins[0].x,
    hi = model.bins[model.bins.length - 1].x;
  const omega = Math.max(lo, Math.min(hi, lens.omega));
  const observation = useMemo(() => model.coefficientAt(omega), [model, omega]);
  const saved = useMemo(() => reference?.model.coefficientAt(omega), [reference, omega]);
  const liveFloor = useMemo(() => phaseFloor(model.bins), [model.bins]);
  const refFloor = useMemo(() => (reference ? phaseFloor(reference.model.bins) : 0), [reference]);
  const current = reading(observation, liveFloor),
    ref = saved ? reading(saved, refFloor) : null;
  const angle = ref ? current.phase - ref.phase : NaN;
  const relativeMagnitude =
    saved && magnitude(saved) > refFloor ? magnitude(observation) / magnitude(saved) : NaN;
  const series = useMemo(() => {
    const line = (record: SpectrumRecord, label: string, color: string) => ({
      label,
      color,
      wrapPeriod: component === 'Phase' ? tau : undefined,
      points: spectralView(record.bins, component)
        .filter((p) => p.x >= lo && p.x <= hi)
        .map((p) => ({ x: p.x / factor, y: p.y })),
    });
    return [
      ...(reference ? [line(reference.model, 'Reference', pinnedInk)] : []),
      line(model, 'Current', ink),
    ];
  }, [model, reference, component, factor, lo, hi]);
  const traces = [
    ...(reference
      ? [{ label: 'Reference input', color: pinnedInk, stems: !ct, points: reference.model.original }]
      : []),
    { label: 'Current input', color: ink, stems: !ct, points: model.original },
    ...(inverse ? [{ label: 'Finite-band inverse', points: inverse, color: '#b49bff' }] : []),
  ];
  const unitStep = (hi - lo) / (model.bins.length - 1);
  return (
    <div className="fourier-comparison">
      <div className="fourier-reference">
        <button className="button mini" onClick={() => pin({ model, label })}>
          {reference ? 'Replace reference' : 'Pin current signal'}
        </button>
        {reference ? (
          <>
            <span>Reference · {reference.label}</span>
            <button className="text-btn" onClick={() => pin(null)}>
              Clear reference
            </button>
          </>
        ) : (
          <span>Pin a signal, then change its parameters to compare the two spectra.</span>
        )}
      </div>
      <LessonChart
        title={ct ? 'Finite-band reconstruction' : 'Finite sequence'}
        xLabel={ct ? 'Time t (s)' : 'Sample index n'}
        series={traces}
      />
      <div className="fourier-axis">
        <label>
          Frequency units{' '}
          <select
            aria-label="Frequency units"
            value={cycles ? 'cycles' : 'angular'}
            onChange={(e) => setCycles(e.target.value === 'cycles')}
          >
            <option value="angular">{ct ? 'Radians per second' : 'Radians per sample'}</option>
            <option value="cycles">{ct ? 'Hertz' : 'Cycles per sample'}</option>
          </select>
        </label>
        <span>
          {component === 'Phase'
            ? 'Phase is wrapped to ±π. Gaps mark wraps or negligible magnitude.'
            : 'Choose a frequency on the spectrum or use the arrow keys.'}
        </span>
      </div>
      <LessonChart
        title={ct ? 'Continuous-time spectrum' : 'Two periods of the DTFT'}
        xLabel={(cycles ? 'Frequency f' : 'Angular frequency ω') + ' (' + units + ')'}
        yLabel={component === 'Phase' ? 'Phase (rad)' : component}
        series={series}
        selection={{
          label: 'Select frequency on spectrum',
          x: omega / factor,
          step: unitStep / factor,
          select: (value) => lens.setOmega(Math.max(lo, Math.min(hi, value * factor))),
        }}
      />
      <section className="fourier-readout" aria-label="Frequency probe">
        <VectorPair live={observation} reference={saved} />
        <div className="fourier-probe-body">
          <div className="fourier-probe-title">
            <h4>Frequency probe</h4>
            <strong>
              {format(omega / factor)} {units}
            </strong>
            <button className="button mini" onClick={() => lens.setOmega(0)}>
              DC
            </button>
            {!ct && (
              <button
                className="button mini"
                onClick={() => lens.setOmega(omega > 0 ? omega - tau : omega + tau)}
              >
                One period across
              </button>
            )}
          </div>
          <input
            type="range"
            aria-label="Probe frequency"
            min={lo / factor}
            max={hi / factor}
            step="any"
            value={omega / factor}
            onChange={(e) => lens.setOmega(Number(e.target.value) * factor)}
            onKeyDown={(e) => {
              if (['ArrowRight', 'ArrowUp', 'ArrowLeft', 'ArrowDown'].includes(e.key)) {
                e.preventDefault();
                lens.setOmega(
                  Math.min(
                    hi,
                    Math.max(
                      lo,
                      omega + (['ArrowRight', 'ArrowUp'].includes(e.key) ? 1 : -1) * unitStep,
                    ),
                  ),
                );
              }
            }}
          />
          <table>
            <thead>
              <tr>
                <th>Signal</th>
                <th>X</th>
                <th>|X|</th>
                <th>Phase</th>
              </tr>
            </thead>
            <tbody>
              {[
                ...(ref ? [{ name: 'Reference', data: ref }] : []),
                { name: 'Current', data: current },
              ].map(({ name, data }) => (
                <tr key={name}>
                  <th scope="row">{name}</th>
                  <td data-label="X">{data.rectangular}</td>
                  <td data-label="|X|">{data.amplitude}</td>
                  <td data-label="Phase">{data.angle}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {Number.isFinite(relativeMagnitude) && (
            <p>
              Current magnitude is <b>{format(relativeMagnitude)}×</b> the reference at this frequency.
            </p>
          )}
          {Number.isFinite(angle) && (
            <p>
              Phase change at this frequency{' '}
              <b>{format(Math.atan2(Math.sin(angle), Math.cos(angle)))} rad</b> (wrapped).
            </p>
          )}
          {!Number.isFinite(current.phase) && (
            <p>
              {Number.isFinite(magnitude(observation))
                ? 'The magnitude is zero or below the display threshold, so the phase has no reliable reading.'
                : 'This record exceeds the numerical range at this frequency.'}
            </p>
          )}
        </div>
      </section>
    </div>
  );
}
