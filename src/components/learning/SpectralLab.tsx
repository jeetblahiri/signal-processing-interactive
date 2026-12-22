'use client';
import { Activity, useEffect, useMemo, useState } from 'react';
import type { Domain, Experiment } from '../../lib/signal-engine/types';
import { seriesPresets, spectralView } from '../../lib/transforms/spectral';
import {
  butterflyExperiment,
  continuousSpectrumExperiment,
  discreteSpectrumExperiment,
  dftExperiment,
  modulationExperiment,
  responseExperiment,
  seriesExperiment,
} from '../../lib/transforms/spectral-experiments';
import type { Complex, Component, FilterType, WindowType } from '../../lib/transforms/spectral';
import { useLabSetting } from './LabScope';
import { LessonChart } from './LessonChart';
import { FourierProperties } from './FourierProperties';
import SamplingWorkbench from '../visualizations/SamplingWorkbench';
import { lessonSamplingSettings, openSamplingInStudio } from '../../lib/workspace/sampling';
import { FourierComparison, useFrequencyComparison } from './FourierComparison';
import HarmonicMixer from './HarmonicMixer';
import FourierPractice from './FourierPractice';
import FourierBinInspector from '../visualizations/FourierBinInspector';
import TimeFrequencyLab from './TimeFrequencyLab';

type LabProps = { experiment: Experiment };
type Choice = { value: string; label: string };
const fmt = (x: number) =>
  Number.isFinite(x) ? Number(x.toPrecision(5)).toString() : 'outside numerical range';
