'use client';
import { type ReactNode, useMemo, useState } from 'react';
import CodeMath from '../export/CodeMath';
import {
  equationPrograms,
  studioPrograms,
  systemPrograms,
  type Programs,
} from '../../lib/export/index.ts';
import type { Domain, Experiment, Point } from '../../lib/signal-engine/types.ts';
import type {
  Block,
  EquationModel,
  ConvolutionLaw,
  FiniteSequence,
  Property,
  System,
  Topology,
} from '../../lib/systems/lti.ts';
import {
  blockNetwork,
  checkConvolutionLaw,
  equationProbe,
  lessonRecord,
  observeEquation,
  presetLabels,
  signalInput,
  systemNames,
  testProperty,
} from '../../lib/systems/lti.ts';
import { useLabSetting } from './LabScope';
import { LessonChart } from './LessonChart';
import ConvolutionWorkbench from '../visualizations/ConvolutionWorkbench';
import {
  ctConvolutionLesson,
  dtConvolutionLesson,
  convolutionPresets,
  convolutionLessonPosition,
  convolutionHandoff,
  defaultConvolutionSequences,
  type ConvolutionMode,
  type ConvolutionOrientation,
} from '../../lib/curriculum/convolution-lab.ts';
import { readable } from '../visualizations/viewport.ts';
import ListenControls, { PlaybackChoice } from '../audio/ListenControls';
import {
  auditionLabels,
  buzzInput,
  equationPlayable,
  equationRecords,
  noiseInput,
  type AuditionInput,
} from '../../lib/audio/sources.ts';
import { DEFAULT_DT_RATE, DEFAULT_SPEED, evaluatorRecord } from '../../lib/audio/render.ts';
import PolePlane from '../visualizations/PolePlane';
import {
  dragEquationPole,
  equationRoots,
  equationTransfer,
  type EquationRootId,
} from '../../lib/systems/pole-map.ts';
import type { Complex } from '../../lib/transforms/rational.ts';

type Props = { lesson: string; experiment: Experiment; load?: (e: Experiment) => void };
const trace = (label: string, points: Point[], stems = false) => ({ label, points, stems });
const options = <K extends string>(map: Record<K, string>) =>
  Object.entries(map).map(([k, v]) => (
    <option key={k} value={k}>
      {String(v)}
    </option>
  ));
const properties: Record<Property, string> = {
  linearity: 'Linearity',
  invariance: 'Time invariance',
  causality: 'Causality',
  memory: 'Memory',
  stability: 'BIBO stability',
  inverse: 'Invertibility',
};
const laws: Record<ConvolutionLaw, string> = {
  commutative: 'Commutativity',
  associative: 'Associativity',
  distributive: 'Distributivity',
  identity: 'Impulse identity',
  shift: 'Time shifting',
};

