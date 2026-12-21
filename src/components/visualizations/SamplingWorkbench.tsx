'use client';

import {
  useCallback,
  useEffect,
  useEffectEvent,
  useMemo,
  useRef,
  useState,
  type FormEvent,
} from 'react';
import { Pause, Play } from 'lucide-react';
import type { Experiment } from '../../lib/signal-engine/types';
import { predictionNumber } from '../../lib/signal-engine/prediction-number';
import {
  gradeSamplingPrediction,
  samplingLab,
  type SamplingSettings,
  type SamplingLabResult,
} from '../../lib/transforms/sampling-lab';
import { LessonChart } from '../learning/LessonChart';
import ListenControls, { PlaybackChoice } from '../audio/ListenControls';
import { samplingRecords } from '../../lib/audio/sources';
import { DEFAULT_SPEED } from '../../lib/audio/render';
import type { SignalNode } from '../../lib/signal-engine/types';
import { readable } from './viewport';
import './sampling-workbench.css';

type Props = {
  exp: Experiment;
  settings: SamplingSettings;
  onChange: (settings: SamplingSettings) => void;
  onAttempt?: (independentCorrect: boolean) => void;
  suspended?: boolean;
};

const examples = [
  { id: 'under', frequency: 7, rate: 8, phase: 0 },
  { id: 'above', frequency: 7, rate: 16, phase: 0 },
  { id: 'repeat', frequency: 17, rate: 8, phase: 0 },
  { id: 'edge', frequency: 4, rate: 8, phase: 0 },
  { id: 'dc', frequency: 8, rate: 8, phase: 0 },
  { id: 'quadrature', frequency: 4, rate: 8, phase: 90 },
] as const;
const colors = {
  analog: '#75ddca',
  reconstructed: '#b49bff',
  samples: '#ffc58b',
  error: '#ff9db2',
};
const show = (v: number) => (Number.isFinite(v) ? readable(v, 5) : 'Unavailable');
const modes = { sinc: 'Windowed sinc', linear: 'Linear interpolation', hold: 'Zero-order hold' };

function ExactNumber({
  label,
  unit,
  value,
  min,
  max,
  submit,
}: {
  label: string;
  unit: string;
  value: number;
  min: number;
  max: number;
  submit: (v: number) => void;
}) {
  const [draft, setDraft] = useState<{ base: number; text: string; invalid: boolean } | null>(null);
  const active = draft?.base === value ? draft : null;
  function apply() {
    if (!active) return;
    const next = active.text.trim() ? Number(active.text) : NaN;
    if (!Number.isFinite(next) || next < min || next > max) {
      setDraft({ ...active, invalid: true });
      return;
    }
    setDraft(null);
    submit(next);
  }
  return (
    <label className="sw-number">
      <span>{label}</span>
      <span className="sw-entry">
        <input
          aria-label={label}
          aria-invalid={active?.invalid ?? false}
          type="number"
          step="any"
          min={min}
          max={max}
          value={active?.text ?? String(Number(value.toPrecision(9)))}
          onChange={(e) => setDraft({ base: value, text: e.target.value, invalid: false })}
          onBlur={apply}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              apply();
            }
            if (e.key === 'Escape') setDraft(null);
          }}
        />
        <small>{unit}</small>
      </span>
      {active?.invalid && (
        <small className="sw-error" role="alert">
          Use {show(min)}–{show(max)} {unit}.
        </small>
      )}
    </label>
  );
}

function Slider({
  label,
  value,
  min,
  max,
  step,
  unit,
  change,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  unit: string;
  change: (v: number) => void;
}) {
  return (
    <label className="sw-slider">
      <span>
        {label}{' '}
        <b>
          {show(value)} {unit}
        </b>
      </span>
      <input
        aria-label={label}
        type="range"
        value={value}
        min={min}
        max={max}
        step={step}
        onChange={(event) => change(Number(event.target.value))}
      />
    </label>
  );
}