const choices = (names: readonly string[]): Choice[] => names.map((value) => ({ value, label: value }));
function studioOptions(exp: Experiment, domain: Domain): Choice[] {
  return exp.nodes
    .filter((n) => n.domain === domain)
    .map((n) => ({ value: 'studio/' + n.id, label: 'Studio · ' + n.symbol + ' ' + n.name }));
}
function Select({
  label,
  value,
  options,
  change,
}: {
  label: string;
  value: string;
  options: Choice[];
  change: (v: string) => void;
}) {
  return (
    <label>
      {label}
      <select value={value} onChange={(e) => change(e.target.value)}>
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
    </label>
  );
}
function Slider({
  label,
  value,
  min,
  max,
  step = 1,
  unit = '',
  change,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  unit?: string;
  change: (v: number) => void;
}) {
  return (
    <label>
      {label}{' '}
      <strong>
        {fmt(value)} {unit}
      </strong>
      <input
        aria-label={label}
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => change(Number(e.target.value))}
      />
    </label>
  );
}
function SpectrumSelect({ value, change }: { value: Component; change: (v: Component) => void }) {
  return (
    <Select
      label="Spectrum component"
      value={value}
      change={(v) => change(v as Component)}
      options={choices(['Magnitude', 'Phase', 'Real', 'Imaginary'])}
    />
  );
}
function Manual({ values, change }: { values: number[]; change: (values: number[]) => void }) {
  const [raw, setRaw] = useState(values.join(', ')),
    [error, setError] = useState(false);
  return (
    <label>
      Sequence values
      <input
        aria-label="Sequence values"
        value={raw}
        onChange={(e) => {
          const s = e.target.value;
          setRaw(s);
          const parts = s.trim().split(/[ ,]+/),
            v = parts.map(Number);
          const valid = s.trim() !== '' && v.length <= 128 && v.every(Number.isFinite);
          setError(!valid);
          if (valid) change(v);
        }}
      />
      {error && (
        <small role="status">
          Enter 1–128 finite values separated by commas or spaces. The chart retains the last valid
          record.
        </small>
      )}
    </label>
  );
}
const ylabel = (component: Component) => (component === 'Phase' ? 'Phase (rad)' : component);
function Series({ experiment }: LabProps) {
  const [domain, setDomain] = useLabSetting<Domain>('domain', 'ct'),
    [source, setSource] = useLabSetting('source', 'Square'),
    [order, setOrder] = useLabSetting('order', 5),
    [size, setSize] = useLabSetting('size', 16),
    [period, setPeriod] = useLabSetting('period', 2),
    [selected, setSelected] = useLabSetting('selected', 1),
    [auto, setAuto] = useState(false),
    [component, setComponent] = useLabSetting<Component>('component', 'Magnitude');
  const ct = domain === 'ct';
  const { span, limit, k, selectedK, bins, ck, spacing, original, sum, harmonic } = useMemo(
    () => seriesExperiment(experiment.nodes, { domain, source, order, size, period, selected }),
    [experiment.nodes, domain, source, order, size, period, selected],
  );
  useEffect(() => {
    if (!auto) return;
    const timer = window.setInterval(() => setOrder((v) => (v >= limit ? 0 : v + 1)), 600);
    return () => window.clearInterval(timer);
  }, [auto, limit]);
  return (
    <>
      <p>
        Choose one period of a waveform and repeat it. Each coefficient cₖ measures a rotating
        exponential at k times the fundamental frequency. The reconstruction adds the terms from −K to K.
      </p>
      <div className="lesson-controls">
        <Select
          label="Series domain"
          value={domain}
          options={[
            { value: 'ct', label: 'Continuous time' },
            { value: 'dt', label: 'Discrete time' },
          ]}
          change={(v) => {
            setDomain(v as Domain);
            setSource('Square');
          }}
        />
        <Select
          label="One-period input"
          value={source}
          options={[...choices(seriesPresets), ...studioOptions(experiment, domain)]}
          change={setSource}
        />
        {ct ? (
          <Slider
            label="Period"
            value={period}
            min={0.5}
            max={4}
            step={0.25}
            unit="s"
            change={setPeriod}
          />
        ) : (
          <Slider
            label="Period length"
            value={size}
            min={4}
            max={32}
            step={2}
            unit="samples"
            change={setSize}
          />
        )}
        <Slider label="Harmonic order" value={k} min={0} max={limit} change={setOrder} />
        <Slider label="Inspect harmonic" value={selectedK} min={0} max={k || 1} change={setSelected} />
        <SpectrumSelect value={component} change={setComponent} />
        <button type="button" onClick={() => setAuto(!auto)}>
          {auto ? 'Pause harmonic sweep' : 'Animate harmonics'}
        </button>
      </div>
      <LessonChart
        title="Partial sum and one harmonic"
        xLabel={ct ? 'Time t (s)' : 'Index n'}
        series={[
          { label: 'Periodic input', points: original, stems: !ct },
          { label: 'Partial sum', points: sum, stems: !ct },
          { label: 'Harmonic ' + selectedK, points: harmonic, stems: !ct },
        ]}
      />
      <LessonChart
        title="Fourier coefficients"
        xLabel="Harmonic index k"
        yLabel={ylabel(component)}
        series={[{ label: component, points: spectralView(bins, component), stems: true }]}
      />
      <p className="lesson-readout">
        c<sub>{selectedK}</sub> = {fmt(ck.re)} {ck.im < 0 ? '−' : '+'} j{fmt(Math.abs(ck.im))} · Series
        spacing {fmt(spacing) + (ct ? ' Hz' : ' rad/sample')}
      </p>
      <p className="lesson-note">
        {ct
          ? 'The coefficients use midpoint quadrature over one period. At a jump, the limiting series reaches the midpoint of the one-sided limits. As K grows, Gibbs oscillations narrow while their relative overshoot persists.'
          : 'The DT series has N distinct coefficients. For even N the Nyquist coefficient appears once. Including every distinct coefficient reconstructs the full period at its integer indices.'}{' '}
        A selected Studio signal is periodically extended from [0, {span}).
      </p>
    </>
  );
}