function InputChoice({
  value,
  onChange,
  experiment,
  domain,
  label,
  presets = presetLabels,
}: {
  presets?: Record<string, string>;
  value: string;
  onChange: (v: string) => void;
  experiment: Experiment;
  domain: Domain;
  label: string;
}) {
  const graph = experiment.nodes.filter((n) => n.domain === domain);
  return (
    <label>
      {label}
      <select value={value} onChange={(e) => onChange(e.target.value)}>
        <optgroup label="Laboratory presets">{options(presets)}</optgroup>
        {!!graph.length && (
          <optgroup label="Studio signals">
            {graph.map((n) => (
              <option key={n.id} value={'signal:' + n.id}>
                {n.name} · {n.symbol}
              </option>
            ))}
          </optgroup>
        )}
      </select>
    </label>
  );
}
function useInput(experiment: Experiment, domain: Domain, key: string) {
  return useMemo(
    () =>
      signalInput(
        experiment.nodes,
        domain,
        key.startsWith('signal:') &&
          !experiment.nodes.some((n) => n.domain === domain && 'signal:' + n.id === key)
          ? 'step'
          : key,
      ),
    [experiment.nodes, domain, key],
  );
}
function Slider({
  label,
  min,
  max,
  step = 1,
  value,
  onChange,
}: {
  label: string;
  min: number;
  max: number;
  step?: number;
  value: number;
  onChange: (n: number) => void;
}) {
  return (
    <label>
      {label} · {readable(value)}
      <input
        aria-label={label}
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
      />
    </label>
  );
}
function Properties({ experiment }: { experiment: Experiment }) {
  const [model, setModel] = useLabSetting<System>('system', 'average'),
    [property, setProperty] = useLabSetting<Property>('property', 'linearity');
  const [first, setFirst] = useLabSetting('first', 'triangle'),
    [second, setSecond] = useLabSetting('second', 'sine');
  const [a, setA] = useLabSetting('a', 1),
    [b, setB] = useLabSetting('b', 0.5),
    [d, setD] = useLabSetting('d', 2);
  const x = useInput(experiment, 'dt', first),
    z = useInput(experiment, 'dt', second);
  const result = useMemo(
    () => testProperty(model, property, x, z, a, b, d),
    [model, property, x, z, a, b, d],
  );
  const inputUsed = property !== 'stability' && !(property === 'inverse' && model === 'square');
  return (
    <>
      <p>
        Pass a sequence through two test paths. Change the system or the input and inspect where the
        outputs coincide.
      </p>
      <div className="lesson-controls">
        <label>
          System
          <select value={model} onChange={(e) => setModel(e.target.value as System)}>
            {options(systemNames)}
          </select>
        </label>
        <label>
          Property
          <select value={property} onChange={(e) => setProperty(e.target.value as Property)}>
            {options(properties)}
          </select>
        </label>
        {inputUsed && (
          <InputChoice
            label="Input x[n]"
            value={first}
            onChange={setFirst}
            experiment={experiment}
            domain="dt"
          />
        )}
        {property === 'linearity' && (
          <>
            <InputChoice
              label="Input z[n]"
              value={second}
              onChange={setSecond}
              experiment={experiment}
              domain="dt"
            />
            <Slider label="Coefficient a" min={-3} max={3} step={0.25} value={a} onChange={setA} />
            <Slider label="Coefficient b" min={-3} max={3} step={0.25} value={b} onChange={setB} />
          </>
        )}
        {property === 'invariance' && (
          <Slider label="Delay d (samples)" min={-6} max={6} value={d} onChange={setD} />
        )}
      </div>
      {property === 'causality' && (
        <p className="lesson-note">
          Inputs A and B agree through n = 0. B increases by one for every future sample. Compare the two
          outputs at n = 0.
        </p>
      )}
      {property === 'memory' && (
        <p className="lesson-note">
          Inputs A and B agree at n = 0. B increases by one everywhere else. Compare the two outputs at n
          = 0.
        </p>
      )}
      <LessonChart
        title={properties[property] + ' test'}
        xLabel="Sample index n"
        series={[
          trace(result.labels[0], result.first, true),
          trace(result.labels[1], result.second, true),
        ]}
      />
      <p className="lesson-readout">
        {result.measure} = {readable(result.difference)}
      </p>
      <p>{result.summary}</p>
      <p className="lesson-note">
        The plotted comparison covers −12 ≤ n ≤ 12. A mismatch is a counterexample. The classification
        follows from the system equation for all inputs. Every system in this selector is deterministic.
      </p>
      <LabCode title={'system ' + model} build={() => systemPrograms(experiment.nodes, first, model)} />
    </>
  );
}

/** The lab's current computation as code. Built only while the panel is open. */
function LabCode({ title, build }: { title: string; build: () => Programs }) {
  const [open, setOpen] = useState(false);
  return (
    <details className="lab-code" onToggle={(e) => setOpen(e.currentTarget.open)}>
      <summary>Code &amp; Math</summary>
      {open && <CodeMath title={title} build={build} />}
    </details>
  );
}

