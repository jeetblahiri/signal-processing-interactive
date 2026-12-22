import { useLabSetting } from './LabScope';
import { useMemo, useState } from 'react';
import { ExternalLink } from 'lucide-react';
import type { Domain, Experiment, Viewport } from '../../lib/signal-engine/types';
import { analyze, validateParams } from '../../lib/signal-engine/index';
import {
  chainLessonHandoff,
  defaultChainStage,
  foundationDefaults,
  foundationExperiment,
  transformationSettings,
  startStudioPractice,
  studioPracticeOutputs,
  type FoundationSettings,
  type TransformationPreset,
} from '../../lib/curriculum/foundations';
import TransformationChain from '../visualizations/TransformationChain';
import Waveform from '../visualizations/Waveform';
import { fmt } from '../studio/Inspector';

type Props = {
  lesson: 'transformations' | 'classification';
  load: (exp: Experiment) => void;
  current?: Experiment;
};
const presets: Record<TransformationPreset, string> = {
  order: 'Delay and reversal',
  scale: 'Signed time scaling',
  amplitude: 'Gain and offset',
  resampling: 'Decimation and zero insertion',
};

function Range({
  label,
  value,
  min,
  max,
  step,
  unit = '',
  change,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  unit?: string;
  change: (v: number) => void;
}) {
  return (
    <label>
      {label}
      <span className="lesson-value">
        {fmt(value)} {unit}
      </span>
      <input
        type="range"
        aria-label={label}
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => change(e.target.valueAsNumber)}
      />
    </label>
  );
}