function ContinuousSpectrum({ experiment }: LabProps) {
  const [source, setSource] = useLabSetting('source', 'Gaussian'),
    [width, setWidth] = useLabSetting('width', 0.4),
    [shift, setShift] = useLabSetting('shift', 0),
    [half, setHalf] = useLabSetting('half', 3),
    [band, setBand] = useLabSetting('band', 25),
    [component, setComponent] = useLabSetting<Component>('component', 'Magnitude');
  const rect = source === 'Rectangular pulse';
  const model = useMemo(
    () => continuousSpectrumExperiment(experiment.nodes, { source, width, shift, half, band }),
    [experiment.nodes, source, width, shift, half, band],
  );
  const { inverse, dc, timeStep, omegaStep } = model;
  const lens = useFrequencyComparison(0);
  const inputName = studioOptions(experiment, 'ct').find((o) => o.value === source)?.label ?? source;
  const label =
    inputName +
    (source.startsWith('studio/') ? '' : ' · ' + (rect ? 'width ' : 'σ ') + fmt(width) + ' s') +
    ' · delay ' +
    fmt(shift) +
    ' s · record ±' +
    fmt(half) +
    ' s';
  function compare(kind: 'width' | 'delay') {
    const initialWidth = kind === 'width' ? 0.5 : 1;
    const baseline = continuousSpectrumExperiment([], {
      source: 'Rectangular pulse',
      width: initialWidth,
      shift: 0,
      half: 3,
      band: 25,
    });
    lens.pin({
      model: baseline,
      label: 'Rectangular pulse · width ' + initialWidth + ' s · delay 0 s · record ±3 s',
    });
    setSource('Rectangular pulse');
    setWidth(1);
    setShift(kind === 'delay' ? 0.5 : 0);
    setHalf(3);
    setBand(25);
    setComponent(kind === 'delay' ? 'Phase' : 'Magnitude');
    lens.setOmega(kind === 'delay' ? Math.PI : 0);
  }
  return (
    <>
      <p>
        Widen a pulse and watch its spectrum narrow. Then compare the same pulse before and after a
        delay. At a fixed frequency, the length of the complex vector gives the magnitude and its angle
        gives the phase.
      </p>
      <div className="fourier-starters">
        <button onClick={() => compare('width')} className="button mini">
          Compare pulse widths
        </button>
        <button onClick={() => compare('delay')} className="button mini">
          Compare pulse delays
        </button>
      </div>
      <div className="lesson-controls">
        <Select
          label="CT input"
          value={source}
          options={[...choices(['Gaussian', 'Rectangular pulse']), ...studioOptions(experiment, 'ct')]}
          change={setSource}
        />
        {!source.startsWith('studio/') && (
          <Slider
            label={rect ? 'Pulse width' : 'Gaussian σ'}
            value={width}
            min={0.1}
            max={1.5}
            step={0.05}
            unit="s"
            change={setWidth}
          />
        )}
        <Slider
          label="Input delay"
          value={shift}
          min={-1.5}
          max={1.5}
          step={0.05}
          unit="s"
          change={setShift}
        />
        <Slider
          label="Observation half-width"
          value={half}
          min={1}
          max={6}
          step={0.25}
          unit="s"
          change={setHalf}
        />
        <Slider
          label="Inverse bandwidth ±Ω"
          value={band}
          min={5}
          max={60}
          unit="rad/s"
          change={setBand}
        />
        <SpectrumSelect value={component} change={setComponent} />
      </div>
      <FourierComparison
        domain="ct"
        component={component}
        model={model}
        label={label}
        lens={lens}
        inverse={inverse}
      />
      <p className="lesson-readout">
        X(0) ≈ {fmt(dc)} · Δt = {fmt(timeStep)} s · Δω = {fmt(omegaStep)} rad/s
      </p>
      <p className="lesson-note">
        The forward integral uses a finite record and trapezoidal weights. The inverse integrates X(jω)e
        <sup>jωt</sup>/(2π) from −Ω to Ω. Time truncation and bandwidth limits both affect the
        reconstruction. Phase is omitted where magnitude is numerically negligible.
      </p>
      <FourierProperties domain="ct" />
    </>
  );
}

