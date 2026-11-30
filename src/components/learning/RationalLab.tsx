import { useId, useMemo, useState, type PointerEvent as ReactPointer } from 'react';
import type { Domain, Experiment } from '../../lib/signal-engine/types';
import {
  complexText,
  denominatorRoots,
  real,
  type Complex,
  type Region,
} from '../../lib/transforms/rational';
import {
  initialRationalSettings,
  rationalFrequencyProbe,
  regionForSidedness,
  sampleRationalResponse,
  systemFromSettings,
  type PoleShape as Shape,
  type RationalSettings as Editor,
  type RationalSystem,
  type ResponseView,
} from '../../lib/transforms/rational-experiment';
import { LessonChart } from './LessonChart';

type DragTarget = 'first' | 'second' | 'mirror' | 'zero';
const fmt = (n: number) => Number(n.toPrecision(5)).toString();

function Coefficients({
  values,
  max,
  apply,
}: {
  values: number[];
  max: number;
  apply: (p: Complex[]) => void;
}) {
  const [one, setOne] = useState(String(Number(values[1].toPrecision(9)))),
    [two, setTwo] = useState(String(Number((values[2] ?? 0).toPrecision(9)))),
    [error, setError] = useState('');
  return (
    <form
      className="lesson-controls"
      onSubmit={(ev) => {
        ev.preventDefault();
        try {
          if (!one.trim() || (values.length === 3 && !two.trim()))
            throw new Error('Enter each coefficient.');
          const p = denominatorRoots(Number(one), values.length === 3 ? Number(two) : undefined);
          if (p.some((root) => Math.abs(root.re) > max + 1e-10 || Math.abs(root.im) > max + 1e-10))
            throw new Error(
              'Choose coefficients with root components between −' + max + ' and ' + max + '.',
            );
          apply(p);
          setError('');
        } catch (e) {
          setError((e as Error).message);
        }
      }}
    >
      <label>
        Denominator a₁
        <input
          type="number"
          step="any"
          aria-label="Denominator a1"
          value={one}
          onChange={(e) => setOne(e.target.value)}
        />
      </label>
      {values.length === 3 && (
        <label>
          Denominator a₂
          <input
            type="number"
            step="any"
            aria-label="Denominator a2"
            value={two}
            onChange={(e) => setTwo(e.target.value)}
          />
        </label>
      )}
      <button className="button" type="submit">
        Apply coefficients
      </button>
      {error && (
        <p role="alert" className="lesson-note">
          {error}
        </p>
      )}
    </form>
  );
}

