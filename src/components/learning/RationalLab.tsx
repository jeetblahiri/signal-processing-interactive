import { useMemo, useState } from 'react';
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
  rationalFrequencyMax,
  rationalFrequencyProbe,
  regionForSidedness,
  sampleRationalDelay,
  sampleRationalPhase,
  sampleRationalResponse,
  systemFromSettings,
  type PoleShape as Shape,
  type RationalSettings as Editor,
  type RationalSystem,
} from '../../lib/transforms/rational-experiment';
import { useLabSetting } from './LabScope';
import { LessonChart } from './LessonChart';
import PolePlane, { type PlaneRoot } from '../visualizations/PolePlane';
import { CursorLink } from '../visualizations/LinkedCursor';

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

/** Draggable roots of the editor, with the structural DT zeros drawn at the origin. */
function planeRoots(editor: Editor): PlaneRoot[] {
  const roots: PlaneRoot[] = [
    {
      id: 'first',
      root: { re: editor.first, im: editor.shape === 'pair' ? editor.imag : 0 },
      kind: 'pole',
      draggable: true,
    },
  ];
  if (editor.shape === 'real')
    roots.push({ id: 'second', root: real(editor.second), kind: 'pole', draggable: true });
  if (editor.shape === 'pair')
    roots.push({
      id: 'mirror',
      root: { re: editor.first, im: -editor.imag },
      kind: 'pole',
      draggable: true,
    });
  if (editor.hasZero && editor.shape !== 'single')
    roots.push({ id: 'zero', root: real(editor.zero), kind: 'zero', draggable: true });
  return roots;
}

function originZeroCount(system: RationalSystem, editor: Editor) {
  const atOrigin = system.zeros.filter((z) => z.re === 0 && z.im === 0).length;
  const editable = editor.hasZero && editor.shape !== 'single' && editor.zero === 0 ? 1 : 0;
  return Math.max(0, atOrigin - editable);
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
        step=".01"
        value={value}
        onChange={(e) => change(e.currentTarget.valueAsNumber)}
      />
    </label>
  );
}

function ExperimentView({ lesson, domain }: { lesson: string; domain: Domain }) {
  const [e, setE] = useLabSetting<Editor>('settings', () =>
    initialRationalSettings(domain, lesson === 'poles'),
  );
  const [probe, setProbe] = useLabSetting('probe', 0.5);
  const ct = domain === 'ct',
    max = ct ? 2.5 : 1.8;
  const patch = (part: Partial<Editor>) => setE((old) => ({ ...old, ...part }));
  const system = useMemo(() => systemFromSettings(domain, e), [domain, e]);
  const roc = regionForSidedness(system, e.sided);
  function drag(tag: string, point: Complex) {
    const snap = (n: number, low: number, high: number) =>
      Math.round(Math.max(low, Math.min(high, n)) * 100) / 100;
    const val = snap(point.re, -max, max);
    if (tag === 'zero') patch({ zero: val });
    else if (tag === 'second') patch({ second: val });
    else
      patch({
        first: val,
        // The conjugate stays locked: either pole sets the shared imaginary magnitude.
        ...(e.shape === 'pair' ? { imag: snap(Math.abs(point.im), 0.05, max) } : {}),
      });
  }
  const responses = useMemo(
    () => ({
      impulse: sampleRationalResponse(system, roc, 'time'),
      magnitude: sampleRationalResponse(system, roc, 'frequency'),
      phase: sampleRationalPhase(system, roc),
      delay: sampleRationalDelay(system, roc),
    }),
    [system, roc],
  );
  const measurement = rationalFrequencyProbe(system, roc, probe);
  const top = rationalFrequencyMax(domain);
  const selection = {
    x: measurement.omega,
    step: top / 200,
    label: 'Frequency probe',
    select: (omega: number) => setProbe(Math.max(0, Math.min(1, omega / top))),
  };
  const wAxis = ct ? 'ω (rad/s)' : 'ω (rad/sample)';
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
      <PolePlane
        domain={domain}
        roots={planeRoots(e)}
        region={roc}
        originZeros={originZeroCount(system, e)}
        pairs={e.shape === 'pair' ? [['first', 'mirror']] : []}
        probe={roc.stable ? measurement.omega : null}
        onDrag={drag}
      />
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
      <LessonChart
        title="Impulse response"
        symbols={['impulse']}
        xLabel={ct ? 'Time (s)' : 'Sample n'}
        series={[
          { label: ct ? 'h(t)' : 'h[n]', points: responses.impulse, color: '#bba6ff', stems: !ct },
        ]}
      />
      {roc.stable ? (
        <>
          <div className="lesson-controls">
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
          </div>
          <CursorLink>
            <div className="rational-responses">
              <LessonChart
                title="Magnitude response"
                symbols={['gain']}
                xLabel={wAxis}
                yLabel="|H|"
                series={[{ label: '|H|', points: responses.magnitude, color: '#bba6ff' }]}
                selection={selection}
                link="omega"
              />
              <LessonChart
                title="Phase response"
                xLabel={wAxis}
                yLabel="∠H (rad)"
                series={[{ label: '∠H', points: responses.phase, color: '#68dccb' }]}
                selection={selection}
                link="omega"
              />
              <LessonChart
                title="Group delay"
                xLabel={wAxis}
                yLabel={ct ? 'τ (s)' : 'τ (samples)'}
                series={[{ label: 'τ = −dφ/dω', points: responses.delay, color: '#ffbd80' }]}
                selection={selection}
                link="omega"
              />
            </div>
          </CursorLink>
          {measurement.value && measurement.magnitude !== null && (
            <p className="lesson-readout">
              At ω = {fmt(measurement.omega)}: H = {complexText(measurement.value)}, |H| ={' '}
              {fmt(measurement.magnitude)}
              {measurement.phase !== null && <>, ∠H = {fmt(measurement.phase)} rad</>}
              {measurement.delay !== null && (
                <>
                  , group delay {fmt(measurement.delay)} {ct ? 's' : 'samples'}
                </>
              )}
              .
            </p>
          )}
          <p className="lesson-note">
            The orange vectors on the plane run from each pole and zero to the probe point. |H| is the
            product of the zero lengths over the product of the pole lengths. A pole close to the
            boundary makes its vector short, so |H| peaks and the phase turns quickly there, which is
            exactly where the group delay is large.
          </p>
        </>
      ) : (
        <p className="lesson-note">
          The Fourier integral or sum fails to converge absolutely for this ROC. Change the pole
          positions or ROC to inspect a stable frequency response.
        </p>
      )}
    </>
  );
}

export default function RationalLab({ lesson, experiment }: { lesson: string; experiment: Experiment }) {
  const [chosen, setChosen] = useLabSetting<Domain>('domain', experiment.domain);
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
