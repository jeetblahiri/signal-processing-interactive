'use client';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { KeyboardEvent, PointerEvent, ReactNode } from 'react';
import { Download } from 'lucide-react';
import { LessonChart } from '../learning/LessonChart';
import FourierBinInspector from '../visualizations/FourierBinInspector';
import { CursorLink, useLinkedCursor } from '../visualizations/LinkedCursor';
import { useFocusedSymbol } from '../learning/SymbolFocus';
import { symbolLabels } from '../../lib/curriculum/symbols';
import { nearestBin } from '../visualizations/viewport';
import { windowedBinRecord } from '../../lib/transforms/fourier-bin';
import {
  DYNAMIC_RANGES,
  OVERLAPS,
  STFT_WINDOWS,
  windowLabels,
  type DynamicRange,
  type Overlap,
} from '../../lib/transforms/stft';
import type { Experiment, SignalNode } from '../../lib/signal-engine/types';
import {
  amplitudeSpectrum,
  DB_FLOOR,
  defaultFrequencySettings,
  displayAmplitude,
  framePlot,
  frameSpan,
  frequencyRecord,
  heatmapBins,
  heatmapRaster,
  localSpectralPeaks,
  nearestFrame,
  recordPoints,
  spectrogram,
  spectrumCsv,
  spectrumPlot,
  MAX_TRANSFORM,
} from '../../lib/transforms/studio-frequency';
import type {
  AmplitudeScale,
  FrequencyRecord,
  FrequencySettings,
  TimeFrequencyMap,
} from '../../lib/transforms/studio-frequency';
import './studio-frequency.css';

type Props = {
  exp: Experiment;
  node: SignalNode;
  windowEditor?: ReactNode;
  settings?: FrequencySettings;
  onSettingsChange?: (s: FrequencySettings) => void;
  onPractice?: () => void;
};
type Panels = { record: FrequencyRecord; settings: FrequencySettings; name: string };
const number = (v: number) => (v === -Infinity ? '−∞' : Number(v.toPrecision(6)).toString());
/** Axis ticks and the colour key use three significant figures; readouts keep six. */
const tick = (v: number) => (v === -Infinity ? '−∞' : Number(v.toPrecision(3)).toString());
const readableAmplitude = (a: number, scale: AmplitudeScale) =>
  number(displayAmplitude(a, scale)) + (scale === 'db' ? ' dB' : '');