function Spectrum({ model, duration }: { model: SamplingLabResult; duration: number }) {
  const [requested, setRequested] = useState<number | null>(null);
  const points = model.spectrum;
  const index = Math.max(
    0,
    Math.min(points.length - 1, Math.round((requested ?? model.peakHz ?? 0) / model.binSpacing)),
  );
  const point = points[index];
  return (
    <section aria-label="Measured spectrum" className="sw-spectrum">
      <LessonChart
        title="Measured sample spectrum"
        xLabel="Frequency (Hz)"
        xDomain={[0, model.nyquist]}
        yLabel="One-sided amplitude"
        series={[{ label: 'Acquired samples · FFT', points, stems: true, color: colors.samples }]}
        selection={
          point && points.length > 1
            ? {
                x: point.x,
                step: model.binSpacing,
                label: 'Probe the measured spectrum',
                select: setRequested,
              }
            : undefined
        }
      />
      <div className="sw-spectrum-readout">
        <span>
          {model.sampleCount} {model.sampleCount === 1 ? 'sample' : 'samples'} · {model.fftSize}
          -point FFT · Δf = {show(model.binSpacing)} Hz
        </span>
        {point && (
          <strong>
            Bin {index} · {show(point.x)} Hz · amplitude {show(point.y)}
          </strong>
        )}
      </div>
      <p className="sw-note">
        The FFT uses the rectangular record from 0 up to {show(duration)} s, excluding the right
        endpoint.
        {model.fftSize > model.sampleCount ? ' Zero padding fills the FFT grid.' : ''} A tone
        between bins can spread across nearby frequencies. Amplitudes are normalized by the sample
        count, with paired positive and negative frequencies combined.
      </p>
    </section>
  );
}

function SincTerm({ model }: { model: SamplingLabResult }) {
  const [open, setOpen] = useState(false),
    [request, setRequest] = useState<number | null>(null);
  const index = Math.min(model.stems.length - 1, request ?? Math.floor(model.stems.length / 2));
  const term = useMemo(() => (open ? model.contribution(index) : []), [model, index, open]);
  const point = model.stems[index];
  return (
    <details className="sw-term" open={open} onToggle={(e) => setOpen(e.currentTarget.open)}>
      <summary>Inspect one sinc contribution</summary>
      {open && point && (
        <>
          <Slider
            label="Contribution sample index"
            min={0}
            max={model.stems.length - 1}
            step={1}
            unit=""
            value={index}
            change={setRequest}
          />
          <p>
            Sample {index} has value <b>{show(point.y)}</b> at {show(point.x)} s. Its weighted
            contribution inside the sinc radius is{' '}
            <code>
              x[{index}] sinc(fₛt − {index}) = {show(point.y)} sinc(fₛt − {index})
            </code>
            . Outside that radius its contribution is zero.
          </p>
          <LessonChart
            title="Selected sinc contribution"
            xLabel="Time (s)"
            series={[
              {
                label: 'Reconstructed sum',
                points: model.reconstructed,
                color: colors.reconstructed,
              },
              { label: 'Sample ' + index + ' contribution', points: term, color: colors.samples },
            ]}
          />
        </>
      )}
    </details>
  );
}