function DiscreteSpectrum({ experiment }: LabProps) {
  const [source, setSource] = useLabSetting('source', 'Manual sequence'),
    [values, setValues] = useLabSetting('values', [0.25, 0.5, 1, 0.5, 0.25]),
    [start, setStart] = useLabSetting('start', -2),
    [length, setLength] = useLabSetting('length', 16),
    [component, setComponent] = useLabSetting<Component>('component', 'Magnitude');
  const manual = source === 'Manual sequence';
  const model = useMemo(
    () => discreteSpectrumExperiment(experiment.nodes, { source, values, start, length }),
    [experiment.nodes, source, values, start, length],
  );
  const { dc, error } = model;
  const lens = useFrequencyComparison(0);
  const [edition, setEdition] = useState(0);
  const label =
    (manual
      ? 'Manual sequence (' + values.length + ' samples)'
      : (studioOptions(experiment, 'dt').find((o) => o.value === source)?.label ?? source)) +
    ' · first index ' +
    start;
  function compare(delay: boolean) {
    const base = discreteSpectrumExperiment([], {
      source: 'Manual sequence',
      values: [1, 1],
      start: 0,
      length: 2,
    });
    lens.pin({ model: base, label: '[1, 1] · first index 0' });
    setSource('Manual sequence');
    setValues(delay ? [1, 1] : [1, -1]);
    setStart(delay ? 1 : 0);
    setEdition((n) => n + 1);
    setComponent(delay ? 'Phase' : 'Magnitude');
    lens.setOmega(delay ? Math.PI / 2 : Math.PI);
  }
  return (
    <>
      <p>
        At DC each sample contributes its signed value. At π rad/sample, consecutive samples point in
        opposite directions. Compare the two-tap sequences to see when the contributions reinforce or
        cancel.
      </p>
      <div className="fourier-starters">
        <button onClick={() => compare(false)} className="button mini">
          Compare two-tap sequences
        </button>
        <button onClick={() => compare(true)} className="button mini">
          Compare a sample delay
        </button>
      </div>
      <div className="lesson-controls">
        <Select
          label="DT input"
          value={source}
          options={[...choices(['Manual sequence']), ...studioOptions(experiment, 'dt')]}
          change={setSource}
        />
        {manual ? (
          <Manual key={edition} values={values} change={setValues} />
        ) : (
          <Slider label="Record length" value={length} min={4} max={64} change={setLength} />
        )}
        <Slider label="First index" value={start} min={-16} max={16} change={setStart} />
        <SpectrumSelect value={component} change={setComponent} />
      </div>
      <FourierComparison domain="dt" component={component} model={model} label={label} lens={lens} />
      <p className="lesson-readout">
        X(0) = {fmt(dc)} · Max inverse error {fmt(error)}
      </p>
      <p className="lesson-note">
        The inverse averages X(e<sup>jω</sup>)e<sup>jωn</sup> over one full period. The chart evaluates
        exact finite sums at a dense frequency grid. Studio inputs use the displayed index interval and
        zero extension.
      </p>
      <FourierProperties domain="dt" />
    </>
  );
}

