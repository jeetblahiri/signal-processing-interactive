import { useState } from 'react';
import {
  Waves,
  ChartNoAxesColumn,
  Ruler,
  ListTree,
  BookOpen,
  Workflow,
  Combine,
  ScanLine,
  GraduationCap,
  Headphones,
} from 'lucide-react';
import { lessons } from '../../lib/curriculum/lessons';
import { monitorTheory } from '../../lib/curriculum/theory-links';
import { lessonTask } from '../../lib/workspace/lesson-workspaces';
import './instruments.css';
import Waveform from '../visualizations/Waveform';
import StudioFrequency from './StudioFrequency';
import StudioConvolution from './StudioConvolution';
import SamplingWorkbench from '../visualizations/SamplingWorkbench';
import { openSamplingInStudio, studioSamplingSettings } from '../../lib/workspace/sampling';
import type { SamplingSettings } from '../../lib/transforms/sampling-lab';
import RecordWindow from './RecordWindow';
import TransformationChain from '../visualizations/TransformationChain';
import StudioTrace from './StudioTrace';
import StudioListen from './StudioListen';
import Measurements, { cursorColors } from './Measurements';
import type { Experiment, SignalNode, Viewport } from '../../lib/signal-engine/types';
import {
  currentCursors,
  validCoordinate,
  type StudioInstruments,
} from '../../lib/workspace/instruments';
import { examples } from '../../lib/curriculum/studio-examples';
import { defaultFrequencySettings } from '../../lib/transforms/studio-frequency';
type Props = {
  exp: Experiment;
  node?: SignalNode;
  onView: (view: Viewport) => void;
  onSettings: (s: StudioInstruments) => void;
  onCommit: (e: Experiment) => void;
  inspect: (id: string, x: number) => void;
  selectTarget: (id: string) => void;
  openWorkedChain: () => void;
  openFourierPractice: () => void;
  openSamplingLesson: () => void;
  openTheory?: (lesson: string, section: 'lesson-theory', concept: string) => void;
  openWorkspaceLesson?: (lesson: string) => void;
  /** An open challenge: views that would print the hidden values are unavailable. */
  locked?: boolean;
  suspended: boolean;
};
export default function Instruments({
  exp,
  node,
  onView,
  onSettings,
  onCommit,
  inspect,
  selectTarget,
  openWorkedChain,
  openFourierPractice,
  openSamplingLesson,
  openTheory,
  openWorkspaceLesson,
  locked = false,
  suspended,
}: Props) {
  const config = exp.instruments ?? {},
    domain = exp.domain,
    pair = currentCursors(exp);
  const monitor = config.monitor ?? 'time',
    tool = config.tool ?? 'none';
  const [target, setTarget] = useState<'a' | 'b'>('a'),
    [revision, setRevision] = useState(0),
    [listening, setListening] = useState(false);
  const example = examples.find((item) => item.id === config.example);
  const probe =
    config.probe?.[domain] ??
    (exp.view.xMin <= 0 && exp.view.xMax >= 0
      ? 0
      : domain === 'dt'
        ? Math.ceil(exp.view.xMin)
        : exp.view.xMin);
  const measure = monitor === 'time' && tool === 'measure' && Boolean(node);
  const theoryTool =
    monitor === 'time'
      ? tool
      : monitor === 'frequency'
        ? (config.frequency?.mode ?? 'spectrum')
        : 'none';
  const math = monitorTheory(monitor, theoryTool, domain),
    mathLabel =
      'Learn the math: ' + math.concept + ', in ' + lessons.find((l) => l.id === math.lesson)?.title;
  const task = lessonTask(config.lesson),
    lockedTitle = 'Available after you submit your prediction';
  function setCursor(which: 'a' | 'b', x: number) {
    if (!validCoordinate(x, domain)) return;
    onSettings({ ...config, cursors: { ...config.cursors, [domain]: { ...pair, [which]: x } } });
  }
  function updateProbe(x: number) {
    if (validCoordinate(x, domain)) onSettings({ ...config, probe: { ...config.probe, [domain]: x } });
  }
  function pin(x: number) {
    if (!validCoordinate(x, domain)) return;
    setRevision((i) => i + 1);
    if (measure) {
      setCursor(target, x);
      setTarget(target === 'a' ? 'b' : 'a');
    } else updateProbe(x);
  }
  function activate(next: 'measure' | 'trace') {
    onSettings({
      ...config,
      monitor: 'time',
      tool: monitor === 'time' && tool === next ? 'none' : next,
      ...(next === 'measure' ? { cursors: { ...config.cursors, [domain]: pair } } : {}),
    });
  }
  function configureSampler(settings: SamplingSettings) {
    if (
      exp.domain !== 'ct' ||
      (settings.source.startsWith('signal:') && settings.source.slice(7) !== exp.selected)
    )
      onCommit(openSamplingInStudio(exp, settings));
    else onSettings({ ...config, monitor: 'sampling', sampling: settings });
  }
  return (
    <div className="studio-instrument">
      <div className="instrument-bar">
        <div className="monitor-switch" role="group" aria-label="Monitor view">
          <button
            aria-pressed={monitor === 'time'}
            onClick={() => onSettings({ ...config, monitor: 'time' })}
          >
            <Waves size={15} />
            Waveform
          </button>
          <button
            aria-pressed={monitor === 'frequency'}
            onClick={() => onSettings({ ...config, monitor: 'frequency' })}
          >
            <ChartNoAxesColumn size={15} />
            Frequency
          </button>
          <button
            aria-pressed={monitor === 'chain'}
            disabled={locked}
            title={locked ? lockedTitle : 'Step through a transformation chain'}
            onClick={() => onSettings({ ...config, monitor: 'chain' })}
          >
            <Workflow size={15} />
            Chain
          </button>
          <button
            aria-pressed={monitor === 'convolution'}
            disabled={locked}
            title={locked ? lockedTitle : undefined}
            onClick={() => onSettings({ ...config, monitor: 'convolution' })}
          >
            <Combine size={15} />
            Convolution
          </button>
          <button
            aria-pressed={monitor === 'sampling'}
            disabled={locked}
            title={locked ? lockedTitle : 'Sample a continuous-time input and reconstruct it'}
            onClick={() => configureSampler(studioSamplingSettings(exp))}
          >
            <ScanLine size={15} />
            Sampling
          </button>
        </div>
        <div className="instrument-tools" role="group" aria-label="Inspection tools">
          <button disabled={!node} aria-pressed={measure} onClick={() => activate('measure')}>
            <Ruler size={15} />
            Measure
          </button>
          <button
            disabled={!node || locked}
            title={locked ? lockedTitle : undefined}
            aria-pressed={monitor === 'time' && tool === 'trace'}
            onClick={() => activate('trace')}
          >
            <ListTree size={15} />
            Trace
          </button>
          <button
            disabled={!node}
            aria-pressed={listening && Boolean(node)}
            title="Hear the selected signal"
            onClick={() => setListening(!listening)}
          >
            <Headphones size={15} />
            Listen
          </button>
          {openTheory && (
            <button
              className="theory-link"
              title={mathLabel}
              aria-label={mathLabel}
              onClick={() => openTheory(math.lesson, 'lesson-theory', math.concept)}
            >
              <GraduationCap size={15} />
              Learn the math
            </button>
          )}
        </div>
      </div>
      {listening && node && (
        <StudioListen key={domain + ':' + node.id} exp={exp} node={node} speed={example?.listenSpeed} />
      )}
      {task && !locked && (
        <details key={config.lesson} className="example-guide" open>
          <summary>
            <GraduationCap size={14} />
            <span>From the lesson: {lessons.find((l) => l.id === config.lesson)?.title}</span>
          </summary>
          <p>{task}</p>
          {openWorkspaceLesson && (
            <button className="text-btn" onClick={() => openWorkspaceLesson(config.lesson!)}>
              <BookOpen size={14} />
              Back to the lesson
            </button>
          )}
        </details>
      )}
      {(monitor === 'time' || monitor === 'frequency') && example && (
        <details key={example.id} className="example-guide">
          <summary>
            <BookOpen size={14} />
            <span>{example.question}</span>
          </summary>
          <p>{example.action}</p>
          {example.model && (
            <p className="example-model">
              <strong>How this model is built.</strong> {example.model}
            </p>
          )}
        </details>
      )}
      {monitor === 'time' ? (
        <Waveform
          experiment={exp}
          onView={onView}
          onInspectPoint={pin}
          markers={
            measure
              ? [
                  { label: 'A', x: pair.a, color: cursorColors.a },
                  { label: 'B', x: pair.b, color: cursorColors.b },
                ]
              : tool === 'trace'
                ? [{ label: 'Trace', x: probe, color: '#a7d3cb' }]
                : undefined
          }
        />
      ) : monitor === 'sampling' ? (
        <section className="studio-sampler" aria-label="Studio sampler">
          {domain === 'ct' ? (
            <>
              <SamplingWorkbench
                exp={exp}
                settings={studioSamplingSettings(exp)}
                onChange={configureSampler}
                suspended={suspended}
              />
              <button
                className="button mini sampler-lesson-link"
                type="button"
                onClick={openSamplingLesson}
              >
                <BookOpen size={14} />
                Open sampling lesson
              </button>
            </>
          ) : (
            <>
              <p>Choose a continuous-time input to take samples at a rate in samples per second.</p>
              <button
                className="button mini"
                onClick={() => configureSampler(studioSamplingSettings(exp))}
              >
                Open continuous-time sampler
              </button>
            </>
          )}
        </section>
      ) : monitor === 'convolution' ? (
        <StudioConvolution key={domain} exp={exp} onSettings={onSettings} onCommit={onCommit} />
      ) : monitor === 'chain' ? (
        <div className="studio-chain">
          <div className="chain-target">
            <label>
              Chain output
              <select
                aria-label="Chain output"
                disabled={!exp.nodes.some((n) => n.domain === domain)}
                value={node?.id ?? ''}
                onChange={(e) => selectTarget(e.target.value)}
              >
                {!node && <option value="">Choose a signal</option>}
                {exp.nodes
                  .filter((n) => n.domain === domain)
                  .map((n) => (
                    <option key={n.id} value={n.id}>
                      {n.symbol} · {n.name}
                    </option>
                  ))}
              </select>
            </label>
            {(!node || node.expression.kind === 'source') && (
              <button
                className="button mini"
                title="Open a worked graph. Undo returns to this experiment."
                onClick={openWorkedChain}
              >
                <BookOpen size={14} />
                Open worked chain
              </button>
            )}
          </div>
          <TransformationChain
            exp={exp}
            targetId={node?.id ?? ''}
            stageId={config.chainStage}
            mode={config.chainMode ?? 'explore'}
            onModeChange={(chainMode) => onSettings({ ...config, chainMode })}
            onStageChange={(chainStage) => onSettings({ ...config, chainStage })}
            onView={onView}
          />
        </div>
      ) : node ? (
        <StudioFrequency
          onPractice={openFourierPractice}
          exp={exp}
          node={node}
          windowEditor={
            <RecordWindow
              key={domain + ':' + exp.view.xMin + ':' + exp.view.xMax}
              exp={exp}
              onView={onView}
            />
          }
          settings={config.frequency ?? defaultFrequencySettings}
          onSettingsChange={(frequency) => onSettings({ ...config, frequency })}
        />
      ) : (
        <div className="panel empty-note">
          Add a signal in this domain to inspect its frequency content.
        </div>
      )}
      {measure && node && (
        <Measurements
          exp={exp}
          node={node}
          target={target}
          setTarget={setTarget}
          setCoordinate={setCursor}
        />
      )}
      {monitor === 'time' && tool === 'trace' && node && (
        <StudioTrace
          exp={exp}
          node={node}
          coordinate={probe}
          coordinateRevision={revision}
          onCoordinateChange={updateProbe}
          onInspect={inspect}
        />
      )}
    </div>
  );
}