function SequenceEditor({
  values,
  start,
  save,
}: {
  values: number[];
  start: number;
  save: (v: number[]) => void;
}) {
  const [raw, setRaw] = useState(() => values.join(', ')),
    [error, setError] = useState('');
  function apply() {
    try {
      const fields = raw.split(',').flatMap((part) => part.trim().split(/\s+/));
      const v = fields.map((field) => (field !== '' ? Number(field) : NaN));
      validateParams('sequence', 'dt', { start, values: v });
      if (v.some((n) => Math.abs(n) > 1e12))
        throw new Error('Use sample amplitudes within the Studio plot bounds of ±10¹².');
      save(v);
      setError('');
    } catch (e) {
      setError((e as Error).message);
    }
  }
  return (
    <div>
      <label>
        Sequence values
        <textarea
          rows={2}
          aria-label="Sequence values"
          value={raw}
          onChange={(e) => setRaw(e.target.value)}
        />
      </label>
      <button type="button" className="button mini" onClick={apply}>
        Apply samples
      </button>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}

function ClassificationMeasurements({
  exp,
  onView,
}: {
  exp: Experiment;
  onView: (view: Viewport) => void;
}) {
  const original = exp.nodes[0];
  const view = useMemo(
    () => ({
      ...exp,
      selected: original.id,
      nodes: exp.nodes.map((n) => (n.id === exp.selected ? { ...n, visible: false } : n)),
    }),
    [exp, original.id],
  );
  const a = useMemo(
    () => analyze(exp.nodes, original.id, exp.view.xMin, exp.view.xMax),
    [exp, original.id],
  );
  return (
    <>
      <Waveform experiment={view} onView={onView} />
      <p className="lesson-readout">
        Original pulse over [{fmt(exp.view.xMin)}, {fmt(exp.view.xMax)}]{' '}
        {exp.domain === 'ct' ? 's' : 'samples'} · Window energy {fmt(a.energy)} · Mean power{' '}
        {fmt(a.power)} · {a.causality}
      </p>
    </>
  );
}

function StudentChain({
  exp,
  change,
  load,
}: {
  exp: Experiment;
  change: (next: Experiment) => void;
  load: (next: Experiment) => void;
}) {
  const outputs = studioPracticeOutputs(exp),
    mode = exp.instruments?.chainMode ?? 'predict';
  return (
    <>
      {outputs.length > 1 ? (
        <div className="lesson-controls">
          <label>
            Practice output
            <select
              aria-label="Practice output"
              value={exp.selected!}
              onChange={(e) =>
                change(chainLessonHandoff({ ...exp, selected: e.target.value }, undefined, mode))
              }
            >
              {outputs.map((n) => (
                <option key={n.id} value={n.id}>
                  {n.symbol} · {n.name}
                </option>
              ))}
            </select>
          </label>
        </div>
      ) : null}
      <TransformationChain
        exp={exp}
        targetId={exp.selected!}
        mode={mode}
        initialMode="predict"
        stageId={exp.instruments?.chainStage}
        onModeChange={(next) => change({ ...exp, instruments: { ...exp.instruments, chainMode: next } })}
        onStageChange={(chainStage) =>
          change({ ...exp, instruments: { ...exp.instruments, chainStage } })
        }
        onView={(view) => change({ ...exp, view })}
      />
      <button type="button" className="button" onClick={() => load(exp)}>
        <ExternalLink size={15} />
        Open this experiment in Studio
      </button>
    </>
  );
}

export default function FoundationChains({ lesson, load, current }: Props) {
  const classify = lesson === 'classification';
  const [graph, setGraph] = useState<'lesson' | 'studio'>('lesson');
  const [practice, setPractice] = useState<Experiment | null>(null);
  const offersPractice = !classify && current && studioPracticeOutputs(current).length > 0;
  const usingPractice = offersPractice && graph === 'studio' && practice !== null;
  const graphSelector = offersPractice ? (
    <div className="lesson-controls">
      <label>
        Practice graph
        <select
          aria-label="Practice graph"
          value={usingPractice ? 'studio' : 'lesson'}
          onChange={(e) => {
            if (e.target.value === 'studio') {
              if (!practice) setPractice(startStudioPractice(current));
              setGraph('studio');
            } else setGraph('lesson');
          }}
        >
          <option value="lesson">Lesson experiment</option>
          <option value="studio">Current Studio chain</option>
        </select>
      </label>
    </div>
  ) : null;
  const [s, set] = useLabSetting('settings', () => foundationDefaults(lesson));
  const [customView, setView] = useState<Viewport | null>(null),
    [stage, setStage] = useState<string>(),
    [mode, setMode] = useState<'predict' | 'explore'>('predict');
  const [classificationView, setClassificationView] = useLabSetting<'chain' | 'measurements'>('view', 'chain');
  const base = useMemo(() => foundationExperiment(lesson, s), [lesson, s]);
  const exp = useMemo(() => (customView ? { ...base, view: customView } : base), [base, customView]);
  const stageId = stage && exp.nodes.some((n) => n.id === stage) ? stage : defaultChainStage(exp);
  const dt = s.domain === 'dt',
    unit = dt ? 'samples' : 's';
  const adjust = (patch: Partial<FoundationSettings>) => set((prev) => ({ ...prev, ...patch }));
  function reset(settings: FoundationSettings) {
    set(settings);
    setStage(undefined);
    setView(null);
  }
  function chooseDomain(domain: Domain) {
    if (classify) reset(foundationDefaults(lesson, domain));
    else
      reset(
        transformationSettings(
          s.preset === 'resampling' && domain === 'ct' ? 'order' : s.preset,
          domain,
        ),
      );
  }
  const range = (
    key: 'center' | 'amplitude' | 'width' | 'delay' | 'gain' | 'offset' | 'start',
    label: string,
    min: number,
    max: number,
    step: number,
    units = '',
  ) => (
    <Range
      label={label}
      value={s[key]}
      min={min}
      max={max}
      step={step}
      unit={units}
      change={(v) => adjust({ [key]: v })}
    />
  );
  function factor(key: 'scale' | 'decimation' | 'expansion', label: string, options: number[]) {
    return (
      <label>
        {label}
        <select
          aria-label={label}
          value={s[key]}
          onChange={(e) => adjust({ [key]: Number(e.target.value) })}
        >
          {options.map((v) => (
            <option key={v} value={v}>
              {v}
            </option>
          ))}
        </select>
      </label>
    );
  }
  if (usingPractice)
    return (
      <>
        {graphSelector}
        <StudentChain exp={practice} change={setPractice} load={load} />
      </>
    );
  return (
    <>
      {graphSelector}
      <p className="lesson-intro">
        {classify
          ? 'Follow the two branches from the original pulse to the reconstruction. Use Measurements to inspect the original and both components together.'
          : 'Choose an operation sequence and predict an intermediate result before revealing it. Each stage keeps its input, so you can compare the same signal before and after an operation.'}
      </p>
      <div className="lesson-controls">
        <label>
          Time domain
          <select
            aria-label="Time domain"
            value={s.domain}
            onChange={(e) => chooseDomain(e.target.value as Domain)}
          >
            <option value="ct">Continuous time</option>
            <option value="dt">Discrete time</option>
          </select>
        </label>
        {classify ? (
          <label>
            Classification view
            <select
              aria-label="Classification view"
              value={classificationView}
              onChange={(e) => setClassificationView(e.target.value as typeof classificationView)}
            >
              <option value="chain">Transformation chain</option>
              <option value="measurements">Measurements</option>
            </select>
          </label>
        ) : (
          <label>
            Transformation preset
            <select
              aria-label="Transformation preset"
              value={s.preset}
              onChange={(e) =>
                reset(transformationSettings(e.target.value as TransformationPreset, s.domain))
              }
            >
              {(Object.keys(presets) as TransformationPreset[])
                .filter((p) => p !== 'resampling' || dt)
                .map((p) => (
                  <option key={p} value={p}>
                    {presets[p]}
                  </option>
                ))}
            </select>
          </label>
        )}
        {classify ? (
          <>
            {range('center', 'Pulse center', dt ? -6 : -1.5, dt ? 6 : 1.5, dt ? 1 : 0.05, unit)}
            {range('amplitude', 'Pulse amplitude', -2, 2, 0.05)}
            {range('width', 'Pulse width', dt ? 1 : 0.15, dt ? 8 : 2, dt ? 1 : 0.05, unit)}
          </>
        ) : s.preset === 'order' ? (
          <>
            <label>
              Operation order
              <select
                aria-label="Operation order"
                value={s.reverseFirst ? 'reverse' : 'shift'}
                onChange={(e) => adjust({ reverseFirst: e.target.value === 'reverse' })}
              >
                <option value="shift">Delay, then reverse</option>
                <option value="reverse">Reverse, then delay</option>
              </select>
            </label>
            {range('delay', 'Delay', dt ? -6 : -1.5, dt ? 6 : 1.5, dt ? 1 : 0.05, unit)}
          </>
        ) : s.preset === 'scale' ? (
          factor(
            'scale',
            'Time scale factor',
            dt ? [-4, -3, -2, -1, 1, 2, 3, 4] : [-3, -2, -1.5, -1, -0.5, 0.5, 1, 1.5, 2, 3],
          )
        ) : s.preset === 'amplitude' ? (
          <>
            <label>
              Amplitude order
              <select
                aria-label="Amplitude order"
                value={s.gainFirst ? 'gain' : 'offset'}
                onChange={(e) => adjust({ gainFirst: e.target.value === 'gain' })}
              >
                <option value="gain">Gain, then offset</option>
                <option value="offset">Offset, then gain</option>
              </select>
            </label>
            {range('gain', 'Gain', -3, 3, 0.1)}
            {range('offset', 'Offset', -2, 2, 0.1)}
          </>
        ) : (
          <>
            <label>
              Resampling order
              <select
                aria-label="Resampling order"
                value={s.decimateFirst ? 'decimate' : 'expand'}
                onChange={(e) => adjust({ decimateFirst: e.target.value === 'decimate' })}
              >
                <option value="decimate">Decimate, then expand</option>
                <option value="expand">Expand, then decimate</option>
              </select>
            </label>
            {factor('decimation', 'Decimation factor', [1, 2, 3, 4])}
            {factor('expansion', 'Expansion factor', [1, 2, 3, 4])}
          </>
        )}
      </div>
      {!classify && (
        <details style={{ marginBottom: 14 }}>
          <summary>Edit input signal</summary>
          <div className="lesson-controls">
            {dt ? (
              <>
                {range('start', 'Start index', -8, 8, 1, 'samples')}
                <SequenceEditor
                  key={s.preset + '/' + s.domain}
                  values={s.values}
                  start={s.start}
                  save={(values) => adjust({ values })}
                />
              </>
            ) : (
              <>
                {range('center', 'Pulse center', -1.5, 1.5, 0.05, unit)}
                {range('width', 'Pulse width', 0.2, 2, 0.05, unit)}
                {range('amplitude', 'Pulse amplitude', -2, 2, 0.05)}
              </>
            )}
          </div>
        </details>
      )}
      {classify && classificationView === 'measurements' ? (
        <ClassificationMeasurements exp={exp} onView={setView} />
      ) : (
        <TransformationChain
          exp={exp}
          targetId={exp.selected!}
          initialMode="predict"
          mode={mode}
          onModeChange={setMode}
          stageId={stageId}
          onStageChange={setStage}
          onView={setView}
        />
      )}
      <button
        type="button"
        className="button"
        onClick={() => load(chainLessonHandoff(exp, stageId, mode))}
      >
        <ExternalLink size={15} />
        Open this experiment in Studio
      </button>
    </>
  );
}