type ConvolutionProps = { experiment: Experiment; load?: (exp: Experiment) => void };
function tryGraph(
  build: () => Experiment,
): { exp: Experiment; error?: undefined } | { exp?: undefined; error: string } {
  try {
    return { exp: build() };
  } catch (error) {
    return {
      error: error instanceof Error ? error.message : 'Unable to prepare these convolution operands.',
    };
  }
}
function LessonWorkbench({
  graph,
  initialPosition,
  load,
  exploreContent,
}: {
  exploreContent?: ReactNode;
  graph: ReturnType<typeof tryGraph>;
  initialPosition: number;
  load?: (exp: Experiment) => void;
}) {
  const [cursor, setCursor] = useLabSetting('position', initialPosition),
    [mode, setMode] = useLabSetting<ConvolutionMode>('mode', 'predict'),
    [orientation, setOrientation] = useLabSetting<ConvolutionOrientation>('orientation', 'slide');
  if (!graph.exp)
    return (
      <p className="lesson-note" role="alert">
        {graph.error}
      </p>
    );
  const exp = graph.exp,
    targetId = exp.selected!,
    position = convolutionLessonPosition(exp, cursor);
  return (
    <>
      <ConvolutionWorkbench
        exp={exp}
        targetId={targetId}
        position={position}
        onPositionChange={setCursor}
        mode={mode}
        onModeChange={setMode}
        orientation={orientation}
        onOrientationChange={setOrientation}
      />
      {load && (
        <button
          type="button"
          className="button"
          onClick={() => load(convolutionHandoff(exp, position, mode, orientation))}
        >
          Open this convolution in Studio
        </button>
      )}
      {mode === 'explore'
        ? exploreContent
        : exploreContent && (
            <p className="lesson-note">Switch to Explore to compare the convolution identities.</p>
          )}
      <LabCode title={exp.title} build={() => studioPrograms(exp, targetId)} />
    </>
  );
}
function ContinuousConvolution({ experiment, load }: ConvolutionProps) {
  const [xKey, setX] = useLabSetting('x', 'rectangle'),
    [hKey, setH] = useLabSetting('h', 'bipolar'),
    [bounds, setBounds] = useLabSetting('bounds', '2'),
    [cells, setCells] = useLabSetting('cells', 120);
  const graph = useMemo(
    () =>
      tryGraph(() => {
        const [min, max] = bounds.includes(',')
          ? bounds.split(',').map(Number)
          : [-Number(bounds), Number(bounds)];
        return ctConvolutionLesson(experiment.nodes, xKey, hKey, { min, max, cells });
      }),
    [experiment.nodes, xKey, hKey, bounds, cells],
  );
  return (
    <>
      <p>
        The starting input is a positive pulse and the kernel changes sign at zero. Before revealing an
        output value, estimate the positive and negative areas where the reversed kernel overlaps the
        input.
      </p>
      <div className="lesson-controls">
        <InputChoice
          label="Input x(τ)"
          value={xKey}
          onChange={setX}
          experiment={experiment}
          domain="ct"
          presets={convolutionPresets}
        />
        <InputChoice
          label="Impulse response h(τ)"
          value={hKey}
          onChange={setH}
          experiment={experiment}
          domain="ct"
          presets={convolutionPresets}
        />
        <label>
          Integration interval
          <select value={bounds} onChange={(e) => setBounds(e.target.value)}>
            {['2', '3', '4', '5', '8', '-1,2', '0,3'].map((v) => (
              <option key={v} value={v}>
                [{v.includes(',') ? v.split(',').join(', ') : '−' + v + ', ' + v}] s
              </option>
            ))}
          </select>
        </label>
        <label>
          Midpoint cells
          <select value={cells} onChange={(e) => setCells(+e.target.value)}>
            {[60, 120, 240, 480].map((n) => (
              <option key={n}>{n}</option>
            ))}
          </select>
        </label>
      </div>
      <p className="lesson-note">
        Both records hold each midpoint value across its cell and extend with zero outside the chosen
        interval. The workbench integrates the overlap of these held records. Increase the interval for
        long tails or the cell count for narrow features. The CT impulse preset is a finite-width
        unit-area pulse.
      </p>
      <LessonWorkbench graph={graph} load={load} initialPosition={0.5} />
    </>
  );
}