function Butterfly({ record }: { record: number[] }) {
  const [stage, setStage] = useState(1),
    [pair, setPair] = useState(0);
  const row = useMemo(() => butterflyExperiment(record, stage, pair), [record, stage, pair]);
  const display = (z: Complex) => fmt(z.re) + (z.im < 0 ? ' − j' : ' + j') + fmt(Math.abs(z.im));
  return (
    <>
      <p>
        Each stage combines pairs from smaller transforms. After bit reversal, this butterfly reads a and
        b, multiplies b by a unit-magnitude twiddle W, and writes a + Wb and a − Wb.
      </p>
      <div className="lesson-controls">
        <Slider label="FFT stage" value={row.stage} min={1} max={row.stages} change={setStage} />
        <Slider label="Butterfly pair" value={row.pair} min={0} max={row.pairs - 1} change={setPair} />
      </div>
      <figure className="lesson-chart">
        <figcaption>
          Stage {row.stage} · channels {row.first} and {row.second}
        </figcaption>
        <svg
          role="img"
          aria-label={'FFT butterfly, stage ' + row.stage}
          viewBox="0 0 650 94"
          style={{ width: '100%', height: 'auto' }}
        >
          <g stroke="#ac94ff" fill="none" strokeWidth="1.5">
            <path d="M156 22H450 M156 70L450 22" />
          </g>
          <g stroke="#69d8c7" fill="none" strokeWidth="1.5">
            <path d="M156 70H450 M156 22L450 70" />
          </g>
          <g fill="#edeaf5" fontSize="14">
            <text x="18" y="27">
              a[{row.first}]
            </text>
            <text x="18" y="75">
              b[{row.second}]
            </text>
            <text x="467" y="27">
              a + Wb
            </text>
            <text x="467" y="75">
              a − Wb
            </text>
          </g>
        </svg>
      </figure>
      <p className="lesson-readout">
        a = {display(row.inputA)} · b = {display(row.inputB)} · W = {display(row.twiddle)}
      </p>
      <p className="lesson-readout">
        Output [{row.first}] = {display(row.outputA)} · Output [{row.second}] = {display(row.outputB)}
      </p>
    </>
  );
}

function DftLab({ experiment }: LabProps) {
  const [source, setSource] = useLabSetting('source', 'Test tone'),
    [cycles, setCycles] = useLabSetting('cycles', 3.5),
    [length, setLength] = useLabSetting('length', 32),
    [padding, setPadding] = useLabSetting('padding', 1),
    [win, setWin] = useLabSetting<WindowType>('window', 'rectangular'),
    [method, setMethod] = useLabSetting('method', 'FFT'),
    [component, setComponent] = useLabSetting<Component>('component', 'Magnitude'),
    [values, setValues] = useLabSetting('values', [1, 2, 1, 0, -1]);
  const [inspect, setInspect] = useState(false);
  const { original, windowed, bins, dense, n, spacing, error, padded } = useMemo(
    () => dftExperiment(experiment.nodes, { source, values, cycles, length, padding, win, method }),
    [experiment.nodes, source, values, cycles, length, padding, win, method],
  );
  const [requestedBin, setBin] = useLabSetting('bin', 3);
  const probeBin = Math.min(n - 1, requestedBin);
  const windowedSamples = useMemo(() => windowed.map((p) => p.y), [windowed]);
  return (
    <>
      <p>
        A length-N DFT samples the DTFT at ωₖ = 2πk/N. Change a tone from an integer to a fractional
        number of cycles per record to expose leakage. Switch algorithms to compute the same coefficients
        with a direct sum or a radix-2 FFT.
      </p>
      <div className="lesson-controls">
        <Select
          label="Record source"
          value={source}
          options={[...choices(['Test tone', 'Manual sequence']), ...studioOptions(experiment, 'dt')]}
          change={setSource}
        />
        {source === 'Test tone' && (
          <Slider
            label="Cycles per record"
            value={cycles}
            min={1}
            max={7}
            step={0.1}
            change={setCycles}
          />
        )}
        {source === 'Manual sequence' && <Manual values={values} change={setValues} />}
        <Select
          label="Captured samples"
          value={String(length)}
          options={choices(['16', '32', '64', '128'])}
          change={(v) => setLength(+v)}
        />
        <Select
          label="Analysis window"
          value={win}
          options={[
            { value: 'rectangular', label: 'Rectangular' },
            { value: 'hann', label: 'Hann' },
            { value: 'hamming', label: 'Hamming' },
          ]}
          change={(v) => setWin(v as WindowType)}
        />
        <Select
          label="Zero-padding factor"
          value={String(padding)}
          options={[1, 2, 4].map((f) => ({ value: String(f), label: f + '×' }))}
          change={(v) => setPadding(+v)}
        />
        <Select
          label="Algorithm"
          value={method}
          options={choices(['FFT', 'Direct DFT'])}
          change={setMethod}
        />
        <SpectrumSelect value={component} change={setComponent} />
      </div>
      <LessonChart
        title="Captured and windowed samples"
        xLabel="Index n"
        series={[
          { label: 'Captured record', points: original, stems: true },
          { label: 'Windowed record', points: windowed, stems: true },
        ]}
      />
      <LessonChart
        title="DFT bins on the continuous DTFT"
        xLabel="Angular frequency ω (rad/sample)"
        yLabel={ylabel(component)}
        selection={{
          x: probeBin * spacing,
          step: spacing,
          label: 'Select a DFT bin on the spectrum',
          select: (omega) => setBin(Math.max(0, Math.min(n - 1, Math.round(omega / spacing)))),
        }}
        series={[
          { label: 'DTFT', points: spectralView(dense, component) },
          { label: 'DFT bins', stems: true, points: spectralView(bins, component) },
        ]}
      />
      <FourierBinInspector windowed={windowedSamples} fftSize={n} bin={probeBin} onBinChange={setBin} />
      <p className="lesson-readout">
        {length} acquired samples · {n} bins · Bin spacing {fmt(spacing)} rad/sample · Inverse max error{' '}
        {fmt(error)}
      </p>
      <p className="lesson-note">
        The forward transform is unnormalized. Its inverse divides by N. Zero padding puts more samples
        on the same windowed spectrum. The acquired record length and window shape determine the main
        lobe and the ability to distinguish nearby components.
      </p>
      <button type="button" aria-expanded={inspect} onClick={() => setInspect(!inspect)}>
        {inspect ? 'Close FFT butterfly' : 'Inspect FFT butterfly'}
      </button>
      {inspect && <Butterfly record={padded} />}
    </>
  );
}

