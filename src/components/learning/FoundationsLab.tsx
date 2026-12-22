import { useState, useMemo } from 'react';
import { ExternalLink } from 'lucide-react';
import { useLabSetting } from './LabScope';
import FoundationChains from './FoundationChains';
import { equation, paramSpecs } from '../../lib/signal-engine/index';
import type { Experiment, Domain, ParamSpec } from '../../lib/signal-engine/types';
import { foundationDefaults, foundationExperiment, phasor } from '../../lib/curriculum/foundations';
import Waveform, { type WaveHighlight } from '../visualizations/Waveform';
import { lessonSymbols, sinusoidFeatures } from '../../lib/curriculum/symbols';
import { MathText } from './MathText';
import { useFocusedSymbol } from './SymbolFocus';
import Phasor from './Phasor';
import { fmt } from '../studio/Inspector';
const description: Record<string, string> = {
  fundamentals:
    'The frequency [[period:f]] counts cycles each second. Amplitude [[amplitude:A]] sets the peak height, and phase [[phase:φ]] determines where the cycle begins. In x(t) = A sin(2πft + φ), the angle is measured in radians. The controls accept phase in degrees.',
  representations:
    'A continuous-time signal assigns a value to each real time t. A discrete-time signal assigns a value to each integer index n. Switch domains and inspect how the horizontal axis and frequency units change.',
  complex:
    'A complex exponential has a real cosine component and an imaginary sine component. At each instant these give the coordinates of a point in the complex plane. Move the time cursor to rotate the radius.',
};
export default function FoundationsLab({
  lesson,
  load,
  current,
}: {
  lesson: string;
  load: (e: Experiment) => void;
  current?: Experiment;
}) {
  if (lesson === 'transformations' || lesson === 'classification')
    return <FoundationChains key={lesson} lesson={lesson} load={load} current={current} />;
  return <SignalFoundations key={lesson} lesson={lesson} load={load} />;
}

function SignalFoundations({ lesson, load }: { lesson: string; load: (exp: Experiment) => void }) {
  const [s, set] = useLabSetting('settings', () => foundationDefaults(lesson));
  const [customView, setView] = useState<Experiment['view'] | null>(null);
  const base = useMemo(() => foundationExperiment(lesson, s), [lesson, s]);
  const exp = customView ? { ...base, view: customView } : base;
  const phase = lesson === 'complex' ? phasor(exp, s.cursor) : null;
  const sig = exp.nodes.find((n) => n.id === exp.selected)!;
  const focused = useFocusedSymbol(lessonSymbols[lesson]);
  const highlight = focused ? sinusoidHighlight(focused, s.amplitude, s.frequency, s.phase) : null;
  const adjust = (
    key: 'delay' | 'scale' | 'center' | 'cursor' | 'amplitude' | 'frequency' | 'phase',
    value: number,
  ) => set((p) => ({ ...p, [key]: value }));
  const slider = (
    key: 'delay' | 'scale' | 'center' | 'cursor' | 'amplitude' | 'frequency' | 'phase',
    label: string,
    min: number,
    max: number,
    step: number,
    unit = '',
  ) => (
    <label key={key}>
      {label}
      <span className="lesson-value">
        {fmt(s[key])} {unit}
      </span>
      <input
        type="range"
        aria-label={label}
        value={s[key]}
        min={min}
        max={max}
        step={step}
        onChange={(e) => adjust(key, e.target.valueAsNumber)}
      />
    </label>
  );
  const specSlider = (p: ParamSpec) =>
    slider(
      p.key as 'amplitude' | 'frequency' | 'phase',
      p.label,
      p.key === 'amplitude' ? 0 : p.min,
      p.key === 'amplitude' ? 2 : p.max,
      p.step,
      p.unit,
    );
  const changeDomain = (domain: Domain) => {
    setView(null);
    set((prev) => ({ ...prev, domain, frequency: domain === 'dt' ? 0.125 : 1 }));
  };
  return (
    <>
      <p className="lesson-intro">
        <MathText text={description[lesson]} />
      </p>
      <div className="lesson-controls">
        {lesson === 'representations' && (
          <label>
            Time domain
            <select value={s.domain} onChange={(e) => changeDomain(e.target.value as Domain)}>
              <option value="ct">Continuous time</option>
              <option value="dt">Discrete time</option>
            </select>
          </label>
        )}
        {['fundamentals', 'representations'].includes(lesson) && (
          <label>
            Generator
            <select
              value={s.generator}
              onChange={(e) => set((p) => ({ ...p, generator: e.target.value as 'sine' | 'cosine' }))}
            >
              <option value="sine">Sine</option>
              <option value="cosine">Cosine</option>
            </select>
          </label>
        )}
        {['fundamentals', 'representations', 'complex'].includes(lesson) &&
          paramSpecs('sine', s.domain)
            .filter((p) => lesson !== 'complex' || p.key !== 'frequency')
            .map(specSlider)}
        {lesson === 'complex' && slider('cursor', 'Time cursor', 0, 1, 0.005, 's')}
      </div>
      <Waveform experiment={exp} onView={setView} highlight={highlight} />
      {phase && <Phasor {...phase} />}
      <div className="lesson-readout">{equation(exp.nodes, sig.id)}</div>
      <button className="button" onClick={() => load(exp)}>
        <ExternalLink size={15} />
        Open this experiment in Studio
      </button>
    </>
  );
}

const short = (v: number) => Number(v.toPrecision(3)).toString();

/** The plot overlay for the equation symbol a reader points at in this lesson. */
function sinusoidHighlight(
  tag: string,
  amplitude: number,
  frequency: number,
  phase: number,
): WaveHighlight | null {
  const f = sinusoidFeatures(amplitude, frequency, phase);
  if (!f) return null;
  if (tag === 'amplitude')
    return { label: 'A = ' + short(f.peak) + ': the crests reach ±A', levels: [f.peak, -f.peak] };
  if (tag === 'rms') return { label: 'x_rms = A/√2 = ' + short(f.rms), levels: [f.rms, -f.rms] };
  if (tag === 'period')
    return {
      label: 'One period T = 1/f = ' + short(1 / frequency) + ' s',
      bands: [{ from: f.period[0], to: f.period[1] }],
    };
  if (tag === 'phase')
    return {
      label:
        f.reference === 0
          ? 'φ = 0: the cycle starts at t = 0'
          : 'φ moves the cycle ' +
            short(Math.abs(f.reference)) +
            ' s ' +
            (f.reference < 0 ? 'earlier' : 'later') +
            ' (Δt = φ/(2πf))',
      bands: [{ from: f.shift[0], to: f.shift[1] }],
    };
  return null;
}