const freqUnit = (record: FrequencyRecord) => (record.domain === 'ct' ? 'Hz' : 'cycles/sample');
function attempt<T>(run: () => T): { data: T; error?: undefined } | { data?: undefined; error: string } {
  try {
    return { data: run() };
  } catch (e) {
    return { error: e instanceof Error ? e.message : 'Unable to analyze this record.' };
  }
}
function saveSpectrum(content: string, name: string) {
  const uri = URL.createObjectURL(new Blob([content], { type: 'text/csv;charset=utf-8;' }));
  const link = document.createElement('a');
  link.download = (name.replace(/[^\w-]+/g, '-') || 'signal') + '-spectrum.csv';
  link.href = uri;
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(uri), 1000);
}
function ProbeRange({
  label,
  value,
  max,
  onChange,
}: {
  label: string;
  value: number;
  max: number;
  onChange: (i: number) => void;
}) {
  return (
    <label className="sf-probe">
      <span>
        {label}{' '}
        <b>
          {value} / {max}
        </b>
      </span>
      <input
        aria-label={label}
        type="range"
        min="0"
        max={max || 1}
        value={value}
        disabled={max === 0}
        onChange={(e) => onChange(+e.target.value)}
      />
    </label>
  );
}
function Spectrum({ record, settings, name }: Panels) {
  const result = useMemo(
    () => attempt(() => amplitudeSpectrum(record, settings.window, settings.padding)),
    [record, settings.window, settings.padding],
  );
  const [probe, setProbe] = useState<number | null>(null);
  const spectrum = result.data,
    unit = freqUnit(record);
  const series = useMemo(
    () =>
      spectrum
        ? [
            {
              label: 'One-sided amplitude',
              points: spectrumPlot(spectrum, settings.scale),
              stems: settings.scale === 'linear' && spectrum.amplitudes.length <= 96,
            },
          ]
        : [],
    [spectrum, settings.scale],
  );
  const peaks = useMemo(() => (spectrum ? localSpectralPeaks(spectrum) : []), [spectrum]);
  const windowed = useMemo(
    () => windowedBinRecord(record.samples, settings.window),
    [record.samples, settings.window],
  );
  if (!spectrum) return <p role="status">{result.error}</p>;
  const bin = Math.min(probe ?? spectrum.peakIndex ?? 0, spectrum.amplitudes.length - 1),
    peak = spectrum.peakIndex;
  return (
    <>
      <LessonChart
        title="Amplitude spectrum"
        xLabel={'Frequency (' + unit + ')'}
        yLabel={settings.scale === 'linear' ? 'Peak amplitude' : 'dB re 1 amplitude unit'}
        series={series}
        selection={{
          x: bin * spectrum.binSpacing,
          step: spectrum.binSpacing,
          label: 'Spectrum probe frequency. Click or use the arrow keys to choose a bin.',
          select: (f) => setProbe(nearestBin(f, spectrum.binSpacing, spectrum.amplitudes.length)),
        }}
      />
      <dl className="sf-metrics">
        <div>
          <dt>Strongest bin</dt>
          <dd>{peak === null ? 'No nonzero bin' : number(peak * spectrum.binSpacing) + ' ' + unit}</dd>
        </div>
        <div>
          <dt>Bin spacing Δf</dt>
          <dd>
            {number(spectrum.binSpacing)} {unit}
          </dd>
        </div>
        <div>
          <dt>FFT length</dt>
          <dd>{spectrum.fftSize} samples</dd>
        </div>
      </dl>
      <ProbeRange
        label="Spectrum bin"
        value={bin}
        max={spectrum.amplitudes.length - 1}
        onChange={setProbe}
      />
      <div className="sf-output">
        <output>
          Bin {bin} · {number(bin * spectrum.binSpacing)} {unit} ·{' '}
          {readableAmplitude(spectrum.amplitudes[bin], settings.scale)}
        </output>
        <button type="button" onClick={() => saveSpectrum(spectrumCsv(record, spectrum), name)}>
          <Download size={15} aria-hidden="true" />
          Export spectrum CSV
        </button>
      </div>
      <FourierBinInspector
        windowed={windowed.samples}
        windowSum={windowed.sum}
        fftSize={spectrum.fftSize}
        bin={bin}
        onBinChange={setProbe}
        maxBin={spectrum.amplitudes.length - 1}
        unit={unit}
        rate={record.rate}
        start={record.start}
      />
      <details className="sf-peaks">
        <summary>Local peaks</summary>
        {peaks.length ? (
          <table>
            <thead>
              <tr>
                <th scope="col">Probe bin</th>
                <th scope="col">Frequency ({unit})</th>
                <th scope="col">{settings.scale === 'db' ? 'dB re 1' : 'Amplitude'}</th>
              </tr>
            </thead>
            <tbody>
              {peaks.map((p) => (
                <tr key={p.bin}>
                  <td>
                    <button
                      type="button"
                      aria-pressed={p.bin === bin}
                      aria-label={'Probe bin ' + p.bin + ' at ' + number(p.frequency) + ' ' + unit}
                      onClick={() => setProbe(p.bin)}
                    >
                      {p.bin}
                    </button>
                    {p.first !== p.last && (
                      <small>
                        {' '}
                        ({p.first}–{p.last})
                      </small>
                    )}
                  </td>
                  <td>{number(p.frequency)}</td>
                  <td>{number(displayAmplitude(p.amplitude, settings.scale))}</td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <p>
            {peak === null
              ? 'The windowed record has zero spectral amplitude.'
              : 'The spectrum has no distinct local maximum.'}
          </p>
        )}
        <p>
          Up to five maxima, strongest first. Select a bin to move the probe. A flat top shares one
          entry. Leakage and window side lobes can also produce peaks.
        </p>
      </details>
      <p className="sf-note">
        Native spacing is {number(spectrum.nativeSpacing)} {unit}. Padding samples the same spectrum more
        densely. Half a grid step is {number(spectrum.binSpacing / 2)} {unit} for a rounded isolated-tone
        estimate. Leakage, nearby tones, and window shape can move the strongest bin farther.{' '}
        {record.samples.length === 1
          ? 'One sample supplies only its magnitude; extend the interval to identify a frequency. '
          : ''}{' '}
        {spectrum.fftSize === MAX_TRANSFORM && settings.padding > 1
          ? 'Padding is capped at 16,384 FFT points. '
          : ''}
        {spectrum.window !== settings.window ? 'This short record uses rectangular weights. ' : ''}
        {settings.scale === 'db'
          ? 'The display floor is ' + DB_FLOOR + ' dB. Exact zero exports as −∞ dB.'
          : ''}
      </p>
    </>
  );
}

export type HeatmapOverlay = {
  /** True frequency tracks as (time, frequency) points. */
  tracks: { x: number; y: number }[][];
  /** Times of impulsive events. */
  events: number[];
};
export function Heatmap({
  map,
  scale,
  unit,
  ct,
  frame,
  bin,
  onProbe,
  range = 80,
  overlay,
  title = 'Short-time amplitude spectrum',
  symbols,
  band,
  span,
}: {
  map: TimeFrequencyMap;
  scale: AmplitudeScale;
  unit: string;
  ct: boolean;
  frame: number;
  bin: number;
  onProbe: (f: number, b: number) => void;
  /** dB shown below the strongest cell. */
  range?: number;
  overlay?: HeatmapOverlay | null;
  title?: string;
  /** Equation symbols this heatmap shows; pointing at one in the theory outlines it. */
  symbols?: readonly string[];
  /** Frequency span to draw, in the record's frequency unit; the whole spectrum when omitted. */
  band?: readonly [number, number] | null;
  /** Time span of the horizontal axis; the first to last frame centre when omitted. */
  span?: readonly [number, number];
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const focused = useFocusedSymbol(symbols);
  const [lo, hi] = heatmapBins(map, band ?? undefined);
  const [s0, s1] = span ?? [NaN, NaN];
  const raster = useMemo(
    () => heatmapRaster(map, scale, range, [lo, hi], Number.isNaN(s0) ? undefined : [s0, s1]),
    [map, scale, range, lo, hi, s0, s1],
  );
  useEffect(() => {
    const el = canvas.current;
    if (!el || typeof CanvasRenderingContext2D === 'undefined') return;
    const context = el.getContext('2d');
    if (!context) return;
    const image = context.createImageData(raster.width, raster.height);
    image.data.set(raster.pixels);
    context.putImageData(image, 0, 0);
  }, [raster]);
  const [first, last] = span ?? [map.frames[0].center, map.frames.at(-1)!.center],
    n = hi - lo + 1,
    bs = map.binSpacing;
  // Vertical position in percent of the raster for a (fractional) bin index.
  const binTop = (k: number) => 100 * (1 - (k - lo + 0.5) / n);
  const capture = (e: PointerEvent<HTMLDivElement>) => {
    const box = e.currentTarget.getBoundingClientRect();
    const x = Math.max(0, Math.min(1, (e.clientX - box.left) / box.width)),
      y = Math.max(0, Math.min(1, (e.clientY - box.top) / box.height));
    onProbe(
      nearestFrame(map.frames, first + x * (last - first)),
      lo + Math.min(n - 1, Math.floor((1 - y) * n)),
    );
  };
  const key = (e: KeyboardEvent<HTMLDivElement>) => {
    if (!e.key.startsWith('Arrow')) return;
    e.preventDefault();
    const f = frame + (e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0),
      b = bin + (e.key === 'ArrowUp' ? 1 : e.key === 'ArrowDown' ? -1 : 0);
    onProbe(Math.min(map.frames.length - 1, Math.max(0, f)), Math.min(hi, Math.max(lo, b)));
  };
  const coords = map.frames.length === 1 && !span ? [first] : [first, (last + first) / 2, last];
  const time = useLinkedCursor('time'),
    freq = useLinkedCursor('frequency');

  const hover = (e: PointerEvent<HTMLDivElement>) => {
    if (e.buttons) return capture(e);
    const box = e.currentTarget.getBoundingClientRect();
    if (!box.width || !box.height) return;
    const x = Math.max(0, Math.min(1, (e.clientX - box.left) / box.width)),
      y = Math.max(0, Math.min(1, (e.clientY - box.top) / box.height));
    time?.set(first + x * (last - first));
    freq?.set((lo + (1 - y) * n) * bs - bs / 2);
  };
  const leave = () => {
    time?.set(null);
    freq?.set(null);
  };
  const hoverLeft =
    time?.value != null && last > first && time.value >= first && time.value <= last
      ? (100 * (time.value - first)) / (last - first)
      : null;
  const hoverTop =
    freq?.value != null && freq.value >= lo * bs && freq.value <= hi * bs
      ? binTop(freq.value / bs)
      : null;
  // Overlay coordinates in percent of the raster: frame centres across, bin centres up.
  const ox = (t: number) => (last === first ? 50 : (100 * (t - first)) / (last - first));
  const oy = (f: number) => binTop(f / bs);
  return (
    <figure className={'sf-heat' + (focused ? ' is-focused' : '')}>
      <figcaption>
        {title}
        {focused && <span className="lc-focus">{symbolLabels[focused]}</span>}
      </figcaption>
      <div className="sf-chartunit">Frequency ({unit})</div>
      <div className="sf-raster-row">
        <div className="sf-yaxis">
          <span>{tick(hi * bs)}</span>
          {n > 2 && <span>{tick(((lo + hi) * bs) / 2)}</span>}
          {n > 1 && <span>{tick(lo * bs)}</span>}
        </div>
        <div
          className="sf-raster"
          role="group"
          aria-label="Spectrogram probe. Use left and right arrows for frames, up and down for frequency bins."
          tabIndex={0}
          onPointerDown={capture}
          onPointerMove={hover}
          onPointerLeave={leave}
          onKeyDown={key}
        >
          <canvas
            ref={canvas}
            width={raster.width}
            height={raster.height}
            role="img"
            aria-label="Time-frequency amplitude heatmap"
          />
          <i
            className="sf-vertical"
            style={{
              left:
                (last === first ? 50 : (100 * (map.frames[frame].center - first)) / (last - first)) +
                '%',
            }}
          />
          {bin >= lo && bin <= hi && <i className="sf-horizontal" style={{ top: binTop(bin) + '%' }} />}
          {hoverLeft !== null && (
            <i className="sf-vertical sf-hover" style={{ left: hoverLeft + '%' }} />
          )}
          {hoverTop !== null && <i className="sf-horizontal sf-hover" style={{ top: hoverTop + '%' }} />}
          {overlay && (
            <svg
              className="sf-overlay"
              viewBox="0 0 100 100"
              preserveAspectRatio="none"
              aria-hidden="true"
            >
              {overlay.tracks.map((track, i) => (
                <polyline
                  key={'t' + i}
                  points={track.map((p) => ox(p.x).toFixed(2) + ',' + oy(p.y).toFixed(2)).join(' ')}
                />
              ))}
              {overlay.events.map((t, i) => (
                <line key={'e' + i} x1={ox(t)} x2={ox(t)} y1={0} y2={100} />
              ))}
            </svg>
          )}
        </div>
      </div>
      <div className={'sf-xaxis' + (coords.length === 1 ? ' sf-single' : '')}>
        {coords.map((v, i) => (
          <span key={i}>{tick(v)}</span>
        ))}
      </div>
      <div className="sf-axis-title">{ct ? 'Frame center t (s)' : 'Frame center n (samples)'}</div>
      <div className="sf-color-key">
        <span>{tick(raster.low)}</span>
        <i />
        <span>
          {tick(raster.high)} {scale === 'db' ? 'dB re 1' : 'amplitude'}
        </span>
      </div>
    </figure>
  );
}

function Spectrogram({ record, settings, name }: Panels) {
  const result = useMemo(
    () =>
      attempt(() =>
        spectrogram(record, settings.window, settings.frameLength, settings.overlap ?? 0.75),
      ),
    [record, settings.window, settings.frameLength, settings.overlap],
  );
  const [selection, setSelection] = useState({ frame: 0, bin: null as number | null });
  if (!result.data) return <p role="status">{result.error}</p>;
  const map = result.data,
    ct = record.domain === 'ct',
    unit = freqUnit(record),
    frame = Math.min(selection.frame, map.frames.length - 1);
  const slice = map.frames[frame],
    bin = Math.min(selection.bin ?? slice.peakIndex ?? 0, slice.amplitudes.length - 1);
  const [from, to] = frameSpan(map, frame, record.rate);
  const step = map.hop / record.rate;
  return (
    <CursorLink>
      <LessonChart
        title="Analysed record and the selected frame"
        xLabel={ct ? 'Time t (s)' : 'Index n'}
        series={[
          {
            label: name,
            points: recordPoints(record),
            stems: !ct && record.samples.length <= 180,
          },
        ]}
        bands={[{ from, to, label: 'Samples in frame ' + frame }]}
        link="time"
        selection={{
          x: slice.center,
          step,
          label:
            'Spectrogram frame time. Click the record to choose the frame centred nearest that time.',
          select: (t) => setSelection({ frame: nearestFrame(map.frames, t), bin: selection.bin }),
        }}
      />
      <Heatmap
        map={map}
        scale={settings.scale}
        unit={unit}
        ct={ct}
        frame={frame}
        bin={bin}
        onProbe={(f, b) => setSelection({ frame: f, bin: b })}
        range={settings.range ?? 80}
      />
      <dl className="sf-metrics">
        <div>
          <dt>Frame length</dt>
          <dd>{map.frameLength} samples</dd>
        </div>
        <div>
          <dt>Frame hop</dt>
          <dd>{map.hop} samples</dd>
        </div>
        <div>
          <dt>Frame bin spacing</dt>
          <dd>
            {number(map.binSpacing)} {unit}
          </dd>
        </div>
      </dl>
      <div className="sf-probes">
        <ProbeRange
          label="Spectrogram frame"
          value={frame}
          max={map.frames.length - 1}
          onChange={(f) => setSelection({ ...selection, frame: f })}
        />
        <ProbeRange
          label="Spectrogram bin"
          value={bin}
          max={slice.amplitudes.length - 1}
          onChange={(b) => setSelection({ frame, bin: b })}
        />
      </div>
      <LessonChart
        title={'Spectrum of frame ' + frame}
        xLabel={'Frequency (' + unit + ')'}
        yLabel={settings.scale === 'linear' ? 'Peak amplitude' : 'dB re 1 amplitude unit'}
        series={[
          { label: 'Frame ' + frame, points: framePlot(map, frame, settings.scale), color: '#68dccb' },
        ]}
        link="frequency"
        selection={{
          x: bin * map.binSpacing,
          step: map.binSpacing,
          label: 'Spectrogram bin frequency. Click to choose a bin.',
          select: (f) =>
            setSelection({ frame, bin: nearestBin(f, map.binSpacing, slice.amplitudes.length) }),
        }}
      />
      <output className="sf-output">
        Frame {frame} · center {number(slice.center)} {ct ? 's' : 'samples'} ·{' '}
        {number(bin * map.binSpacing)} {unit} ·{' '}
        {readableAmplitude(slice.amplitudes[bin], settings.scale)}
      </output>
      <p className="sf-note">
        {map.frames.length === 1
          ? 'Only one frame fits. A longer record or smaller frame reveals time variation. '
          : ''}
        Each frame spans {number(map.frameDuration)} {ct ? 's' : 'sample intervals'}. Shorter frames
        locate transients more precisely and broaden frequency bins. The last frame aligns with the end
        of the record. The heatmap retains maxima when multiple cells share a pixel.{' '}
        {map.window !== settings.window ? 'This short frame uses rectangular weights. ' : ''}
        {settings.scale === 'db'
          ? 'The color scale spans ' + (settings.range ?? 80) + ' dB below the maximum.'
          : ''}{' '}
        Hover the record, the heatmap or the frame spectrum: the dashed crosshairs follow in all three.
        The shaded band marks the samples the selected frame analyses.
      </p>
    </CursorLink>
  );
}

export default function StudioFrequency({
  exp,
  node,
  windowEditor,
  settings: external,
  onSettingsChange,
  onPractice,
}: Props) {
  const [local, setLocal] = useState(defaultFrequencySettings),
    settings = external ?? local;
  const update = (changes: Partial<FrequencySettings>) => {
    const next = { ...settings, ...changes };
    setLocal(next);
    onSettingsChange?.(next);
  };
  const { xMin, xMax } = exp.view;
  const result = useMemo(
    () => attempt(() => frequencyRecord(exp.nodes, node.id, { xMin, xMax }, settings.ctCount)),
    [exp.nodes, node.id, xMin, xMax, settings.ctCount],
  );
  const ct = node.domain === 'ct',
    record = result.data,
    unit = ct ? 'Hz' : 'cycles/sample';
  return (
    <section className="studio-frequency" aria-label="Frequency analysis">
      <header>
        <h3>Frequency analysis</h3>
        <span>
          {node.symbol} · {node.name}
        </span>
      </header>
      {windowEditor}
      <div className="fb-studio-actions">
        <div className="sf-modes" role="group" aria-label="Frequency view">
          {(['spectrum', 'spectrogram'] as const).map((view) => (
            <button
              type="button"
              key={view}
              aria-pressed={settings.mode === view}
              onClick={() => update({ mode: view })}
            >
              {view === 'spectrum' ? 'Spectrum' : 'Spectrogram'}
            </button>
          ))}
        </div>
        {onPractice && (
          <button type="button" className="button mini" onClick={onPractice}>
            Practice Fourier analysis
          </button>
        )}
      </div>
      <div className="sf-controls">
        <label>
          Window function
          <select
            value={settings.window}
            onChange={(e) => update({ window: e.target.value as FrequencySettings['window'] })}
          >
            {STFT_WINDOWS.map((w) => (
              <option key={w} value={w}>
                {windowLabels[w]}
              </option>
            ))}
          </select>
        </label>
        <label>
          Amplitude scale
          <select
            value={settings.scale}
            onChange={(e) => update({ scale: e.target.value as AmplitudeScale })}
          >
            <option value="linear">Linear amplitude</option>
            <option value="db">dB re 1 unit</option>
          </select>
        </label>
        {ct && (
          <label>
            CT sample count
            <select
              value={settings.ctCount}
              onChange={(e) => update({ ctCount: +e.target.value as FrequencySettings['ctCount'] })}
            >
              {[256, 512, 1024, 2048, 4096].map((n) => (
                <option key={n} value={n}>
                  {n}
                </option>
              ))}
            </select>
          </label>
        )}
        {settings.mode === 'spectrum' ? (
          <label>
            FFT padding
            <select
              value={settings.padding}
              onChange={(e) => update({ padding: +e.target.value as FrequencySettings['padding'] })}
            >
              {[1, 2, 4].map((n) => (
                <option key={n} value={n}>
                  {n}× radix-2 length
                </option>
              ))}
            </select>
          </label>
        ) : (
          <label>
            Frame length
            <select
              value={settings.frameLength}
              onChange={(e) =>
                update({ frameLength: +e.target.value as FrequencySettings['frameLength'] })
              }
            >
              {[0, 8, 16, 32, 64, 128, 256, 512, 1024].map((n) => (
                <option key={n} value={n}>
                  {n ? n + ' samples' : 'Automatic'}
                </option>
              ))}
            </select>
          </label>
        )}
        {settings.mode === 'spectrogram' && (
          <label>
            Frame overlap
            <select
              value={settings.overlap ?? 0.75}
              onChange={(e) => update({ overlap: +e.target.value as Overlap })}
            >
              {OVERLAPS.map((o) => (
                <option key={o} value={o}>
                  {o * 100}%
                </option>
              ))}
            </select>
          </label>
        )}
        {settings.mode === 'spectrogram' && settings.scale === 'db' && (
          <label>
            Dynamic range
            <select
              value={settings.range ?? 80}
              onChange={(e) => update({ range: +e.target.value as DynamicRange })}
            >
              {DYNAMIC_RANGES.map((r) => (
                <option key={r} value={r}>
                  {r} dB
                </option>
              ))}
            </select>
          </label>
        )}
      </div>
      {!record ? (
        <p className="sf-note" role="status">
          {result.error}
        </p>
      ) : (
        <>
          <p className="sf-record">
            {ct
              ? 'CT record [' +
                number(xMin) +
                ', ' +
                number(xMax) +
                ') s · ' +
                record.samples.length +
                ' samples at ' +
                number(record.rate) +
                ' Hz'
              : 'DT record [' +
                number(record.start) +
                ', ' +
                number(record.start + record.samples.length - 1) +
                '] · every integer index · ' +
                record.samples.length +
                ' samples'}
          </p>
          {settings.mode === 'spectrum' ? (
            <Spectrum record={record} settings={settings} name={node.name} />
          ) : (
            <Spectrogram record={record} settings={settings} name={node.name} />
          )}
          <details className="sf-method">
            <summary>Measurement conventions</summary>
            <p>
              {ct
                ? 'The selected time window sets the sampling rate. Frequencies above ' +
                  number(record.rate / 2) +
                  ' Hz can alias into the displayed band. Increase the CT sample count to check.'
                : 'Discrete frequency repeats every cycle/sample. The one-sided view covers unique nonnegative frequencies through Nyquist at 0.5 cycles/sample.'}{' '}
              Each FFT divides by the sum of window weights. Positive interior bins carry both frequency
              halves of the real signal. DC and Nyquist retain their single-bin gain. A coherent isolated
              tone is measured in peak amplitude units. Absolute decibels use 20 log₁₀(amplitude / 1
              unit). Bin spacing is measured in {unit}.
            </p>
          </details>
        </>
      )}
    </section>
  );
}