function Response({ experiment }: LabProps) {
  const [source, setSource] = useLabSetting('source', 'Test tone'),
    [kind, setKind] = useLabSetting<FilterType>('kind', 'lowpass'),
    [cutoff, setCutoff] = useLabSetting('cutoff', 0.16),
    [length, setLength] = useLabSetting('length', 31),
    [freq, setFreq] = useLabSetting('probe', 0.1),
    [component, setComponent] = useLabSetting<Component>('component', 'Magnitude');
  const { bins, at, gain, phase, groupDelay, lower, upper, original, filtered } = useMemo(
    () => responseExperiment(experiment.nodes, { source, kind, length, cutoff, freq }),
    [experiment.nodes, source, kind, length, cutoff, freq],
  );
  return (
    <>
      <p>
        For an LTI system, each sinusoidal component is multiplied by H(e<sup>jω</sup>). Move the probe
        frequency across the transition band and inspect the output amplitude and phase of a test tone. A
        Studio sequence can also drive the same FIR filter.
      </p>
      <div className="lesson-controls">
        <Select
          label="Filter family"
          value={kind}
          options={[
            { value: 'lowpass', label: 'Low-pass' },
            { value: 'highpass', label: 'High-pass' },
            { value: 'bandpass', label: 'Band-pass' },
            { value: 'bandstop', label: 'Band-stop' },
          ]}
          change={(v) => setKind(v as FilterType)}
        />
        <Slider
          label={kind.startsWith('band') ? 'Band center' : 'Cutoff'}
          value={cutoff}
          min={0.05}
          max={0.35}
          step={0.01}
          unit="cycles/sample"
          change={setCutoff}
        />
        <Slider label="FIR taps" value={length} min={7} max={63} step={2} change={setLength} />
        <Select
          label="Input"
          value={source}
          options={[...choices(['Test tone']), ...studioOptions(experiment, 'dt')]}
          change={setSource}
        />
        <Slider
          label="Frequency probe"
          value={freq}
          min={0.01}
          max={0.49}
          step={0.005}
          unit="cycles/sample"
          change={setFreq}
        />
        <SpectrumSelect value={component} change={setComponent} />
      </div>
      <LessonChart
        title="One period of the frequency response"
        xLabel="Angular frequency ω (rad/sample)"
        yLabel={ylabel(component)}
        series={[
          { label: 'H(eʲω)', points: spectralView(bins, component) },
          { label: 'Probe', points: spectralView([at], component), stems: true },
        ]}
      />
      <LessonChart
        title="Input and filtered output"
        xLabel="Index n"
        series={[
          { label: 'Input', points: original, stems: true },
          { label: 'Output', points: filtered, stems: true },
        ]}
      />
      <p className="lesson-readout">
        Probe gain {fmt(gain)} · Principal phase{' '}
        {phase !== null ? fmt(phase) + ' rad' : 'undefined at a zero'} · Group delay {groupDelay} samples
        away from response zeros
      </p>
      <p className="lesson-note">
        The filter has a symmetric, Hamming-windowed impulse response with a causal delay.{' '}
        {kind.startsWith('band')
          ? 'Its nominal band runs from ' + fmt(lower) + ' to ' + fmt(upper) + ' cycles/sample. '
          : ''}
        The output uses the complete weighted sum of delayed input values, including input samples before
        the viewing window.
      </p>
    </>
  );
}