function SequenceEditor({
  label,
  seq,
  onChange,
  experiment,
}: {
  label: string;
  seq: FiniteSequence;
  onChange: (seq: FiniteSequence) => void;
  experiment: Experiment;
}) {
  const [draft, setDraft] = useState(seq.values.join(', ')),
    [error, setError] = useState('');
  function load(key: string) {
    if (!key) return;
    try {
      const next = lessonRecord(experiment.nodes, key);
      setDraft(next.values.join(', '));
      setError('');
      onChange(next);
    } catch (error) {
      setError(error instanceof Error ? error.message : 'The record could not be loaded.');
    }
  }
  function edit(value: string) {
    setDraft(value);
    const fields = value.split(',').map((s) => s.trim());
    const numbers = fields.map(Number);
    if (fields.some((s) => !s) || numbers.length > 64 || !numbers.every(Number.isFinite)) {
      setError('Enter 1–64 finite values separated by commas.');
      return;
    }
    setError('');
    onChange({ ...seq, values: numbers });
  }
  return (
    <>
      <div className="lesson-controls">
        <label>
          {label} preset
          <select value="" onChange={(e) => load(e.target.value)}>
            <option value="">Choose a record…</option>
            {options({
              impulse: 'Unit impulse',
              box: 'Three-sample pulse',
              average: 'Moving average',
              vary: 'Finite input',
            })}
            {experiment.nodes
              .filter((n) => n.domain === 'dt')
              .map((n) => (
                <option key={n.id} value={'signal:' + n.id}>
                  {n.name} · window [−6, 6]
                </option>
              ))}
          </select>
        </label>
        <label>
          {label} samples
          <input value={draft} onChange={(e) => edit(e.target.value)} />
        </label>
        <label>
          {label} first index
          <input
            type="number"
            step={1}
            min={-32}
            max={32}
            value={seq.start}
            onChange={(e) => {
              const n = e.target.valueAsNumber;
              if (Number.isInteger(n) && Math.abs(n) <= 32) onChange({ ...seq, start: n });
            }}
          />
        </label>
      </div>
      {error && (
        <p role="alert" className="lesson-note">
          {error} The plot retains the last valid record.
        </p>
      )}
    </>
  );
}
function DiscreteConvolution({ experiment, load }: ConvolutionProps) {
  const [x, setX] = useLabSetting<FiniteSequence>('x', defaultConvolutionSequences.x),
    [h, setH] = useLabSetting<FiniteSequence>('h', defaultConvolutionSequences.h);
  const graph = useMemo(() => tryGraph(() => dtConvolutionLesson(x, h)), [x, h]);
  return (
    <>
      <p>
        Slide the reversed kernel across the two-sided input. At each output index, predict which signed
        sample products survive and add them.
      </p>
      <SequenceEditor label="Input x" seq={x} onChange={setX} experiment={experiment} />
      <SequenceEditor label="Kernel h" seq={h} onChange={setH} experiment={experiment} />
      <p className="lesson-note">
        The calculation window contains both finite records and includes every integer between their
        endpoints. Loading a Studio input samples indices −6 through 6 into an editable, zero-extended
        sequence.
      </p>
      <LessonWorkbench
        graph={graph}
        load={load}
        initialPosition={0}
        exploreContent={<ConvolutionIdentities x={x} h={h} />}
      />
    </>
  );
}
function ConvolutionIdentities({ x, h }: { x: FiniteSequence; h: FiniteSequence }) {
  const [law, setLaw] = useState<ConvolutionLaw>('commutative');
  const lawResult = useMemo(() => checkConvolutionLaw(x, h, law), [x, h, law]);
  return (
    <>
      <h3>Compare convolution identities</h3>
      <div className="lesson-controls">
        <label>
          Identity
          <select value={law} onChange={(e) => setLaw(e.target.value as ConvolutionLaw)}>
            {options(laws)}
          </select>
        </label>
      </div>
      {(law === 'distributive' || law === 'associative') && (
        <p>Use g[−1] = 1 and g[0] = 0.5 for the third sequence.</p>
      )}
      <LessonChart
        title="Two computational paths"
        xLabel="Sample index n"
        series={[
          trace(lawResult.labels[0], lawResult.first, true),
          trace(lawResult.labels[1], lawResult.second, true),
        ]}
      />
      <p className="lesson-readout">
        {Number.isFinite(lawResult.error)
          ? 'Largest sample difference = ' + readable(lawResult.error)
          : 'Numerical overflow in the identity comparison. Reduce the record amplitudes.'}
      </p>
    </>
  );
}

