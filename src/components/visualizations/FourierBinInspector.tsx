'use client';

import { useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight, RotateCcw, SkipForward } from 'lucide-react';
import { projectFourierBin } from '../../lib/transforms/fourier-bin';
import type { Complex } from '../../lib/transforms/spectral';
import './fourier-bin.css';

type Props = {
  windowed: number[];
  fftSize: number;
  bin: number;
  onBinChange: (bin: number) => void;
  maxBin?: number;
  rate?: number;
  start?: number;
  unit?: 'rad/sample' | 'Hz' | 'cycles/sample';
  windowSum?: number;
  initialOpen?: boolean;
};

const center = 94,
  radius = 68;
const display = (v: number) => {
  if (!Number.isFinite(v)) return 'outside numerical range';
  return String(Number(v.toPrecision(5))).replaceAll('-', '−');
};
const complex = (v: Complex) => display(v.re) + (v.im < 0 ? ' − j' : ' + j') + display(Math.abs(v.im));
const point = (v: Complex, extent: number) => ({
  x: center + (v.re / extent) * radius,
  y: center - (v.im / extent) * radius,
});

function Vector({
  from,
  to,
  color,
}: {
  from: { x: number; y: number };
  to: { x: number; y: number };
  color: string;
}) {
  const dx = to.x - from.x,
    dy = to.y - from.y,
    length = Math.hypot(dx, dy);
  const head = Math.min(6, length * 0.4);
  if (length < 1) return <circle cx={to.x} cy={to.y} r="2" fill={color} />;
  const x = to.x - (dx / length) * head,
    y = to.y - (dy / length) * head;
  return (
    <g stroke={color} strokeWidth="2.3">
      <line x1={from.x} y1={from.y} x2={to.x} y2={to.y} />
      <path
        d={
          'M' +
          (x - (dy / length) * head * 0.5) +
          ' ' +
          (y + (dx / length) * head * 0.5) +
          ' L' +
          to.x +
          ' ' +
          to.y +
          ' L' +
          (x + (dy / length) * head * 0.5) +
          ' ' +
          (y - (dx / length) * head * 0.5)
        }
        fill="none"
      />
    </g>
  );
}

function Axes({ extent }: { extent: string }) {
  return (
    <g className="fb-axes">
      <path d={'M14 ' + center + 'H174 M' + center + ' 14V174'} />
      <text x="162" y={center - 6}>
        Re
      </text>
      <text x={center + 5} y="20">
        Im
      </text>
      <text x="162" y={center + 13} textAnchor="end">
        {extent}
      </text>
    </g>
  );
}