function SamplingListen({
  nodes,
  model,
  settings,
}: {
  nodes: SignalNode[];
  model: SamplingLabResult;
  settings: SamplingSettings;
}) {
  const [speed, setSpeed] = useState<number>(DEFAULT_SPEED);
  const method = modes[settings.method].toLowerCase();
  const pitch =
    model.analogHz !== null && model.foldedHz !== null
      ? ' The ' +
        show(model.analogHz) +
        ' Hz input sounds at ' +
        show(model.analogHz * speed) +
        ' Hz' +
        (Math.abs(model.foldedHz - model.analogHz) > 1e-9
          ? ', and its ' + show(model.foldedHz) + ' Hz alias at ' + show(model.foldedHz * speed) + ' Hz.'
          : '.')
      : ' 1 Hz sounds at ' + show(speed) + ' Hz.';
  return (
    <ListenControls
      className="sw-listen"
      title="Listen to the aliasing"
      tracks={[
        { key: 'input', label: 'input' },
        { key: 'reconstruction', label: 'reconstruction' },
      ]}
      resetKey={JSON.stringify([settings, speed])}
      render={() => {
        const { input, reconstruction } = samplingRecords(nodes, settings, speed);
        return [input, reconstruction];
      }}
      note={
        <>
          Both clips play {speed}× faster for 1.5 s from t = 0 and keep sampling past the plotted
          record. The sampling rate scales too: {show(settings.rate)} samples/s becomes{' '}
          {show(settings.rate * speed)} samples/s.{pitch} The reconstruction uses {method}
          {settings.method === 'hold' ? ', so you also hear the buzz of its staircase images.' : '.'}
        </>
      }
    >
      <PlaybackChoice domain="ct" speed={speed} onSpeed={setSpeed} />
    </ListenControls>
  );
}

function Results({
  model,
  settings,
  change,
  nodes,
}: {
  model: SamplingLabResult;
  settings: SamplingSettings;
  change: (partial: Partial<SamplingSettings>) => void;
  nodes: SignalNode[];
}) {
  const [error, setError] = useState(false);
  const silent = model.prediction.kind === 'silent';
  let explanation =
    'This input can contain several frequencies. The answer uses the largest one-sided amplitude in the finite sampled record, including DC. The lowest-frequency bin breaks a tie.';
  if (silent) {
    explanation =
      'Every recorded sample is zero to numerical precision. A nonzero constant record would produce a line at DC (0 Hz).';
    if (model.analogHz !== null && model.foldedHz === model.nyquist) {
      explanation +=
        ' At this phase, the samples land on the tone’s zero crossings at the Nyquist boundary.';
    }
  } else if (
    model.prediction.kind === 'tone' &&
    model.analogHz !== null &&
    model.foldedHz !== null
  ) {
    if (model.prediction.frequency === 0 && model.foldedHz !== 0) {
      explanation =
        'The nominal tone folds to ' +
        show(model.foldedHz) +
        ' Hz, but its oscillating component vanishes at the sample instants. The surviving constant offset gives a line at DC (0 Hz).';
    } else {
      const fold = model.foldMultiple;
      if (model.analogHz > model.nyquist && fold !== null && model.signedFoldedHz !== null) {
        const shifted = (fold === 1 ? '' : String(fold) + ' × ') + show(settings.rate);
        explanation =
          show(model.analogHz) +
          ' − ' +
          shifted +
          ' = ' +
          show(model.signedFoldedHz) +
          ' Hz. Subtracting whole cycles per sample leaves the sample values unchanged. The one-sided tone frequency is ' +
          show(model.foldedHz) +
          ' Hz.';
      } else if (model.analogHz > model.nyquist) {
        explanation =
          'The ' +
          show(model.analogHz) +
          ' Hz input folds to a one-sided tone at ' +
          show(model.foldedHz) +
          ' Hz.';
      } else {
        explanation = 'The ' + show(model.analogHz) + ' Hz input lies in the sampled baseband.';
      }
      if (model.foldedHz === 0)
        explanation += ' The sampler returns the same value at every instant.';
      if (model.foldedHz === model.nyquist)
        explanation += ' At the Nyquist boundary the observed amplitude depends on phase.';
    }
    if (
      model.peakHz !== null &&
      model.prediction.frequency !== null &&
      Math.abs(model.peakHz - model.prediction.frequency) > 1e-8
    ) {
      explanation +=
        ' The FFT peak is the strongest bin in this finite record. Its location can differ from the exact apparent tone frequency.';
    }
  }
  return (
    <section aria-label="Sampling result" className="sw-results">
      <div className="sw-results-summary">
        <div>
          <span>
            {silent
              ? 'Sampled record'
              : model.prediction.kind === 'tone'
                ? 'Apparent tone'
                : 'Strongest measured bin'}
          </span>
          <strong>{silent ? 'No spectral line' : show(model.prediction.frequency!) + ' Hz'}</strong>
        </div>
        <div>
          <span>Nyquist frequency</span>
          <b>{show(model.nyquist)} Hz</b>
        </div>
        {model.prediction.kind === 'tone' && (
          <div>
            <span>FFT peak</span>
            <b>{model.peakHz === null ? 'No line' : show(model.peakHz) + ' Hz'}</b>
          </div>
        )}
      </div>
      <p className="sw-explanation">{explanation}</p>
      <Spectrum model={model} duration={settings.duration} />
      <div className="sw-compare-tools">
        <label>
          Reconstruction method
          <select
            aria-label="Reconstruction method"
            value={settings.method}
            onChange={(e) => change({ method: e.target.value as SamplingSettings['method'] })}
          >
            {Object.entries(modes).map(([key, label]) => (
              <option value={key} key={key}>
                {label}
              </option>
            ))}
          </select>
        </label>
        {settings.method === 'sinc' && (
          <Slider
            label="Sinc radius"
            min={2}
            max={32}
            step={1}
            unit="samples"
            value={settings.radius}
            change={(radius) => change({ radius })}
          />
        )}
      </div>
      <LessonChart
        title="Original and reconstructed waveforms"
        xLabel="Time (s)"
        series={[
          { label: 'Original analog', points: model.original, color: colors.analog },
          { label: 'Reconstructed', points: model.reconstructed, color: colors.reconstructed },
          { label: 'Samples', points: model.stems, color: colors.samples, stems: true },
        ]}
      />
      <div className="sw-comparison">
        <span>
          RMS reconstruction error <strong>{show(model.rmse)}</strong>
        </span>
        <label>
          <input type="checkbox" checked={error} onChange={(e) => setError(e.target.checked)} />
          Show error waveform
        </label>
      </div>
      <SamplingListen nodes={nodes} model={model} settings={settings} />
      {error && (
        <LessonChart
          title="Reconstruction error"
          xLabel="Time (s)"
          series={[{ label: 'Reconstructed − original', points: model.error, color: colors.error }]}
        />
      )}
      <p className="sw-note">
        {settings.method === 'sinc'
          ? 'The sinc sum uses nearby samples on both sides of each time, including neighbors outside the displayed interval. Increasing the radius reduces truncation effects.'
          : settings.method === 'linear'
            ? 'Linear interpolation joins adjacent samples with straight lines.'
            : 'The zero-order hold keeps each sample value until the next sampling instant.'}{' '}
        Components above Nyquist can fold into the baseband. An analog low-pass filter before
        sampling can suppress them.
      </p>
      {settings.method === 'sinc' && <SincTerm model={model} />}
    </section>
  );
}