function SamplingLesson({ experiment, load, onPracticeAttempt }: SpectralProps) {
  const [settings, setSettings] = useLabSetting('settings', () => lessonSamplingSettings(experiment));
  return (
    <>
      <SamplingWorkbench
        exp={experiment}
        settings={settings}
        onChange={setSettings}
        onAttempt={onPracticeAttempt}
      />
      <button
        className="button"
        type="button"
        onClick={() => load(openSamplingInStudio(experiment, settings))}
      >
        Open this sampling experiment in Studio
      </button>
    </>
  );
}

function Modulation({ experiment }: LabProps) {
  const [source, setSource] = useLabSetting('source', 'Single tone'),
    [mode, setMode] = useLabSetting('mode', 'Suppressed carrier'),
    [freq, setFreq] = useLabSetting('frequency', 2),
    [carrier, setCarrier] = useLabSetting('carrier', 8),
    [amplitude, setAmplitude] = useLabSetting('amplitude', 1),
    [depth, setDepth] = useLabSetting('depth', 0.5);
  const { original, modulated, messageSpectrum, outputSpectrum, lower, upper } = useMemo(
    () => modulationExperiment(experiment.nodes, { source, mode, freq, carrier, amplitude, depth }),
    [experiment.nodes, source, mode, freq, carrier, amplitude, depth],
  );
  return (
    <>
      <p>
        Multiplication by a cosine translates a copy of the message spectrum to each side of the carrier.
        Vary the carrier frequency, then follow both sidebands. Conventional AM adds a carrier through a
        DC bias in the envelope.
      </p>
      <div className="lesson-controls">
        <Select
          label="Message"
          value={source}
          options={[...choices(['Single tone', 'Two tones']), ...studioOptions(experiment, 'ct')]}
          change={setSource}
        />
        <Select
          label="Modulation"
          value={mode}
          options={choices(['Suppressed carrier', 'Conventional AM'])}
          change={setMode}
        />
        {!source.startsWith('studio/') && (
          <Slider
            label="Message frequency"
            value={freq}
            min={0.5}
            max={4}
            step={0.25}
            unit="Hz"
            change={setFreq}
          />
        )}
        <Slider
          label="Carrier frequency"
          value={carrier}
          min={1}
          max={16}
          step={0.25}
          unit="Hz"
          change={setCarrier}
        />
        <Slider
          label="Carrier amplitude"
          value={amplitude}
          min={0.1}
          max={2}
          step={0.1}
          change={setAmplitude}
        />
        {mode === 'Conventional AM' && (
          <Slider
            label="Modulation depth"
            value={depth}
            min={0}
            max={1.5}
            step={0.05}
            change={setDepth}
          />
        )}
      </div>
      <LessonChart
        title="Message and modulated waveform"
        xLabel="Time t (s)"
        series={[
          { label: 'Message', points: original },
          { label: 'Modulated waveform', points: modulated },
        ]}
      />
      <LessonChart
        title="Frequency translation"
        xLabel="Frequency f (Hz)"
        yLabel="Magnitude"
        series={[
          { label: 'Message spectrum', points: messageSpectrum },
          { label: 'Modulated spectrum', points: outputSpectrum },
        ]}
      />
      <p className="lesson-readout">
        {mode === 'Suppressed carrier'
          ? 'y(t) = A꜀ x(t) cos(2πf꜀t)'
          : 'y(t) = A꜀ [1 + μx(t)] cos(2πf꜀t)'}
        {source === 'Single tone'
          ? ' · Sidebands at ±' + fmt(lower) + ' and ±' + fmt(upper) + ' Hz'
          : ''}
      </p>
      <p className="lesson-note">
        For a suppressed carrier, Y(f) = A꜀[X(f − f꜀) + X(f + f꜀)]/2. The spectrum uses a two-second
        rectangular observation window, which broadens ideal lines. In conventional AM, a sign change of
        1 + μx(t) reverses the carrier phase.
      </p>
    </>
  );
}