function Plane({
  domain,
  system,
  region,
  editor,
  onDrag,
}: {
  domain: Domain;
  system: RationalSystem;
  region: Region;
  editor: Editor;
  onDrag: (t: DragTarget, z: Complex) => void;
}) {
  const clipId = useId();
  const [drag, setDrag] = useState<DragTarget | null>(null);
  const ct = domain === 'ct',
    extent = ct ? 3 : 2.15,
    scale = 100 / extent;
  const xx = (val: number) => 150 + val * scale,
    yy = (val: number) => 108 - val * scale;
  const { low, high } = region;
  const lower = Number.isFinite(low) ? low : -5,
    upper = Number.isFinite(high) ? high : 5;
  const plotMarkers: { root: Complex; tag: DragTarget; zero: boolean }[] = [
    {
      root: { re: editor.first, im: editor.shape === 'pair' ? editor.imag : 0 },
      tag: 'first',
      zero: false,
    },
  ];
  if (editor.shape === 'real')
    plotMarkers.push({ root: real(editor.second), tag: 'second', zero: false });
  if (editor.shape === 'pair')
    plotMarkers.push({ root: { re: editor.first, im: -editor.imag }, tag: 'mirror', zero: false });
  if (editor.hasZero && editor.shape !== 'single')
    plotMarkers.push({ root: real(editor.zero), tag: 'zero', zero: true });
  function move(e: ReactPointer<SVGSVGElement>) {
    if (!drag) return;
    const matrix = e.currentTarget.getScreenCTM();
    if (!matrix) return;
    const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(matrix.inverse());
    onDrag(drag, { re: (p.x - 150) / scale, im: (108 - p.y) / scale });
  }
  function end(e: ReactPointer<SVGSVGElement>) {
    if (e.currentTarget.hasPointerCapture(e.pointerId))
      e.currentTarget.releasePointerCapture(e.pointerId);
    setDrag(null);
  }
  // Donut cutout paints the annular ROC, including an unbounded exterior.
  const circle = (r: number) =>
    'M ' +
    (150 - r) +
    ' 108 a ' +
    r +
    ' ' +
    r +
    ' 0 1 0 ' +
    2 * r +
    ' 0 a ' +
    r +
    ' ' +
    r +
    ' 0 1 0 ' +
    -2 * r +
    ' 0 Z ';
  return (
    <figure style={{ margin: 0, minWidth: 0 }}>
      <svg
        viewBox="0 0 300 216"
        style={{
          width: '100%',
          height: 230,
          display: 'block',
          background: '#f6f7fc',
          borderRadius: 10,
          touchAction: drag ? 'none' : undefined,
        }}
        aria-label={(ct ? 's-plane' : 'z-plane') + ' pole-zero diagram, shaded region ' + region.label}
        role="img"
        onPointerMove={move}
        onPointerUp={end}
        onPointerCancel={end}
      >
        <defs>
          <clipPath id={clipId}>
            <rect x="0" y="0" width="300" height="216" rx="10" />
          </clipPath>
        </defs>
        <g clipPath={'url(#' + clipId + ')'}>
          {ct ? (
            <rect x={xx(lower)} width={(upper - lower) * scale} y="0" height="216" fill="#c5ecdf" />
          ) : (
            <path
              d={
                circle(Number.isFinite(high) ? high * scale : 350) + (low > 0 ? circle(low * scale) : '')
              }
              fillRule="evenodd"
              fill="#c5ecdf"
            />
          )}
          {[-3, -2, -1, 0, 1, 2, 3].map((v) => (
            <g key={v} stroke={v === 0 ? '#687087' : '#d7dbe4'} strokeWidth={v === 0 ? 1.25 : 0.7}>
              <path d={'M ' + xx(v) + ' 0 V216 M0 ' + yy(v) + ' H300'} />
            </g>
          ))}
          {ct ? (
            <path d="M150 0 V216" stroke="#168d7f" strokeDasharray="4 4" />
          ) : (
            <circle
              cx="150"
              cy="108"
              r={scale}
              fill="none"
              stroke="#168d7f"
              strokeDasharray="4 4"
              strokeWidth="1.5"
            />
          )}
          {[low, high]
            .filter((v) => Number.isFinite(v) && (ct || v > 0))
            .map((v) =>
              ct ? (
                <path key={v} d={'M ' + xx(v) + ' 0 V216'} stroke="#4f9c85" strokeDasharray="3 3" />
              ) : (
                <circle
                  key={v}
                  cx="150"
                  cy="108"
                  r={v * scale}
                  fill="none"
                  stroke="#4f9c85"
                  strokeDasharray="3 3"
                />
              ),
            )}
          <g fill="#465268" fontSize="10">
            <text x="155" y="13">
              {ct ? 'jω' : 'Im'}
            </text>
            <text textAnchor="end" x="294" y="101">
              {ct ? 'σ' : 'Re'}
            </text>
            {[-2, -1, 1, 2].map((v) => (
              <text key={v} x={xx(v)} y="122" textAnchor="middle">
                {v}
              </text>
            ))}
          </g>
          {system.zeros.some((z) => z.re === 0 && z.im === 0) && (
            <circle cx="150" cy="108" r="5.5" fill="none" stroke="#168575" strokeWidth="2.4" />
          )}
          {plotMarkers.map(({ root, tag, zero }) => (
            <g
              key={tag}
              transform={'translate(' + xx(root.re) + ' ' + yy(root.im) + ')'}
              style={{ cursor: 'grab', touchAction: 'none' }}
              onPointerDown={(e) => {
                e.preventDefault();
                e.currentTarget.ownerSVGElement?.setPointerCapture(e.pointerId);
                setDrag(tag);
              }}
            >
              <title>
                {(zero ? 'Zero ' : 'Pole ') +
                  complexText(root) +
                  ' · adjust by dragging or using the controls'}
              </title>
              <circle r="10" fill="transparent" />
              {zero ? (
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
          ))}
        </g>
      </svg>
      <figcaption style={{ fontSize: 13, marginTop: 5 }}>
        × Pole　○ Zero　·　Shaded region of convergence
      </figcaption>
    </figure>
  );
}

function Slider({
  label,
  value,
  min,
  max,
  change,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  change: (v: number) => void;
}) {
  return (
    <label>
      {label} <output>{fmt(value)}</output>
      <input
        aria-label={label}
        type="range"
        min={min}
        max={max}
        step=".05"
        value={value}
        onChange={(e) => change(e.currentTarget.valueAsNumber)}
      />
    </label>
  );
}

function ExperimentView({ lesson, domain }: { lesson: string; domain: Domain }) {
  const [e, setE] = useState<Editor>(() => initialRationalSettings(domain, lesson === 'poles')),
    [response, setResponse] = useState<ResponseView>('time');
  const [probe, setProbe] = useState(0.5);
  const ct = domain === 'ct',
    max = ct ? 2.5 : 1.8;
  const patch = (part: Partial<Editor>) => setE((old) => ({ ...old, ...part }));
  const system = useMemo(() => systemFromSettings(domain, e), [domain, e]);
  const roc = regionForSidedness(system, e.sided);
  function drag(tag: DragTarget, point: Complex) {
    const snap = (n: number, low: number, high: number) =>
      Math.round(Math.max(low, Math.min(high, n)) * 20) / 20;
    const val = snap(point.re, -max, max);
    if (tag === 'zero') patch({ zero: val });
    else if (tag === 'second') patch({ second: val });
    else
      patch({
        first: val,
        ...(e.shape === 'pair' ? { imag: snap(Math.abs(point.im), 0.05, max) } : {}),
      });
  }
  const points = useMemo(() => sampleRationalResponse(system, roc, response), [system, roc, response]);
  const series = [
    {
      label: response === 'frequency' ? 'Magnitude' : ct ? 'h(t)' : 'h[n]',
      points,
      color: '#bba6ff',
      stems: response === 'time' && !ct,
    },
  ];
  const measurement = rationalFrequencyProbe(system, roc, probe);
  return (
    <>
      <div className="lesson-controls">
        <label>
          Pole configuration
          <select
            aria-label="Pole configuration"
            value={e.shape}
            onChange={(ev) => patch({ shape: ev.target.value as Shape })}
          >
            <option value="single">First order · real pole</option>
            <option value="real">Second order · real poles</option>
            <option value="pair">Second order · conjugate pair</option>
          </select>
        </label>
        <Slider
          label={e.shape === 'pair' ? 'Pole real part' : 'First pole'}
          value={e.first}
          min={-max}
          max={max}
          change={(first) => patch({ first })}
        />
        {e.shape === 'real' && (
          <Slider
            label="Second pole"
            value={e.second}
            min={-max}
            max={max}
            change={(second) => patch({ second })}
          />
        )}
        {e.shape === 'pair' && (
          <Slider
            label="Pole imaginary magnitude"
            value={e.imag}
            min={0.05}
            max={max}
            change={(imag) => patch({ imag })}
          />
        )}
        {e.shape !== 'single' && (
          <label>
            Numerator
            <select
              aria-label="Numerator"
              value={e.hasZero ? 'one' : 'none'}
              onChange={(ev) => patch({ hasZero: ev.target.value === 'one' })}
            >
              <option value="none">No adjustable zero</option>
              <option value="one">One real zero</option>
            </select>
          </label>
        )}
        {e.shape !== 'single' && e.hasZero && (
          <Slider
            label="Real zero"
            value={e.zero}
            min={-max}
            max={max}
            change={(zero) => patch({ zero })}
          />
        )}
        <label>
          Region of convergence
          <select
            aria-label="Region of convergence"
            value={roc.sided}
            onChange={(ev) => patch({ sided: ev.target.value as Region['sided'] })}
          >
            {system.regions.map((r) => (
              <option value={r.sided} key={r.sided}>
                {r.sided} · {r.label}
              </option>
            ))}
          </select>
        </label>
      </div>
      <p className="lesson-readout">
        <strong>{system.formula}</strong>　{roc.label}
      </p>
      {system.cancelled.length > 0 && (
        <p className="lesson-note">
          A pole and zero cancel at {system.cancelled.map(complexText).join(', ')}. The displayed
          transfer function and shading use the reduced expression.
        </p>
      )}
      <details style={{ margin: '0.65rem 0' }}>
        <summary>System equation and denominator coefficients</summary>
        <p className="lesson-readout">{system.dynamics}</p>
        <p className="lesson-note">
          {ct
            ? 'The differential equation relates input and output under the transfer-function convention.'
            : 'The difference equation relates current and delayed samples. The unilateral transform sums from n = 0 and can retain initial conditions. This plot uses the bilateral transform.'}{' '}
          The leading denominator coefficient is 1.
        </p>
        <Coefficients
          key={system.coefficients.join(',')}
          values={system.coefficients}
          max={max}
          apply={(roots) => {
            const p = roots[0];
            patch({
              shape: roots.length === 1 ? 'single' : p.im ? 'pair' : 'real',
              first: p.re,
              second: roots[1]?.re ?? e.second,
              imag: Math.abs(p.im) || e.imag,
            });
          }}
        />
      </details>
      {system.pair && (
        <p className="lesson-note">
          {ct
            ? 'Natural frequency ' +
              fmt(system.pair.naturalFrequency) +
              ' rad/s · damping ratio ' +
              fmt(system.pair.dampingRatio) +
              ' · damped frequency ' +
              fmt(system.pair.dampedFrequency) +
              ' rad/s.'
            : 'Pole radius ' +
              fmt(system.pair.radius) +
              ' · oscillation angle ' +
              fmt(system.pair.angle) +
              ' rad/sample.'}
        </p>
      )}
      <Plane domain={domain} system={system} region={roc} editor={e} onDrag={drag} />
      <p className="lesson-note">
        <strong>
          {roc.sided} · {roc.causal ? 'causal' : 'noncausal'} ·{' '}
          {roc.stable ? 'BIBO stable' : 'BIBO unstable'}.
        </strong>{' '}
        The ROC {roc.stable ? 'contains' : 'excludes'}{' '}
        {ct ? 'the imaginary axis' : 'the entire unit circle'}.{' '}
        {ct
          ? 'A stable system has H(jω) as its Fourier response.'
          : 'A stable system has H(eʲω) as its Fourier response.'}
      </p>
      <div className="lesson-controls">
        <label>
          Response view
          <select
            aria-label="Response view"
            value={response}
            onChange={(ev) => setResponse(ev.target.value as typeof response)}
          >
            <option value="time">Impulse response</option>
            <option value="frequency">Frequency response</option>
          </select>
        </label>
        {response === 'frequency' && roc.stable && (
          <label>
            Frequency probe{' '}
            <output>
              {fmt(measurement.omega)} {ct ? 'rad/s' : 'rad/sample'}
            </output>
            <input
              aria-label="Frequency probe"
              type="range"
              min="0"
              max="1"
              step=".005"
              value={probe}
              onChange={(ev) => setProbe(ev.target.valueAsNumber)}
            />
          </label>
        )}
      </div>
      {points.length > 0 ? (
        <LessonChart
          title={response === 'time' ? 'Impulse response' : 'Frequency response magnitude'}
          xLabel={
            response === 'time' ? (ct ? 'Time (s)' : 'Sample n') : ct ? 'ω (rad/s)' : 'ω (rad/sample)'
          }
          yLabel={response === 'time' ? 'Amplitude' : 'Magnitude'}
          series={series}
        />
      ) : (
        <p className="lesson-note">
          The Fourier integral or sum fails to converge absolutely for this ROC. Change the pole
          positions or ROC to inspect a stable frequency response.
        </p>
      )}
      {response === 'frequency' && measurement.value && measurement.magnitude !== null && (
        <p className="lesson-readout">
          At ω = {fmt(measurement.omega)}, H = {complexText(measurement.value)} and |H| ={' '}
          {fmt(measurement.magnitude)}.
        </p>
      )}
    </>
  );
}

export default function RationalLab({ lesson, experiment }: { lesson: string; experiment: Experiment }) {
  const [chosen, setChosen] = useState<Domain>(experiment.domain);
  const domain = lesson === 'poles' ? chosen : lesson === 'laplace' ? 'ct' : 'dt';
  return (
    <>
      {lesson === 'poles' && (
        <div className="lesson-controls">
          <label>
            Transform plane
            <select
              value={chosen}
              aria-label="Transform plane"
              onChange={(e) => setChosen(e.target.value as Domain)}
            >
              <option value="ct">Laplace s-plane</option>
              <option value="dt">Z-transform z-plane</option>
            </select>
          </label>
        </div>
      )}
      <ExperimentView key={lesson + domain} lesson={lesson} domain={domain} />
    </>
  );
}
