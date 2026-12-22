'use client';

import { useMemo } from 'react';
import { useLabSetting } from './LabScope';
import { LessonChart } from './LessonChart';
import { Heatmap } from '../studio/StudioFrequency';
import { CursorLink } from '../visualizations/LinkedCursor';
import { nearestBin, readable } from '../visualizations/viewport';
import {
  defaultTfSettings,
  frameDb,
  tfMap,
  tfRecord,
  tfScenarios,
  tfTruth,
  tfVerdicts,
  TF_DURATION,
  TF_LENGTHS,
  TF_RATE,
  windowOverlay,
  type TfLength,
  type TfScenario,
  type TfSettings,
} from '../../lib/curriculum/time-frequency';
import {
  DYNAMIC_RANGES,
  effectiveWindow,
  OVERLAPS,
  resolution,
  STFT_WINDOWS,
  windowFunction,
  windowLabels,
  windowMetrics,
  windowSpectrumPlot,
  type StftWindow,
} from '../../lib/transforms/stft';
import { frameSpan, nearestFrame, recordPoints } from '../../lib/transforms/studio-frequency';
import './time-frequency-lab.css';

const ms = (s: number) => readable(s * 1000, 3) + ' ms';
/** Both heatmaps share the record's time span so different window lengths line up. */
const SPAN = [0, TF_DURATION - 1 / TF_RATE] as const;
const hz = (f: number) => readable(f, 3) + ' Hz';

/**
 * The time–frequency workbench: one record, a spectrogram with the true frequencies
 * drawn over it, the selected frame's spectrum, and the window's own shape and
 * spectrum. Every number comes from src/lib; this component only arranges them.
 */
