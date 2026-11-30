import { useState, useMemo } from 'react';
import { ExternalLink } from 'lucide-react';
import FoundationChains from './FoundationChains';
import { equation, paramSpecs } from '../../lib/signal-engine/index';
import type { Experiment, Domain, ParamSpec } from '../../lib/signal-engine/types';
import { foundationDefaults, foundationExperiment, phasor } from '../../lib/curriculum/foundations';
import Waveform from '../visualizations/Waveform';
import Phasor from './Phasor';
import { fmt } from '../studio/Inspector';
const description: Record<string, string> = {
  fundamentals:
    'The frequency f counts cycles each second. Amplitude A sets the peak height, and phase φ determines where the cycle begins. In x(t) = A sin(2πft + φ), the angle is measured in radians. The controls accept phase in degrees.',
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
  const [s, set] = useState(() => foundationDefaults(lesson));
  const [customView, setView] = useState<Experiment['view'] | null>(null);
  const base = useMemo(() => foundationExperiment(lesson, s), [lesson, s]);
  const exp = customView ? { ...base, view: customView } : base;
  const phase = lesson === 'complex' ? phasor(exp, s.cursor) : null;
  const sig = exp.nodes.find((n) => n.id === exp.selected)!;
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
      <p className="lesson-intro">{description[lesson]}</p>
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
      <Waveform experiment={exp} onView={setView} />
      {phase && <Phasor {...phase} />}
      <div className="lesson-readout">{equation(exp.nodes, sig.id)}</div>
      <button className="button" onClick={() => load(exp)}>
        <ExternalLink size={15} />
        Open this experiment in Studio
      </button>
    </>
  );
}