const blocks: Record<Block, string> = {
  gain: 'Gain',
  delay: 'Unit delay',
  difference: 'Backward difference',
  accumulate: 'Accumulator',
  integrate: 'Integrator',
  differentiate: 'Differentiator',
};
const topologies: Record<Topology, string> = {
  cascade: 'Cascade · B(A(x))',
  parallel: 'Parallel · A(x) + B(x)',
  feedback: 'Feedback · one-step return delay',
};
function Network({ input, discrete, dt }: { input: Point[]; discrete: boolean; dt: number }) {
  const [one, setOne] = useState<Block>('gain'),
    [two, setTwo] = useState<Block>(discrete ? 'delay' : 'integrate');
  const [topology, setTopology] = useState<Topology>('cascade'),
    [gain, setGain] = useState(0.5);
  const out = useMemo(
    () => blockNetwork(input, one, two, topology, gain, dt),
    [input, one, two, topology, gain, dt],
  );
  const available = Object.fromEntries(
    Object.entries(blocks).filter(([k]) =>
      discrete
        ? ['gain', 'delay', 'difference', 'accumulate'].includes(k)
        : ['gain', 'integrate', 'differentiate'].includes(k),
    ),
  );
  return (
    <details>
      <summary>Build a two-block system</summary>
      <p>Choose a connection and two operations. Each stateful block starts with zero history.</p>
      <div className="lesson-controls">
        <label>
          Connection
          <select value={topology} onChange={(e) => setTopology(e.target.value as Topology)}>
            {options(topologies)}
          </select>
        </label>
        <label>
          Block A
          <select value={one} onChange={(e) => setOne(e.target.value as Block)}>
            {options(available)}
          </select>
        </label>
        <label>
          Block B
          <select value={two} onChange={(e) => setTwo(e.target.value as Block)}>
            {options(available)}
          </select>
        </label>
        {(one === 'gain' || two === 'gain') && (
          <Slider
            label="Gain per gain block"
            value={gain}
            onChange={setGain}
            min={-1}
            max={1}
            step={0.1}
          />
        )}
      </div>
      <p className="lesson-readout">
        {topology === 'cascade'
          ? 'x → [' + blocks[one] + '] → [' + blocks[two] + '] → y'
          : topology === 'parallel'
            ? 'x → ([' + blocks[one] + '] + [' + blocks[two] + ']) → y'
            : 'x → Σ → [' + blocks[one] + '] → y · subtract [' + blocks[two] + '](y) delayed one step'}
      </p>
      <LessonChart
        title="Block network response"
        xLabel={discrete ? 'Sample index n' : 'Time (s)'}
        series={[trace('Input', input, discrete), trace('Network output', out, discrete)]}
      />
      {!discrete && (
        <p className="lesson-note">
          Sampled block simulation uses trapezoidal integration and backward differences at Δt ={' '}
          {readable(dt)} s. The derivative starts at zero. Feedback includes one explicit grid-step
          delay.
        </p>
      )}
    </details>
  );
}

function EquationListen({ model, drive }: { model: EquationModel; drive: (x: number) => number }) {
  const [source, setSource] = useState<AuditionInput>('buzz'),
    [speed, setSpeed] = useState<number>(DEFAULT_SPEED),
    [rate, setRate] = useState<number>(DEFAULT_DT_RATE);
  const ct = model.domain === 'ct';
  const playable = equationPlayable(model);
  const mapping = ct
    ? ({ domain: 'ct', speed, start: 0 } as const)
    : ({ domain: 'dt', rate, start: 0 } as const);
  const pitch = ct
    ? speed + '× faster, so 1 Hz sounds at ' + speed + ' Hz'
    : 'at ' +
      rate.toLocaleString('en-US') +
      ' samples/s, so 0.25 cycles/sample sounds at ' +
      readable(0.25 * rate) +
      ' Hz';
  return (
    <ListenControls
      title="Listen to the filter"
      tracks={[
        { key: 'input', label: 'input' },
        {
          key: 'output',
          label: 'output',
          disabled: playable
            ? undefined
            : 'The output is silent here: this system is not BIBO stable, so its response can grow without bound.',
        },
      ]}
      resetKey={JSON.stringify([model, source, speed, rate])}
      render={(keys) => {
        const x =
          source === 'buzz' ? buzzInput(mapping) : source === 'noise' ? noiseInput(mapping) : drive;
        if (!keys.includes('output')) return [evaluatorRecord('Input', x, mapping)];
        const { input, output } = equationRecords(model, x, { speed, rate });
        return [input, output];
      }}
      note={
        <>
          The input and the zero-state output play from rest for 1.5 s, {pitch}. Both clips share one
          gain, so frequencies the system attenuates sound quieter. Try white noise through a low-pass,
          or a pole near −1 in discrete time.
        </>
      }
    >
      <label>
        Listening input
        <select
          aria-label="Listening input"
          value={source}
          onChange={(e) => setSource(e.target.value as AuditionInput)}
        >
          {options(auditionLabels)}
        </select>
      </label>
      <PlaybackChoice
        domain={model.domain}
        speed={speed}
        rate={rate}
        onSpeed={setSpeed}
        onRate={setRate}
      />
    </ListenControls>
  );
}