function BinBody({
  windowed,
  fftSize,
  bin,
  onBinChange,
  maxBin = fftSize - 1,
  rate = 1,
  start = 0,
  unit = 'rad/sample',
  windowSum,
}: Props) {
  const k = Math.max(0, Math.min(bin, maxBin, fftSize - 1));
  const [included, setIncluded] = useState(1);
  const count = Math.min(windowed.length, included);
  const result = useMemo(() => {
    try {
      return { projection: projectFourierBin(windowed, fftSize, k) };
    } catch (error) {
      return { error: error instanceof Error ? error.message : 'This bin cannot be inspected.' };
    }
  }, [windowed, fftSize, k]);
  if (!result.projection) return <p role="status">{result.error}</p>;
  const model = result.projection,
    frame = model.frame(count);
  const frequency = (k / fftSize) * (unit === 'rad/sample' ? 2 * Math.PI : rate);
  const frequencyAt =
    unit === 'Hz'
      ? 't = ' + display(start + frame.index / rate) + ' s'
      : 'n = ' + display(start + frame.index);
  const origin = { x: center, y: center };
  const stride = Math.max(1, Math.ceil((windowed.length + 1) / 175));
  const previous = point(model.path[Math.max(0, count - 1)], model.extent);
  const tip = point(model.path[count], model.extent);
  const path = [];
  for (let i = 0; i < count; i += stride) {
    const p = point(model.path[i], model.extent);
    path.push(p.x + ',' + p.y);
  }
  path.push(previous.x + ',' + previous.y, tip.x + ',' + tip.y);
  const complete = count === windowed.length;
  const factor = 2 * k === fftSize || k === 0 ? 1 : 2;
  const sumTitle = complete
    ? 'Completed X[' + k + ']'
    : 'Running sum S' + (count ? ' after ' + count : ' before the first sample');
  return (
    <div
      className="fb-body"
      role="region"
      aria-label="Fourier bin construction"
      data-bin={k}
      data-count={count}
    >
      <p>
        At bin <i>k</i>, each sample scales a rotating unit vector. A negative sample reverses its
        direction. Add the resulting vectors tip to tail to build the coefficient.
      </p>
      <div className="fb-control">
        <label>
          Fourier bin <b>k = {k}</b>
          <input
            aria-label="Fourier bin index"
            type="range"
            min={0}
            max={maxBin}
            step={1}
            value={k}
            disabled={maxBin === 0}
            onChange={(e) => onBinChange(Number(e.target.value))}
          />
        </label>
        <span>
          {display(frequency)} {unit} · {fftSize} DFT points
        </span>
      </div>
      <div className="fb-diagrams">
        <figure>
          <figcaption>Rotating reference</figcaption>
          <svg role="img" aria-label={'Unit vector at sample ' + frame.index} viewBox="0 0 188 188">
            <Axes extent="1" />
            <circle className="fb-circle" cx={center} cy={center} r={radius} />
            <Vector from={origin} to={point(frame.basis, 1)} color="#65dbcb" />
          </svg>
          <div className="fb-caption">
            {count ? 'Current' : 'First'} sample m = {frame.index} · {frequencyAt}
          </div>
        </figure>
        <figure>
          <figcaption>Complex vector sum</figcaption>
          <svg
            role="img"
            aria-label={'Complex vector sum after ' + count + ' samples'}
            viewBox="0 0 188 188"
          >
            <Axes
              extent={
                Number.isFinite(model.extent * model.scale)
                  ? display(model.extent * model.scale)
                  : '>10³⁰⁸'
              }
            />
            <polyline points={path.join(' ')} fill="none" stroke="#a49ebe" strokeWidth="1.2" />
            <Vector from={origin} to={tip} color="#b69bff" />
            {count > 0 && <Vector from={previous} to={tip} color="#ffbd80" />}
          </svg>
          <div className="fb-caption">
            <span className="fb-term">Latest term</span>
            <span className="fb-total">Running sum</span>
          </div>
        </figure>
      </div>
      <div className="fb-transport">
        <label>
          Samples included{' '}
          <b>
            {count} / {windowed.length}
          </b>
          <input
            type="range"
            min={0}
            max={windowed.length}
            step={1}
            value={count}
            aria-label="Samples included in bin"
            onChange={(e) => setIncluded(Number(e.target.value))}
          />
        </label>
        <div role="group" aria-label="Bin sample controls">
          <button
            type="button"
            aria-label="Reset bin sum"
            title="Reset sum"
            disabled={count === 0}
            onClick={() => setIncluded(0)}
          >
            <RotateCcw size={15} />
          </button>
          <button
            type="button"
            aria-label="Previous bin sample"
            title="Remove last sample"
            disabled={count === 0}
            onClick={() => setIncluded(count - 1)}
          >
            <ChevronLeft size={16} />
          </button>
          <button
            type="button"
            aria-label="Next bin sample"
            title="Add next sample"
            disabled={complete}
            onClick={() => setIncluded(count + 1)}
          >
            <ChevronRight size={16} />
          </button>
          <button
            type="button"
            aria-label="Finish bin sum"
            title="Include all samples"
            disabled={complete}
            onClick={() => setIncluded(windowed.length)}
          >
            <SkipForward size={15} />
          </button>
        </div>
      </div>
      <div className="fb-values">
        <div>
          <span>{count ? 'Latest contribution' : 'Next contribution'}</span>
          <code>
            {display(frame.sample)} × ({complex(frame.basis)}) = {complex(frame.term)}
          </code>
        </div>
        <div>
          <span>{sumTitle}</span>
          <code>{complex(frame)}</code>
          <small>
            Magnitude {display(frame.magnitude)} · Phase{' '}
            {frame.phase === null ? 'undefined near zero' : display(frame.phase) + ' rad'}
          </small>
        </div>
      </div>
      <p className="fb-reading">
        {frame.alignment === null
          ? 'The included samples have zero total vector length.'
          : 'The resultant length is ' +
            display(frame.alignment * 100) +
            '% of the individual lengths added together. ' +
            (frame.alignment > 0.95
              ? 'The included contributions line up.'
              : frame.alignment < 0.05
                ? 'The contributions nearly cancel.'
                : 'Part of the vector sum cancels.')}
      </p>
      {complete && windowSum !== undefined && (
        <p className="fb-normalization">
          One-sided amplitude = {factor} × |X[{k}]| / {display(windowSum)} ={' '}
          <strong>{display(model.oneSidedAmplitude(windowSum))}</strong>. The divisor is the sum of
          window weights.
          {factor === 2
            ? ' This bin has a negative-frequency partner.'
            : k === 0
              ? ' DC appears once.'
              : ' Nyquist appears once.'}
        </p>
      )}
      <p className="fb-foot">
        X[k] = Σ xw[m] exp(−j2πkm/N). Index m starts at the first acquired sample{' '}
        {unit === 'Hz' ? '(t = ' + display(start) + ' s)' : '(n = ' + display(start) + ')'}.
        {fftSize > windowed.length
          ? ' The ' + (fftSize - windowed.length) + ' padded zeros contribute zero length.'
          : ''}
        {stride > 1
          ? ' The path samples intermediate points for display. Every acquired sample enters the sum.'
          : ''}
      </p>
    </div>
  );
}

export default function FourierBinInspector(props: Props) {
  const [open, setOpen] = useState(Boolean(props.initialOpen));
  return (
    <section className="fourier-bin-inspector">
      <button type="button" aria-expanded={open} className="fb-toggle" onClick={() => setOpen(!open)}>
        {open ? 'Close Fourier bin inspector' : 'Inspect a Fourier bin'}
      </button>
      {open && <BinBody {...props} />}
    </section>
  );
}