type TrialProps = {
  model: SamplingLabResult;
  settings: SamplingSettings;
  change: (partial: Partial<SamplingSettings>) => void;
  onAttempt?: Props['onAttempt'];
  next: () => void;
  consume: () => boolean;
  nodes: SignalNode[];
};
function Trial({ model, settings, change, onAttempt, next, consume, nodes }: TrialProps) {
  const [guess, setGuess] = useState(''),
    [status, setStatus] = useState<'open' | 'correct' | 'revealed'>('open');
  const [hint, setHint] = useState(false),
    [message, setMessage] = useState('');
  const explore = settings.mode === 'explore',
    visible = explore || status !== 'open';
  useEffect(() => {
    if (explore) consume();
  }, [explore, consume]);
  function check(event: FormEvent) {
    event.preventDefault();
    if (visible) return;
    const numeric = predictionNumber(guess);
    const grade = gradeSamplingPrediction(model, guess);
    if (grade === 'invalid') {
      setMessage(
        'Enter a frequency from 0 to ' + show(model.nyquist) + ' Hz, or choose No spectral line.',
      );
      return;
    }
    const eligible = consume();
    onAttempt?.(grade === 'correct' && eligible);
    if (grade === 'correct') {
      setStatus('correct');
      setMessage(
        'Correct. Your prediction was ' +
          (numeric === undefined ? 'no spectral line' : show(numeric) + ' Hz') +
          '.',
      );
    } else if (numeric !== undefined && numeric > model.nyquist)
      setMessage(
        'Try again. The sampled baseband extends from 0 to ' +
          show(model.nyquist) +
          ' Hz on the one-sided spectrum.',
      );
    else
      setMessage(
        model.analogHz !== null
          ? 'Try again. Check the sampling interval and the phase at the sampling instants.'
          : 'Try again. Look for a constant offset or a repeating pattern in the sample stems.',
      );
  }
  function retry() {
    setGuess('');
    setHint(false);
    setMessage('');
    setStatus('open');
  }
  const known = model.analogHz !== null;
  return (
    <div className="sw-trial" data-revealed={visible}>
      {!visible && (
        <LessonChart
          title="Sampler input"
          xLabel="Time (s)"
          series={[
            { label: 'Original analog', points: model.original, color: colors.analog },
            { label: 'Samples', points: model.stems, color: colors.samples, stems: true },
          ]}
        />
      )}
      {!explore && (
        <form className="sw-prediction" onSubmit={check}>
          <h4>
            {known
              ? 'Which frequency will the sampled tone appear to have?'
              : 'Which FFT bin frequency will have the largest amplitude?'}
          </h4>
          {!visible ? (
            <>
              <p>
                {known
                  ? 'Predict the nonnegative frequency in the sampled baseband.'
                  : 'Include DC and choose the lower frequency if bins tie.'}{' '}
                For a zero record, choose <b>No spectral line</b>.
              </p>
              {!known && (
                <p className="sw-grid-info">
                  {model.sampleCount} {model.sampleCount === 1 ? 'sample' : 'samples'} ·{' '}
                  {model.fftSize}-point FFT · bin spacing {readable(model.binSpacing, 9)} Hz. Choose
                  a multiple of the spacing from 0 to {show(model.nyquist)} Hz.
                </p>
              )}
              <div className="sw-answer-row">
                <label>
                  <span>Predicted frequency</span>
                  <span className="sw-entry">
                    <input
                      aria-label="Predicted frequency"
                      inputMode="decimal"
                      value={guess === 'none' ? '' : guess}
                      autoComplete="off"
                      placeholder={guess === 'none' ? 'No spectral line' : 'e.g. 2.5'}
                      onChange={(e) => {
                        setGuess(e.target.value);
                        setMessage('');
                      }}
                    />
                    <small>Hz</small>
                  </span>
                </label>
                <button
                  type="button"
                  className="button mini"
                  aria-pressed={guess === 'none'}
                  onClick={() => {
                    setGuess(guess === 'none' ? '' : 'none');
                    setMessage('');
                  }}
                >
                  No spectral line
                </button>
                <button type="submit" className="button primary">
                  Check prediction
                </button>
              </div>
              <div className="sw-secondary-actions">
                <button
                  type="button"
                  className="text-btn"
                  disabled={hint}
                  onClick={() => {
                    consume();
                    setHint(true);
                  }}
                >
                  Show hint
                </button>
                <button
                  type="button"
                  className="text-btn"
                  onClick={() => {
                    consume();
                    setStatus('revealed');
                    setMessage('Result revealed.');
                  }}
                >
                  Reveal result
                </button>
              </div>
              {hint && (
                <p className="sw-hint">
                  {known
                    ? 'Subtract whole multiples of the sampling rate until the frequency lies between −fₛ/2 and +fₛ/2, then take its absolute value. Check whether the input is zero at every sampling instant.'
                    : 'A constant offset contributes to DC. Count the cycles in the sample stems, and compare their frequency with the spacing between FFT bins.'}
                </p>
              )}
            </>
          ) : null}
          {message && <p role="status">{message}</p>}
          {visible && (
            <div className="sw-secondary-actions">
              <button type="button" className="button mini" onClick={retry}>
                Try again
              </button>
              <button type="button" className="button mini" onClick={next}>
                Next challenge
              </button>
            </div>
          )}
        </form>
      )}
      {visible && <Results model={model} settings={settings} change={change} nodes={nodes} />}
    </div>
  );
}

