import { magnitude, type Complex } from './spectral.ts';
import { MAX_TRANSFORM, windowWeights, type FrequencyWindow } from './studio-frequency.ts';

export function windowedBinRecord(samples: number[], selected: FrequencyWindow) {
  const { weights, sum } = windowWeights(samples.length, selected);
  return { samples: samples.map((v, i) => v * weights[i]), sum };
}

const tau = 2 * Math.PI;

/** Reduce integer turns before evaluating the root of unity. Axis-aligned roots are exact. */
function binBasis(index: number, size: number, k: number): Complex {
  const quadrant = (4 * ((index * k) % size)) / size;
  if (Number.isInteger(quadrant)) {
    const re = [1, 0, -1, 0][quadrant];
    const im = [0, -1, 0, 1][quadrant];
    return { re, im };
  }
  const angle = -tau * (quadrant / 4);
  return { re: Math.cos(angle), im: Math.sin(angle) };
}

/** A direct, unnormalized DFT bin traced one acquired sample at a time.
 * Internal coordinates are divided by the record peak so the diagram and
 * one-sided amplitude remain meaningful when a raw coefficient overflows. */
export function projectFourierBin(windowed: readonly number[], size: number, k: number) {
  if (
    !Number.isSafeInteger(size) ||
    size < 1 ||
    size > MAX_TRANSFORM ||
    !windowed.length ||
    windowed.length > size
  )
    throw new Error('Use 1–16,384 transform points and an acquired record that fits that length.');
  if (!Number.isSafeInteger(k) || k < 0 || k >= size)
    throw new Error('Choose a bin inside the transform.');
  let peak = 0;
  for (const v of windowed) {
    if (!Number.isFinite(v)) throw new Error('Choose a record containing only finite samples.');
    peak = Math.max(peak, Math.abs(v));
  }
  const scale = peak || 1;
  const path: Complex[] = [{ re: 0, im: 0 }];
  const travel = [0];
  let extent = 0;
  let re = 0,
    im = 0,
    reError = 0,
    imError = 0;
  for (let m = 0; m < windowed.length; m++) {
    const basis = binBasis(m, size, k);
    const sample = windowed[m] / scale;
    const dr = sample * basis.re - reError,
      di = sample * basis.im - imError;
    const nextRe = re + dr,
      nextIm = im + di;
    reError = nextRe - re - dr;
    imError = nextIm - im - di;
    re = nextRe;
    im = nextIm;
    path.push({ re, im });
    travel.push(travel[m] + Math.abs(sample));
    extent = Math.max(extent, Math.abs(re), Math.abs(im));
  }
  function frame(count: number) {
    if (!Number.isInteger(count) || count < 0 || count > windowed.length)
      throw new Error('Choose an acquired sample on this path.');
    const tip = path[count],
      length = magnitude(tip);
    const phase = length > 32 * Number.EPSILON * travel[count] ? Math.atan2(tip.im, tip.re) : null;
    const index = Math.max(0, count - 1);
    const basis = binBasis(index, size, k);
    return {
      index,
      basis,
      sample: windowed[index],
      term: { re: basis.re * windowed[index], im: basis.im * windowed[index] },
      re: tip.re * scale,
      im: tip.im * scale,
      magnitude: length * scale,
      phase,
      alignment: travel[count] > 0 ? Math.min(1, length / travel[count]) : null,
    };
  }
  function oneSidedAmplitude(windowSum: number) {
    if (!Number.isFinite(windowSum) || windowSum <= 0 || k > Math.floor(size / 2))
      throw new Error(
        'A one-sided amplitude needs a positive window sum and a nonnegative-frequency bin.',
      );
    const factor = k === 0 || 2 * k === size ? 1 : 2;
    return (magnitude(path[windowed.length]) / windowSum) * factor * scale;
  }
  return { path, extent: extent || 1, scale, frame, oneSidedAmplitude };
}