type SpectralProps = LabProps & {
  lesson: string;
  load: (experiment: Experiment) => void;
  startInPractice?: boolean;
  onPracticeAttempt?: (independentCorrect: boolean) => void;
};
type FourierMode = 'mixer' | 'explore' | 'practice';
const activities = {
  series: [
    ['mixer', 'Harmonic mixer'],
    ['explore', 'Analyze a waveform'],
    ['practice', 'Practice'],
  ],
  ctft: [
    ['explore', 'Explore spectrum'],
    ['practice', 'Practice'],
  ],
  dtft: [
    ['explore', 'Explore spectrum'],
    ['practice', 'Practice'],
  ],
  dft: [
    ['explore', 'Explore bins'],
    ['practice', 'Practice'],
  ],
} as const;
const spectralLabs: Record<string, React.ComponentType<LabProps>> = {
  series: Series,
  ctft: ContinuousSpectrum,
  dtft: DiscreteSpectrum,
  dft: DftLab,
  response: Response,
  modulation: Modulation,
};

function FourierActivities({
  lesson,
  experiment,
  load,
  startInPractice,
  onPracticeAttempt,
}: SpectralProps) {
  const choices = activities[lesson as keyof typeof activities];
  const first: FourierMode = startInPractice ? 'practice' : choices[0][0];
  const [mode, setMode] = useLabSetting<FourierMode>('activity', first);
  const [visited, setVisited] = useState<FourierMode[]>([mode]);
  const Lab = spectralLabs[lesson];
  return (
    <>
      <nav className="fourier-nav" aria-label="Fourier activities">
        {choices.map(([key, label]) => (
          <button
            type="button"
            key={key}
            aria-pressed={key === mode}
            onClick={() => {
              setMode(key);
              setVisited((v) => (v.includes(key) ? v : [...v, key]));
            }}
          >
            {label}
          </button>
        ))}
      </nav>
      {visited.map((key) => (
        <Activity key={key} mode={mode === key ? 'visible' : 'hidden'}>
          <div className="fourier-pane">
            {key === 'mixer' ? (
              <HarmonicMixer load={load} />
            ) : key === 'practice' ? (
              <FourierPractice lesson={lesson} onAttempt={onPracticeAttempt} />
            ) : (
              <Lab experiment={experiment} />
            )}
          </div>
        </Activity>
      ))}
    </>
  );
}
export default function SpectralLab(props: SpectralProps) {
  if (props.lesson === 'sampling') return <SamplingLesson {...props} />;
  if (props.lesson === 'stft') return <TimeFrequencyLab />;
  if (Object.hasOwn(activities, props.lesson))
    return <FourierActivities key={props.lesson} {...props} />;
  const Lab = spectralLabs[props.lesson];
  return Lab ? <Lab key={props.lesson} experiment={props.experiment} /> : null;
}