function Equations({ experiment }: { experiment: Experiment }) {
  const [domain, setDomain] = useLabSetting<Domain>('domain', 'ct'),
    [order, setOrder] = useLabSetting<1 | 2>('order', 1),
    [inputKey, setInput] = useLabSetting('input', 'step');
  const [tau, setTau] = useLabSetting('tau', 1),
    [omega, setOmega] = useLabSetting('omega', 3),
    [zeta, setZeta] = useLabSetting('zeta', 0.5);
  const [a, setA] = useLabSetting('a', 0.7),
    [b, setB] = useLabSetting('b', 0.3),
    [y0, setY] = useLabSetting('y0', 0),
    [v0, setV] = useLabSetting('v0', 0),
    [fc, setFrequency] = useLabSetting('probe', 0.25);
  const isDT = domain === 'dt',
    x = useInput(experiment, domain, inputKey);
  const model = useMemo<EquationModel>(
    () =>
      domain === 'dt'
        ? { domain, order, a, b }
        : { domain, model: order === 1 ? { order, tau } : { order, omega, zeta } },
    [domain, order, a, b, tau, omega, zeta],
  );
  const {
    response,
    input,
    impulse: h,
    spacing,
    formula: eq,
  } = useMemo(() => observeEquation(x, model, y0, v0), [x, model, y0, v0]);
  const magnitude = equationProbe(model, fc);
  const axis = isDT ? 'Sample index n' : 'Time (s)';
  const transfer = useMemo(() => equationTransfer(model), [model]);
  const roots = equationRoots(model);
  function dragPole(id: string, point: Complex) {
    const next = dragEquationPole(model, id as EquationRootId, point);
    if (next.domain === 'dt') {
      setA(next.a);
      if (next.order === 2) setB(next.b);
    } else if (next.model.order === 1) setTau(next.model.tau);
    else {
      setOmega(next.model.omega);
      setZeta(next.model.zeta);
    }
  }
  return (
    <>
      <p>
        Drive an equation with a signal and change the initial state. The driven response includes the
        initial state. The impulse response starts from rest.
      </p>
      <div className="lesson-controls">
        <label>
          Time domain
          <select
            value={domain}
            onChange={(e) => {
              setDomain(e.target.value as Domain);
              setInput('step');
            }}
          >
            <option value="ct">Continuous time</option>
            <option value="dt">Discrete time</option>
          </select>
        </label>
        <label>
          Order
          <select value={order} onChange={(e) => setOrder(Number(e.target.value) as 1 | 2)}>
            <option value={1}>First order</option>
            <option value={2}>Second order</option>
          </select>
        </label>
        <InputChoice
          label="Driving input"
          value={inputKey}
          onChange={setInput}
          experiment={experiment}
          domain={domain}
        />
        {isDT ? (
          <>
            <Slider label="Pole a" min={-1.2} max={1.2} step={0.05} value={a} onChange={setA} />
            {order === 2 && (
              <Slider label="Pole b" min={-1.2} max={1.2} step={0.05} value={b} onChange={setB} />
            )}
          </>
        ) : order === 1 ? (
          <Slider
            label="Time constant τ (s)"
            min={0.1}
            max={3}
            step={0.05}
            value={tau}
            onChange={setTau}
          />
        ) : (
          <>
            <Slider
              label="Natural frequency ω₀ (rad/s)"
              min={0.5}
              max={8}
              step={0.25}
              value={omega}
              onChange={setOmega}
            />
            <Slider label="Damping ζ" min={0} max={2} step={0.05} value={zeta} onChange={setZeta} />
          </>
        )}
        <Slider
          label={isDT ? 'Initial y[−1]' : 'Initial y(0)'}
          min={-2}
          max={2}
          step={0.1}
          value={y0}
          onChange={setY}
        />
        {order === 2 && (
          <Slider
            label={isDT ? 'Initial y[−2]' : 'Initial y′(0)'}
            min={-2}
            max={2}
            step={0.1}
            value={v0}
            onChange={setV}
          />
        )}
      </div>
      <p className="lesson-readout">{eq}</p>
      <div className="equation-plane">
        <PolePlane
          domain={domain}
          extent={isDT ? 1.6 : 8}
          roots={roots.map((r) => ({ ...r, kind: 'pole' as const, draggable: true }))}
          region={transfer.region}
          originZeros={isDT ? order : 0}
          pairs={roots.length === 2 && roots[0].root.im !== 0 ? [['upper', 'lower']] : []}
          probe={2 * Math.PI * fc}
          onDrag={dragPole}
          step={isDT ? 0.05 : 0.25}
        />
        <p className="lesson-note">
          Drag a pole to change the equation.{' '}
          {isDT
            ? 'Inside the unit circle the impulse response decays; a negative pole makes it alternate.'
            : order === 1
              ? 'The pole sits at s = −1/τ, so moving it left shortens the time constant.'
              : 'The pair sits at −ζω₀ ± jω₀√(1 − ζ²). Its distance from the origin is ω₀ and its angle sets the damping. Drag it onto the real axis for critical damping.'}
        </p>
      </div>
      <LessonChart
        title="Driven response"
        xLabel={axis}
        series={[trace('Input x', input, isDT), trace('Output y', response, isDT)]}
      />
      <EquationListen model={model} drive={x} />
      <LessonChart
        title="Zero-state impulse response"
        symbols={['impulse']}
        xLabel={axis}
        series={[trace('Impulse response h', h, isDT)]}
      />
      <div className="lesson-controls">
        <Slider
          label={isDT ? 'Test frequency (cycles/sample)' : 'Test frequency (Hz)'}
          min={0}
          max={0.5}
          step={0.01}
          value={fc}
          onChange={setFrequency}
        />
      </div>
      <p className="lesson-readout">
        {magnitude !== null
          ? 'Steady-state sinusoidal gain = ' + readable(magnitude)
          : 'No BIBO-stable steady-state frequency response'}
      </p>
      <p className="lesson-note">
        {isDT
          ? 'The recurrence uses both stored initial values for second order. A causal response has finite absolute impulse sum when all poles satisfy |p| < 1.'
          : 'The driven response starts at t = 0 and uses fourth-order Runge–Kutta with Δt = ' +
            readable(spacing) +
            ' s. The impulse response follows from the continuous transfer function. Positive damping puts both second-order poles in the open left half-plane.'}
      </p>
      {!isDT && inputKey === 'impulse' && (
        <p className="lesson-note">
          The driving impulse preset is a finite pulse centered at zero. The solver sees the portion at t
          ≥ 0, while the impulse-response chart uses the ideal unit impulse.
        </p>
      )}
      <LabCode
        title={isDT ? 'difference equation' : 'differential equation'}
        build={() => equationPrograms(experiment.nodes, inputKey, model, y0, v0, fc)}
      />
      <Network key={domain} input={input} dt={spacing} discrete={isDT} />
    </>
  );
}
export default function SystemsLab({ lesson, experiment, load }: Props) {
  switch (lesson) {
    case 'systems':
      return <Properties experiment={experiment} />;
    case 'convolution-ct':
      return <ContinuousConvolution experiment={experiment} load={load} />;
    case 'convolution-dt':
      return <DiscreteConvolution experiment={experiment} load={load} />;
    case 'equations':
      return <Equations experiment={experiment} />;
    default:
      return null;
  }
}