export default function SamplingWorkbench({
  exp,
  settings,
  onChange,
  onAttempt,
  suspended = false,
}: Props) {
  const [sweeping, setSweeping] = useState(false);
  const seen = useRef(new Set<string>());
  const [setupOpen, setSetupOpen] = useState(false);
  const { model, failure } = useMemo(() => {
    try {
      return { model: samplingLab(exp.nodes, settings), failure: '' };
    } catch (error) {
      return {
        model: null,
        failure: error instanceof Error ? error.message : 'This input could not be sampled.',
      };
    }
  }, [exp.nodes, settings]);
  const preset = examples.find(
    (p) =>
      settings.source === 'tone' &&
      p.frequency === settings.frequency &&
      p.phase === settings.phase &&
      p.rate === settings.rate,
  );
  // Keep a checked result across changes to the interpolation method. Graph edits that alter
  // the sampled record or the input tone start a fresh prediction.
  const captureKey = useMemo(
    () =>
      JSON.stringify([
        settings.source,
        settings.rate,
        settings.duration,
        ...(settings.source === 'tone'
          ? [settings.frequency, settings.phase]
          : [model?.analogHz, model?.prediction.kind, model?.stems.map((p) => p.y)]),
      ]),
    [settings, model],
  );
  const consume = useCallback(() => {
    if (seen.current.has(captureKey)) return false;
    seen.current.add(captureKey);
    return true;
  }, [captureKey]);
  function change(partial: Partial<SamplingSettings>) {
    setSweeping(false);
    onChange({ ...settings, ...partial });
  }
  function choose(id: string) {
    const p = examples.find((item) => item.id === id);
    if (p) change({ source: 'tone', frequency: p.frequency, phase: p.phase, rate: p.rate });
  }
  const advanceRate = useEffectEvent(() => {
    if (suspended || document.hidden || settings.mode !== 'explore') return;
    onChange({ ...settings, rate: settings.rate >= 48 ? 2 : Math.min(48, settings.rate + 0.5) });
  });
  useEffect(() => {
    if (!sweeping) return;
    if (suspended || settings.mode !== 'explore' || document.hidden) {
      setSweeping(false);
      return;
    }
    const stopOnHide = () => {
      if (document.hidden) setSweeping(false);
    };
    document.addEventListener('visibilitychange', stopOnHide);
    const id = window.setInterval(advanceRate, 400);
    return () => {
      window.clearInterval(id);
      document.removeEventListener('visibilitychange', stopOnHide);
    };
  }, [sweeping, suspended, settings.mode]);

  return (
    <section
      className="sw-workbench"
      aria-label="Sampling workbench"
      data-mode={settings.mode}
      data-source={settings.source}
      data-rate={settings.rate}
    >
      <header className="sw-header">
        <div>
          <h3>Sampling workbench</h3>
          <p>
            x[n] = x(nTₛ) <span>·</span> Tₛ = 1/fₛ
          </p>
        </div>
        <div className="sw-mode" role="group" aria-label="Sampling mode">
          {(['predict', 'explore'] as const).map((mode) => (
            <button
              className="sw-mode-button"
              key={mode}
              type="button"
              aria-pressed={settings.mode === mode}
              onClick={() => change({ mode })}
            >
              {mode === 'predict' ? 'Predict' : 'Explore'}
            </button>
          ))}
        </div>
      </header>
      <div className="sw-controls">
        <div className="sw-source-row">
          <label>
            Analog input
            <select
              aria-label="Analog input"
              value={settings.source}
              onChange={(e) => change({ source: e.target.value })}
            >
              <option value="tone">Adjustable cosine</option>
              {exp.nodes
                .filter((n) => n.domain === 'ct')
                .map((n) => (
                  <option key={n.id} value={'signal:' + n.id}>
                    {n.symbol} · {n.name}
                  </option>
                ))}
            </select>
          </label>
          <label>
            Worked examples
            <select
              aria-label="Sampling preset"
              value={preset?.id ?? 'custom'}
              onChange={(e) => choose(e.target.value)}
            >
              {!preset && (
                <option value="custom" disabled>
                  Current setup
                </option>
              )}
              {examples.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.frequency} Hz at {p.rate} samples/s{p.phase ? ' · ' + p.phase + '°' : ''}
                </option>
              ))}
            </select>
          </label>
        </div>
        <div className="sw-rate-row">
          <Slider
            label="Sampling rate"
            min={2}
            max={48}
            step={0.25}
            unit="samples/s"
            value={settings.rate}
            change={(rate) => change({ rate })}
          />
          <ExactNumber
            label="Sampling period"
            unit="s"
            min={1 / 48}
            max={0.5}
            value={1 / settings.rate}
            submit={(period) => change({ rate: 1 / period })}
          />
        </div>
        <details
          className="sw-setup"
          open={setupOpen}
          onToggle={(e) => setSetupOpen(e.currentTarget.open)}
        >
          <summary>Signal and record settings</summary>
          <div className="sw-extra">
            <ExactNumber
              label="Exact sampling rate"
              unit="samples/s"
              value={settings.rate}
              min={2}
              max={48}
              submit={(rate) => change({ rate })}
            />
            <Slider
              label="Observation duration"
              value={settings.duration}
              min={0.5}
              max={4}
              step={0.25}
              unit="s"
              change={(duration) => change({ duration })}
            />
            {settings.source === 'tone' && (
              <>
                <Slider
                  label="Tone frequency"
                  min={0}
                  max={24}
                  step={0.25}
                  unit="Hz"
                  value={settings.frequency}
                  change={(frequency) => change({ frequency })}
                />
                <Slider
                  label="Tone phase"
                  min={-180}
                  max={180}
                  step={1}
                  unit="°"
                  value={settings.phase}
                  change={(phase) => change({ phase })}
                />
              </>
            )}
          </div>
        </details>
      </div>
      <div className="sw-record-strip">
        <span>
          {settings.source === 'tone'
            ? 'Cosine · ' + show(settings.frequency) + ' Hz · ' + show(settings.phase) + '°'
            : model?.analogHz != null
              ? 'Tone · ' + show(model.analogHz) + ' Hz'
              : 'Continuous-time rack signal'}{' '}
          <i>·</i> {show(settings.duration)} s record
        </span>
        {settings.mode === 'explore' && (
          <button
            type="button"
            className="sw-sweep"
            aria-pressed={sweeping}
            onClick={() => setSweeping(!sweeping)}
          >
            {sweeping ? <Pause size={12} /> : <Play size={12} />}{' '}
            {sweeping ? 'Pause sweep' : 'Sweep sampling rate'}
          </button>
        )}
      </div>
      {model?.analogTraceLimited && (
        <p className="sw-note" role="note">
          The original trace reaches the 4,097-point display limit. Shorten the record to resolve
          more of its oscillations. Sample values are evaluated directly from the signal.
        </p>
      )}
      {model ? (
        <Trial
          key={settings.mode === 'explore' ? 'explore' : captureKey}
          model={model}
          settings={settings}
          change={change}
          onAttempt={onAttempt}
          consume={consume}
          nodes={exp.nodes}
          next={() =>
            choose(
              examples[(examples.findIndex((x) => x.id === preset?.id) + 1) % examples.length].id,
            )
          }
        />
      ) : (
        <p role="alert" className="sw-error">
          {failure}
        </p>
      )}
    </section>
  );
}