export default function TimeFrequencyLab() {
  const [s, set] = useLabSetting<TfSettings>('settings', defaultTfSettings);
  const [compare, setCompare] = useLabSetting<TfLength | 0>('compare', 0);
  const [truthShown, setTruthShown] = useLabSetting('truth', true);
  const [zoomed, setZoomed] = useLabSetting('zoomed', true);
  const [time, setTime] = useLabSetting('time', 0.4);
  const [freq, setFreq] = useLabSetting<number | null>('frequency', null);
  const samples = useMemo(() => tfRecord(s.scenario), [s.scenario]);
  const map = useMemo(
    () => tfMap(samples, { window: s.window, length: s.length, overlap: s.overlap }),
    [samples, s.window, s.length, s.overlap],
  );
  const other = useMemo(
    () => (compare ? tfMap(samples, { window: s.window, length: compare, overlap: s.overlap }) : null),
    [samples, s.window, s.overlap, compare],
  );
  const record = useMemo(() => ({ samples, domain: 'ct' as const, start: 0, rate: TF_RATE }), [samples]);
  const points = useMemo(() => recordPoints(record), [record]);
  const peak = useMemo(() => samples.reduce((m, v) => Math.max(m, Math.abs(v)), 0), [samples]);
  const truth = truthShown ? tfTruth(s.scenario) : null;
  const update = (patch: Partial<TfSettings>) => set((old) => ({ ...old, ...patch }));
  const pick = (m: typeof map) => {
    const frame = nearestFrame(m.frames, time),
      count = m.frames[0].amplitudes.length;
    return {
      frame,
      bin: freq === null ? (m.frames[frame].peakIndex ?? 0) : nearestBin(freq, m.binSpacing, count),
    };
  };
  const { frame, bin } = pick(map);
  const [from, to] = frameSpan(map, frame, TF_RATE);
  const used: StftWindow = effectiveWindow(s.window, s.length);
  const res = resolution(used, s.length, TF_RATE);
  const metrics = windowMetrics(used, s.length);
  const scenario = tfScenarios.find((x) => x.id === s.scenario)!;
  const band = zoomed && scenario.zoom ? scenario.zoom : null;
  const spectrum = frameDb(map, frame, s.range);
  const probe = (m: typeof map) => (f: number, b: number) => {
    setTime(m.frames[f].center);
    setFreq(b * m.binSpacing);
  };

  return (
    <div className="tf-lab">
      <p className="lesson-intro">
        A spectrogram slides a window of L samples along the record and takes a DFT of each slice. A long
        window measures frequency finely but blurs events in time; a short window does the opposite.
        Change the window and watch which features stay sharp.
      </p>
      <div className="lesson-controls">
        <label>
          Test signal
          <select
            value={s.scenario}
            onChange={(e) => {
              update({ scenario: e.target.value as TfScenario });
              setFreq(null);
            }}
          >
            {tfScenarios.map((x) => (
              <option key={x.id} value={x.id}>
                {x.label}
              </option>
            ))}
          </select>
        </label>
        <label>
          Window
          <select value={s.window} onChange={(e) => update({ window: e.target.value as StftWindow })}>
            {STFT_WINDOWS.map((w) => (
              <option key={w} value={w}>
                {windowLabels[w]}
              </option>
            ))}
          </select>
        </label>
        <label>
          Window length
          <select value={s.length} onChange={(e) => update({ length: +e.target.value as TfLength })}>
            {TF_LENGTHS.map((n) => (
              <option key={n} value={n}>
                {n} samples · {n} ms
              </option>
            ))}
          </select>
        </label>
        <label>
          Overlap
          <select value={s.overlap} onChange={(e) => update({ overlap: +e.target.value })}>
            {OVERLAPS.map((o) => (
              <option key={o} value={o}>
                {o * 100}%
              </option>
            ))}
          </select>
        </label>
        <label>
          Dynamic range
          <select value={s.range} onChange={(e) => update({ range: +e.target.value })}>
            {DYNAMIC_RANGES.map((r) => (
              <option key={r} value={r}>
                {r} dB
              </option>
            ))}
          </select>
        </label>
        <label>
          Compare with
          <select value={compare} onChange={(e) => setCompare(+e.target.value as TfLength | 0)}>
            <option value={0}>No second window</option>
            {TF_LENGTHS.filter((n) => n !== s.length).map((n) => (
              <option key={n} value={n}>
                {n}-sample window
              </option>
            ))}
          </select>
        </label>
        <label className="tf-check">
          <input
            type="checkbox"
            checked={truthShown}
            onChange={(e) => setTruthShown(e.target.checked)}
          />
          Show true frequencies
        </label>
        {scenario.zoom && (
          <label className="tf-check">
            <input type="checkbox" checked={zoomed} onChange={(e) => setZoomed(e.target.checked)} />
            Zoom to {scenario.zoom[0]}–{scenario.zoom[1]} Hz
          </label>
        )}
      </div>
      <p className="tf-about">{scenario.about}</p>
      <dl className="sf-metrics tf-metrics" aria-label="Resolution of this window">
        <div>
          <dt>Frame duration L/fₛ</dt>
          <dd>{ms(res.duration)}</dd>
        </div>
        <div>
          <dt>Bin spacing fₛ/L</dt>
          <dd>{hz(res.binSpacing)}</dd>
        </div>
        <div>
          <dt>Tones merge below</dt>
          <dd>≈ {hz(res.separation)}</dd>
        </div>
        <div>
          <dt>Hop</dt>
          <dd>
            {map.hop} samples · {map.frames.length} frames
          </dd>
        </div>
        <div>
          <dt>Duration × bandwidth</dt>
          <dd>{readable(res.product, 3)}</dd>
        </div>
      </dl>
      <ul className="tf-verdicts" aria-live="polite">
        {tfVerdicts(s.scenario, res.separation, res.duration).map((v) => (
          <li key={v}>{v}</li>
        ))}
      </ul>
      <CursorLink>
        <LessonChart
          title="Signal and the analysis window"
          xLabel="Time t (s)"
          symbols={['window']}
          series={[
            { label: 'x(t)', points },
            {
              label: windowLabels[used] + ' window',
              points: windowOverlay(map, frame, peak),
              color: '#ffb36b',
            },
          ]}
          bands={[{ from, to, label: 'Frame ' + frame }]}
          link="time"
          selection={{
            x: map.frames[frame].center,
            step: map.hop / TF_RATE,
            label: 'Analysis frame time. Click the record to move the window.',
            select: setTime,
          }}
        />
        <Heatmap
          title={'Spectrogram · ' + s.length + '-sample ' + windowLabels[used] + ' window'}
          map={map}
          scale="db"
          unit="Hz"
          ct
          frame={frame}
          bin={bin}
          onProbe={probe(map)}
          range={s.range}
          overlay={truth}
          symbols={['spectrogram']}
          band={band}
          span={SPAN}
        />
        {other && (
          <Heatmap
            title={'Spectrogram · ' + compare + '-sample ' + windowLabels[used] + ' window'}
            map={other}
            scale="db"
            unit="Hz"
            ct
            {...pick(other)}
            onProbe={probe(other)}
            range={s.range}
            overlay={truth}
            band={band}
            span={SPAN}
          />
        )}
        <LessonChart
          title={'Spectrum of the frame at t = ' + readable(map.frames[frame].center, 3) + ' s'}
          xLabel="Frequency (Hz)"
          xDomain={band ?? undefined}
          yLabel="dB re 1"
          series={[{ label: 'Frame ' + frame, points: spectrum, color: '#68dccb' }]}
          link="frequency"
          selection={{
            x: bin * map.binSpacing,
            step: map.binSpacing,
            label: 'Frequency probe. Click to choose a bin.',
            select: setFreq,
          }}
        />
      </CursorLink>
      <div className="tf-pair">
        <LessonChart
          title={'Window shape w[n] · ' + windowLabels[used]}
          xLabel="Sample n"
          symbols={['window']}
          series={[
            {
              label: 'w[n]',
              points: windowFunction(used, s.length).map((y, x) => ({ x, y })),
              stems: s.length <= 64,
              color: '#ffb36b',
            },
          ]}
        />
        <LessonChart
          title="Window spectrum"
          xLabel="Offset from the tone (bins of fₛ/L)"
          yLabel="dB"
          symbols={['window']}
          series={[{ label: '|W|', points: windowSpectrumPlot(used, s.length), color: '#b49bff' }]}
        />
      </div>
      <p className="lesson-note">
        The {windowLabels[used]} window's main lobe reaches its first null{' '}
        {readable(metrics.firstNull, 3)} bins from the peak, and its highest side lobe sits at{' '}
        {readable(metrics.sidelobe, 3)} dB. A wider main lobe blurs close tones; higher side lobes spread
        a strong tone's energy across the spectrogram, which a wide dynamic range makes visible.
        Zero-padding each frame to {map.fftSize} points smooths the picture but does not sharpen it.
      </p>
    </div>
  );
}
