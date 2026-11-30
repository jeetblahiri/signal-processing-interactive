'use client';
import { useMemo, useState } from 'react';
import type { Domain } from '../../lib/signal-engine/types';
import type { Component } from '../../lib/transforms/spectral';
import { spectralView } from '../../lib/transforms/spectral';
import { fourierLaws, propertyExperiment } from '../../lib/transforms/properties';
import type { FourierLaw } from '../../lib/transforms/properties';
import { LessonChart } from './LessonChart';

const fmt = (v: number) => Number(v.toPrecision(5)).toString();
function propertyOptions(domain: Domain): FourierLaw[] {
  return (Object.keys(fourierLaws) as FourierLaw[]).filter((law) =>
    domain === 'ct' ? !['periodicity', 'expansion'].includes(law) : law !== 'duality',
  );
}
const componentOptions: Component[] = ['Magnitude', 'Phase', 'Real', 'Imaginary'];
function PropertyControls({ domain }: { domain: Domain }) {
  const ct = domain === 'ct';
  const [law, setLaw] = useState<FourierLaw>('delay'),
    [value, setValue] = useState(1),
    [band, setBand] = useState(12),
    [component, setComponent] = useState<Component>('Phase');
  const data = useMemo(() => propertyExperiment(domain, law, value, band), [domain, law, value, band]);
  const units = ct ? 'rad/s' : 'rad/sample',
    time = ct ? 'Time t (s)' : 'Index n';
  const amount = (label: string, min: number, max: number, step: number, unit = '') => (
    <label>
      {label}{' '}
      <strong>
        {fmt(value)} {unit}
      </strong>
      <input
        aria-label={label}
        type="range"
        value={value}
        min={min}
        max={max}
        step={step}
        onChange={(e) => setValue(+e.target.value)}
      />
    </label>
  );
  const setProperty = (name: FourierLaw) => {
    setLaw(name);
    setValue(name === 'scaling' || name === 'expansion' ? 2 : 1);
  };
  return (
    <>
      <p>
        {ct
          ? 'The reference input has real part g(t) and imaginary part ½g(t−½), where g is a triangular pulse of unit height and half-width 1 s. Its CTFT follows from the squared sinc pair. The second input h is a triangular pulse of half-width 0.5 s.'
          : 'The reference input is a five-sample complex sequence on n = −2,…,2. An auxiliary real sequence [0.5, 1, −0.25] starts at n = 0. All other samples are zero.'}{' '}
        Compare the measured transform of the operated signal with the identity’s prediction.
      </p>
      <div className="lesson-controls">
        <label>
          Fourier property
          <select value={law} onChange={(e) => setProperty(e.target.value as FourierLaw)}>
            {propertyOptions(domain).map((id) => (
              <option key={id} value={id}>
                {fourierLaws[id]}
              </option>
            ))}
          </select>
        </label>
        {law === 'linearity' && amount('Source gain', -2, 2, 0.25)}
        {law === 'delay' &&
          amount('Delay d', ct ? -2 : -5, ct ? 2 : 5, ct ? 0.25 : 1, ct ? 's' : 'samples')}
        {law === 'modulation' && amount('Angular shift', ct ? -6 : -3, ct ? 6 : 3, 0.25, units)}
        {(law === 'scaling' || law === 'expansion') && (
          <label>
            {ct ? 'Scale factor' : 'Integer factor'}
            <select value={value} onChange={(e) => setValue(+e.target.value)}>
              {(ct ? [-2, -1, -0.5, 0.5, 1, 2] : [1, 2, 3, 4]).map((n) => (
                <option key={n} value={n}>
                  {n}
                </option>
              ))}
            </select>
          </label>
        )}
        {ct && (
          <label>
            Property frequency span <strong>±{band} rad/s</strong>
            <input
              aria-label="Property frequency span"
              type="range"
              min={4}
              max={36}
              step={1}
              value={band}
              onChange={(e) => setBand(+e.target.value)}
            />
          </label>
        )}
        {law !== 'parseval' && (
          <label>
            Comparison component
            <select value={component} onChange={(e) => setComponent(e.target.value as Component)}>
              {componentOptions.map((c) => (
                <option key={c}>{c}</option>
              ))}
            </select>
          </label>
        )}
      </div>
      <p className="lesson-readout">{data.formula}</p>
      <LessonChart
        title={
          law === 'parseval' || law === 'periodicity'
            ? 'Complex reference input'
            : 'Original and operated signals'
        }
        xLabel={time}
        series={[
          { label: 'Input · real', stems: !ct, points: spectralView(data.baseline, 'Real') },
          { label: 'Input · imaginary', stems: !ct, points: spectralView(data.baseline, 'Imaginary') },
          ...(['parseval', 'periodicity'].includes(law)
            ? []
            : [
                { label: 'Output · real', stems: !ct, points: spectralView(data.transformed, 'Real') },
                {
                  label: 'Output · imaginary',
                  stems: !ct,
                  points: spectralView(data.transformed, 'Imaginary'),
                },
              ]),
        ]}
      />
      {law === 'parseval' ? (
        <>
          <LessonChart
            title="Spectral energy density"
            xLabel={'Angular frequency ω (' + units + ')'}
            yLabel="|X|²/(2π)"
            series={[{ label: 'Energy density', points: data.energyDensity }]}
          />
          <p className="lesson-readout">
            Time energy {fmt(data.timeEnergy)} · Spectral energy {fmt(data.frequencyEnergy)} · Absolute
            difference {fmt(data.energyError)}
          </p>
        </>
      ) : (
        <>
          <LessonChart
            title="Measured and predicted transform"
            xLabel={'Angular frequency ω (' + units + ')'}
            yLabel={component === 'Phase' ? 'Phase (rad)' : component}
            series={[
              { label: 'Measured', points: spectralView(data.observed, component) },
              { label: 'Predicted', points: spectralView(data.predicted, component) },
            ]}
          />
          <p className="lesson-readout">Maximum complex residual |Y − Yₚᵣₑ𝒹| = {fmt(data.maxError)}</p>
        </>
      )}
      <p className="lesson-note">
        {data.explanation}{' '}
        {ct
          ? 'The observed transform uses a 1,024-subinterval trapezoidal integral.'
          : 'The measured DTFT uses the full finite record.'}
      </p>
    </>
  );
}

export function FourierProperties({ domain }: { domain: Domain }) {
  const [open, setOpen] = useState(false);
  return (
    <section>
      <button type="button" aria-expanded={open} onClick={() => setOpen(!open)}>
        {open ? 'Close transform properties' : 'Explore transform properties'}
      </button>
      {open && <PropertyControls key={domain} domain={domain} />}
    </section>
  );
}
