import type { Point } from '../signal-engine/types.ts';
import { makeGenerator } from '../signal-engine/generators.ts';
import { predictionNumber } from '../signal-engine/prediction-number.ts';
import { ctSeries, dft, dtft, grid, magnitude, sinc, spectralView } from '../transforms/spectral.ts';

export const practiceLessons = ['series', 'ctft', 'dtft', 'dft'] as const;
export type PracticeLesson = (typeof practiceLessons)[number];
export const isPracticeLesson = (lesson: string): lesson is PracticeLesson =>
  practiceLessons.some((id) => id === lesson);

type Trace = { label: string; points: Point[]; stems?: boolean };
type Chart = { title: string; xLabel: string; yLabel: string; series: Trace[] };
export type FourierProblem = {
  topic: string;
  given: string;
  question: string;
  unit: string;
  answer: number;
  choices?: string[];
  integer?: boolean;
  input: Chart;
  result: Chart;
  hint: string;
  working: string;
  explanation: string;
  mistakes: { value: number; feedback: string }[];
};

const tau = 2 * Math.PI;
const pick = (values: readonly number[], variant: number) => values[variant % values.length];
const fmt = (v: number) => Number(v.toPrecision(6)).toString().replace('-', '−');
const curve = (xs: number[], f: (x: number) => number): Point[] => xs.map((x) => ({ x, y: f(x) }));
const samples = (values: number[], start = 0) => values.map((y, i) => ({ x: start + i, y }));
const trace = (label: string, points: Point[], stems = false): Trace => ({ label, points, stems });
const chart = (title: string, xLabel: string, yLabel: string, ...series: Trace[]): Chart => ({
  title,
  xLabel,
  yLabel,
  series,
});
const ct = (points: Point[], label = 'x(t)') =>
  chart('Given waveform', 'Time t (s)', 'Amplitude', trace(label, points));
const sequence = (values: number[], start = 0) =>
  chart('Given sequence', 'Sample index n', 'Amplitude', trace('x[n]', samples(values, start), true));
function mistake(value: number, feedback: string) {
  return { value, feedback };
}

function seriesProblem(index: number): FourierProblem {
  const variant = Math.floor(index / 3),
    mode = index % 3;
  const T = pick([0.5, 2, 0.25, 0.8, 1.25], variant);
  const k = pick([3, 2, 4, 5], variant),
    amplitude = pick([2, 1.5, 3, 2.5, 4], variant);
  const duty = pick([0.25, 0.5, 0.75, 0.125], variant),
    level = pick([4, -2, 3, -4], variant);
  const tone = makeGenerator('cosine', 'ct', { amplitude, frequency: k / T, phase: 0 });
  const base = makeGenerator('cosine', 'ct', { amplitude: 0.5, frequency: 1 / T, phase: 0 });
  const pulse = makeGenerator('pulseTrain', 'ct', { amplitude: level, center: 0, period: T, duty });
  const input = mode === 2 ? pulse : (t: number) => base(t) + tone(t);
  const bins = ctSeries(input, T, Math.max(k, 6));
  const result = chart(
    'Two-sided Fourier-series lines',
    'Frequency f (Hz)',
    mode === 2 ? 'Real coefficient' : 'Coefficient magnitude',
    trace(
      mode === 2 ? 'Re(cₖ)' : '|cₖ|',
      bins.map((c) => ({ x: c.x / T, y: mode === 2 ? c.re : magnitude(c) })),
      true,
    ),
  );
  const source = ct(curve(grid(-T, T, 513), input));
  if (mode === 0)
    return {
      topic: 'Find a harmonic',
      given:
        'The fundamental period is ' +
        fmt(T) +
        ' s. A small fundamental and harmonic k = ' +
        k +
        ' make up this waveform.',
      question: 'At what positive frequency does harmonic ' + k + ' appear?',
      unit: 'Hz',
      answer: k / T,
      input: source,
      result,
      hint: 'Count how many cycles of the harmonic fit inside one fundamental period.',
      working: 'fₖ = k / T = ' + k + ' / ' + fmt(T) + ' = ' + fmt(k / T) + ' Hz',
      explanation:
        'The small fundamental sets the line spacing. The faster oscillation occupies the kth multiple of that spacing.',
      mistakes: [
        mistake(
          1 / T,
          'That is the spacing between adjacent harmonics. Use the requested harmonic index.',
        ),
        mistake(k * T, 'Frequency counts cycles per second. Divide the cycle count by the period.'),
      ],
    };
  if (mode === 1)
    return {
      topic: 'Split a real cosine into lines',
      given:
        'The cosine at harmonic ' +
        k +
        ' has peak amplitude ' +
        fmt(amplitude) +
        '. A separate fundamental has peak amplitude 0.5.',
      question: 'What is the magnitude of the complex coefficient c₊' + k + ' in the two-sided series?',
      unit: 'amplitude',
      answer: amplitude / 2,
      input: source,
      result,
      hint: 'Euler’s cosine identity uses a positive and a negative rotating exponential with equal weights.',
      working:
        'A cos(θ) = (A/2)eʲᶿ + (A/2)e⁻ʲᶿ, so |c₊' +
        k +
        '| = ' +
        fmt(amplitude) +
        ' / 2 = ' +
        fmt(amplitude / 2),
      explanation:
        'The two equal lines reconstruct the full cosine. The fundamental contributes at a different harmonic index.',
      mistakes: [
        mistake(
          amplitude,
          'That is the full cosine amplitude. Share it equally between the positive and negative harmonic.',
        ),
      ],
    };
  return {
    topic: 'Read the DC line',
    given:
      'Every ' +
      fmt(T) +
      ' s, this pulse train spends ' +
      fmt(100 * duty) +
      '% of its period at ' +
      fmt(level) +
      ' and the remaining time at zero.',
    question: 'What signed value does the DC coefficient c₀ have?',
    unit: 'amplitude',
    answer: level * duty,
    input: source,
    result,
    hint: 'The constant coefficient is the average over one period. Keep the sign of the pulse height.',
    working: 'c₀ = (1/T) ∫₀ᵀ x(t) dt = ' + fmt(level) + ' × ' + fmt(duty) + ' = ' + fmt(level * duty),
    explanation:
      'This constant is the offset of the reconstruction. The other harmonics add the alternating part.',
    mistakes: [
      mistake(
        level,
        'That is the pulse height. Weight it by the fraction of each period occupied by the pulse.',
      ),
    ],
  };
}

function rectangularTrace(width: number, height: number, center: number, range: number): Point[] {
  const a = center - width / 2,
    b = center + width / 2;
  return [
    { x: -range, y: 0 },
    { x: a, y: 0 },
    { x: a, y: height },
    { x: b, y: height },
    { x: b, y: 0 },
    { x: range, y: 0 },
  ];
}
function ctftProblem(index: number): FourierProblem {
  const variant = Math.floor(index / 3),
    mode = index % 3;
  const width = pick([0.5, 2, 0.8, 1.25, 0.25], variant);
  const height = mode === 0 ? pick([-2, 3, -1.5, 4], variant) : pick([1, 2, 0.75], variant);
  const probe = 1 / (2 * width),
    delay = pick([0.25, -0.25, 0.125, -0.375], variant) / probe;
  const shift = mode === 2 ? delay : 0,
    range = Math.max(1.6 * width, Math.abs(shift) + width);
  const source = ct(rectangularTrace(width, height, shift, range));
  const transform = (f: number) => height * width * sinc(width * f);
  const frequencies = grid(-3 / width, 3 / width, 385);
  const magChart = chart(
    'Transform of the pulse',
    'Frequency f (Hz)',
    mode === 0 ? 'Real transform (amplitude · s)' : 'Magnitude (amplitude · s)',
    trace(
      mode === 0 ? 'Re X(f)' : '|X(f)|',
      curve(frequencies, (f) => (mode === 0 ? transform(f) : Math.abs(transform(f)))),
    ),
    trace(
      mode === 0 ? 'DC' : 'First positive null',
      [{ x: mode === 0 ? 0 : 1 / width, y: mode === 0 ? transform(0) : 0 }],
      true,
    ),
  );
  const given = 'The rectangular pulse has width ' + fmt(width) + ' s and height ' + fmt(height) + '.';
  if (mode === 0)
    return {
      topic: 'Predict the zero-frequency value',
      given: given + ' It is centered at zero.',
      question: 'What is the signed real value of X(0)?',
      unit: 'amplitude · s',
      answer: transform(0),
      input: source,
      result: magChart,
      hint: 'At f = 0 the Fourier kernel equals one. Sum the signed area under the pulse.',
      working: 'X(0) = ∫ x(t) dt = ' + fmt(height) + ' × ' + fmt(width) + ' = ' + fmt(transform(0)),
      explanation:
        height < 0
          ? 'The pulse lies below zero, so its entire area contributes negatively at DC.'
          : 'The pulse lies above zero, so its entire area contributes positively at DC.',
      mistakes: [
        mistake(height, 'That is the pulse height. The integral also weights its duration.'),
        mistake(
          Math.abs(transform(0)),
          'This question asks for the signed real part. Check which side of zero contains the pulse.',
        ),
      ],
    };
  if (mode === 1)
    return {
      topic: 'Find a spectral zero',
      given: given + ' Use frequency f in cycles per second.',
      question: 'At what first positive frequency does its magnitude vanish?',
      unit: 'Hz',
      answer: 1 / width,
      input: source,
      result: magChart,
      hint: 'The first null occurs when one full turn of the Fourier kernel fits across the pulse width.',
      working: 'fW = 1, so f = 1 / ' + fmt(width) + ' = ' + fmt(1 / width) + ' Hz',
      explanation:
        'A wider pulse lets the kernel complete a full turn at a lower frequency. In angular frequency this same null is at 2π/W rad/s.',
      mistakes: [
        mistake(
          tau / width,
          'That is the angular frequency in radians per second. Convert to cycles per second.',
        ),
        mistake(
          0,
          'At DC, all parts of the pulse add with the same phase. Look for the first positive null.',
        ),
      ],
    };
  const delta = -360 * probe * delay;
  const phaseBand = grid(-0.85 / width, 0.85 / width, 129);
  return {
    topic: 'Read a delay from phase',
    given:
      'A positive rectangle of width ' +
      fmt(width) +
      ' s moves from zero to t₀ = ' +
      fmt(delay) +
      ' s. Probe f = ' +
      fmt(probe) +
      ' Hz inside its central lobe.',
    question:
      'What signed phase change does the time shift produce at the probe? Give the principal angle between −180° and +180°.',
    unit: 'degrees',
    answer: delta,
    input: chart(
      'Pulse before and after the time shift',
      'Time t (s)',
      'Amplitude',
      trace('Original', rectangularTrace(width, height, 0, range)),
      trace('Shifted', rectangularTrace(width, height, shift, range)),
    ),
    result: chart(
      'Phase across the central lobe',
      'Frequency f (Hz)',
      'Unwrapped phase (degrees)',
      trace(
        'Original',
        curve(phaseBand, () => 0),
      ),
      trace(
        'Shifted',
        curve(phaseBand, (f) => -360 * f * delay),
      ),
      trace('Probe', [{ x: probe, y: delta }], true),
    ),
    hint: 'A shift by t₀ multiplies the transform by exp(−j2πft₀). One turn is 360°.',
    working: 'Δφ = −360° f t₀ = −360° × ' + fmt(probe) + ' × (' + fmt(delay) + ') = ' + fmt(delta) + '°',
    explanation:
      'Multiplication by a unit-length complex exponential rotates each coefficient. The magnitude curve keeps its shape.',
    mistakes: [
      mistake(
        -delta,
        'The forward transform uses a negative exponential. Check the phase sign for the direction of this shift.',
      ),
      mistake(0, 'Magnitude is invariant to this shift. The phase records the shift.'),
      ...[delta - 360, delta + 360].map((angle) =>
        mistake(
          angle,
          'That angle differs by a full revolution. Wrap it into the principal range between −180° and +180°.',
        ),
      ),
    ],
  };
}

function dtftProblem(index: number): FourierProblem {
  const variant = Math.floor(index / 3),
    mode = index % 3;
  const lag = pick([2, 3, 4, 5], variant);
  const values =
    mode === 2
      ? Array.from({ length: lag + 1 }, (_, i) => (i === 0 || i === lag ? 1 : 0))
      : [
          pick([1, -2, 2, 3], variant),
          pick([2, 1, -1, 4], variant),
          pick(mode === 1 ? [3, 3, 2, -2] : [-1, 3, 2, -2], variant),
        ];
  const start = mode === 2 ? 0 : pick([-1, 2, -3, 0], variant);
  const at = mode === 0 ? 0 : Math.PI;
  const answer = mode === 2 ? 1 / lag : Math.round(dtft(values, start, [at])[0].re);
  const bins = dtft(values, start, grid(-Math.PI, Math.PI, 385));
  const result = chart(
    'DTFT over one period',
    'Normalized angular frequency ω/π',
    mode === 2 ? 'Magnitude' : 'Real part',
    trace(
      mode === 2 ? '|X(ω)|' : 'Re X(ω)',
      spectralView(bins, mode === 2 ? 'Magnitude' : 'Real').map((p) => ({ x: p.x / Math.PI, y: p.y })),
    ),
    trace('Probe', [{ x: mode === 2 ? 1 / lag : at / Math.PI, y: mode === 2 ? 0 : answer }], true),
  );
  const given =
    'The samples start at n = ' +
    start +
    ' and have values [' +
    values.map(fmt).join(', ') +
    ']. All other samples are zero.';
  const sum = values.reduce((s, v) => s + v, 0);
  if (mode === 0)
    return {
      topic: 'Add samples at DC',
      given,
      question: 'What is the real DTFT value at ω = 0?',
      unit: 'amplitude',
      answer,
      input: sequence(values, start),
      result,
      hint: 'At zero frequency every sample is multiplied by the same unit phasor.',
      working:
        'X(eʲ⁰) = Σₙ x[n] = ' +
        values.map((v) => (v < 0 ? '(' + fmt(v) + ')' : fmt(v))).join(' + ') +
        ' = ' +
        fmt(answer),
      explanation:
        'Moving the first index would leave DC unchanged. Every sample still contributes its signed value.',
      mistakes: [
        mistake(
          sum / values.length,
          'That is the sample mean. The forward DTFT uses an unnormalized sum.',
        ),
      ],
    };
  if (mode === 1)
    return {
      topic: 'Alternate signs at Nyquist',
      given,
      question: 'What is the real DTFT value at ω = π rad/sample?',
      unit: 'amplitude',
      answer,
      input: sequence(values, start),
      result,
      hint: 'At π the kernel is (−1)ⁿ. Multiply odd-indexed samples by −1 and even-indexed samples by +1.',
      working:
        'Re X(eʲπ) = Σₙ (−1)ⁿ x[n] = ' +
        values.map((v, i) => '(' + fmt(v * (Math.abs(start + i) % 2 ? -1 : 1)) + ')').join(' + ') +
        ' = ' +
        fmt(answer),
      explanation:
        'The alternating signs follow the labeled sample indices, including negative indices.',
      mistakes: [
        mistake(
          -answer,
          'Start the alternating signs at n = ' +
            fmt(start) +
            '. The first multiplier is ' +
            (Math.abs(start) % 2 ? '−1.' : '+1.'),
        ),
        mistake(sum, 'That is the DC sum. At π adjacent samples point in opposite directions.'),
      ],
    };
  return {
    topic: 'Find cancellation between two taps',
    given:
      'Two unit impulses are separated by ' +
      lag +
      ' sample intervals. One is at n = 0 and one at n = ' +
      lag +
      '.',
    question: 'At the first positive spectral null, what is ω/π?',
    unit: '× π rad/sample',
    answer,
    input: sequence(values),
    result,
    hint: 'The second tap rotates through an angle of ω times the tap separation. Cancellation starts when that angle reaches π.',
    working: 'ω × ' + lag + ' = π, so ω/π = 1/' + lag + ' ≈ ' + fmt(answer),
    explanation:
      'At the null two equal phasors point in opposite directions. More separation makes the phase difference grow faster with frequency.',
    mistakes: [
      mistake(
        1 / (2 * lag),
        'That value is in cycles per sample. Here the answer is measured as a multiple of π radians per sample.',
      ),
    ],
  };
}

function dftProblem(index: number): FourierProblem {
  const variant = Math.floor(index / 4),
    mode = index % 4;
  const n = pick([16, 32, 8], variant),
    rate = pick([32, 128, 48, 80], variant);
  const k = n === 8 ? 2 : pick([3, 5, 2], variant);
  const amp = pick([1, 2, 0.75], variant),
    factor = pick([2, 4], variant),
    size = mode === 1 ? n * factor : n;
  const freq = (k * rate) / n;
  const inputTone = (cycles: number) =>
    Array.from({ length: n }, (_, i) => amp * Math.cos((tau * cycles * i) / n));
  const vals = inputTone(k);
  const spectrum = (record: number[]) =>
    dft(record.concat(Array(size - n).fill(0))).map((c, j) => ({ x: j, y: magnitude(c) }));
  const input = sequence(vals);
  const result = chart(
    'Full DFT magnitude',
    'Bin index k',
    'Unnormalized magnitude',
    trace('|X[k]|', spectrum(vals), true),
  );
  const given =
    'Acquire ' +
    n +
    ' samples of a ' +
    fmt(freq) +
    ' Hz real cosine at ' +
    rate +
    ' samples/s. Use a rectangular window.';
  if (mode === 0)
    return {
      topic: 'Locate a DFT bin',
      given,
      question:
        'For an unpadded transform, which bin below Nyquist contains the positive-frequency line?',
      unit: 'bin',
      integer: true,
      answer: k,
      input,
      result,
      hint: 'Each unpadded bin spans fₛ/N Hz. Count how many bin spacings reach the tone.',
      working:
        'Δf = ' +
        rate +
        '/' +
        n +
        ' = ' +
        fmt(rate / n) +
        ' Hz, so k = ' +
        fmt(freq) +
        ' / ' +
        fmt(rate / n) +
        ' = ' +
        k,
      explanation:
        'An integer number of cycles fits in the record. The matching bin accumulates those cycles coherently.',
      mistakes: [
        mistake(
          n - k,
          'That is the negative-frequency partner in the upper half of the DFT. Use the positive-frequency bin.',
        ),
        mistake(freq, 'That is the tone frequency in Hz. Divide by the bin spacing to find the index.'),
      ],
    };
  if (mode === 1)
    return {
      topic: 'Predict the padded grid',
      given: given + ' Append zeros to form a ' + size + '-point DFT.',
      question: 'What is the frequency spacing between adjacent padded bins?',
      unit: 'Hz',
      answer: rate / size,
      input,
      result: chart(
        'Same record on two frequency grids',
        'Frequency f (Hz)',
        'Unnormalized magnitude',
        trace(
          'Original bins',
          dft(vals)
            .slice(0, n / 2 + 1)
            .map((c, j) => ({ x: (j * rate) / n, y: magnitude(c) })),
          true,
        ),
        trace(
          'Padded bins',
          spectrum(vals)
            .slice(0, size / 2 + 1)
            .map((p) => ({ x: (p.x * rate) / size, y: p.y })),
          true,
        ),
      ),
      hint: 'A full DFT grid covers fₛ Hz. Divide that span by the transform length including its appended zeros.',
      working: 'Δf = fₛ / M = ' + rate + ' / ' + size + ' = ' + fmt(rate / size) + ' Hz',
      explanation:
        'Padding evaluates the same finite-record spectrum at frequencies between the original bins. The acquired observation time remains ' +
        fmt(n / rate) +
        ' s.',
      mistakes: [
        mistake(
          rate / n,
          'That is the spacing before padding. Use the full transform length for the padded grid.',
        ),
      ],
    };
  if (mode === 2)
    return {
      topic: 'Locate the conjugate partner',
      given:
        'A real ' +
        n +
        '-sample record has a spectral line at bin ' +
        k +
        '. The DFT indices run from 0 to ' +
        (n - 1) +
        '.',
      question: 'Which other bin carries the conjugate line?',
      unit: 'bin',
      integer: true,
      answer: n - k,
      input,
      result,
      hint: 'Reflect k about zero and wrap the negative bin back onto the N-point grid.',
      working: 'k′ = (−' + k + ') mod ' + n + ' = ' + n + ' − ' + k + ' = ' + (n - k),
      explanation:
        'Real samples give conjugate-symmetric coefficients. Their magnitudes are equal, and their phases have opposite signs.',
      mistakes: [
        mistake(
          -k,
          'That signed index represents the right frequency. Wrap it onto the displayed 0 through N−1 grid.',
        ),
      ],
    };
  const swapped = variant % 2 === 1;
  const aCycles = swapped ? k + 0.5 : k,
    bCycles = swapped ? k : k + 0.5;
  const a = inputTone(aCycles),
    b = inputTone(bCycles);
  return {
    topic: 'Recognize spectral leakage',
    given:
      'Record A contains ' +
      fmt(aCycles) +
      ' cosine cycles in ' +
      n +
      ' samples. Record B contains ' +
      fmt(bCycles) +
      ' cycles in the same interval. Both use rectangular windows and an unpadded DFT.',
    question: 'Which record spreads energy beyond a single conjugate pair of bins?',
    unit: '',
    choices: ['Record A', 'Record B', 'Both records equally'],
    answer: swapped ? 0 : 1,
    input: chart(
      'Two captured tones',
      'Sample index n',
      'Amplitude',
      trace('Record A', samples(a), true),
      trace('Record B', samples(b), true),
    ),
    result: chart(
      'Coherent and off-bin DFTs',
      'Bin index k',
      'Unnormalized magnitude',
      trace('Record A', spectrum(a), true),
      trace('Record B', spectrum(b), true),
    ),
    hint: 'The DFT basis contains integer cycle counts across the record. Check each tone against that grid.',
    working:
      fmt(k + 0.5) +
      ' cycles falls halfway between the ' +
      k +
      '-cycle and ' +
      (k + 1) +
      '-cycle basis functions.',
    explanation:
      'The off-bin tone projects onto multiple DFT bins. The integer-cycle tone concentrates in its positive and negative frequency pair.',
    mistakes: [],
  };
}

export function fourierProblem(lesson: PracticeLesson, index: number): FourierProblem {
  if (!Number.isSafeInteger(index) || index < 0)
    throw new Error('A practice index must be a nonnegative integer.');
  return { series: seriesProblem, ctft: ctftProblem, dtft: dtftProblem, dft: dftProblem }[lesson](index);
}

export function practiceNumber(text: string): number | undefined {
  const parts = text.trim().split('/');
  if (parts.length === 1) return predictionNumber(parts[0]);
  if (parts.length !== 2) return undefined;
  const numerator = predictionNumber(parts[0]),
    denominator = predictionNumber(parts[1]);
  if (numerator === undefined || denominator === undefined || denominator === 0) return undefined;
  const value = numerator / denominator;
  return Number.isFinite(value) ? value : undefined;
}
export type Grading = { kind: 'invalid' | 'wrong' | 'correct'; message: string };
export function gradeFourier(problem: FourierProblem, text: string): Grading {
  const value = practiceNumber(text);
  if (
    value === undefined ||
    (problem.choices && (!Number.isInteger(value) || value < 0 || value >= problem.choices.length)) ||
    (problem.integer && !Number.isInteger(value))
  )
    return {
      kind: 'invalid',
      message: problem.choices
        ? 'Select a record first.'
        : problem.integer
          ? 'Enter a whole-number bin index.'
          : 'Enter a finite number or a simple fraction such as 1/3.',
    };
  const tol =
    problem.integer || problem.choices
      ? 0
      : Math.max(1e-7, 0.005 * Math.abs(problem.answer)) +
        4 * Number.EPSILON * Math.max(1, Math.abs(problem.answer));
  if (Math.abs(value - problem.answer) <= tol) return { kind: 'correct', message: 'Correct.' };
  const matching = problem.mistakes.find(
    (m) => Math.abs(m.value - value) <= Math.max(1e-7, 0.005 * Math.abs(m.value)),
  );
  return { kind: 'wrong', message: matching?.feedback ?? problem.hint };
}

export type PracticeRun = {
  index: number;
  independent: number;
  status: 'open' | 'solved' | 'revealed';
  attempts: number;
  hint: boolean;
  guess: string;
};

export function newPracticeRun(): PracticeRun {
  return { index: 0, independent: 0, status: 'open', attempts: 0, hint: false, guess: '' };
}
export function readPracticeRun(raw: string | null): PracticeRun {
  if (!raw) return newPracticeRun();
  try {
    const s = JSON.parse(raw);
    if (
      s &&
      ['open', 'solved', 'revealed'].includes(s.status) &&
      typeof s.hint === 'boolean' &&
      typeof s.guess === 'string' &&
      s.guess.length <= 80 &&
      Number.isSafeInteger(s.index) &&
      s.index >= 0 &&
      s.index < 1e8 &&
      Number.isSafeInteger(s.attempts) &&
      s.attempts >= 0 &&
      Number.isSafeInteger(s.independent) &&
      s.independent >= 0 &&
      s.independent <= s.index + (s.status === 'solved' ? 1 : 0)
    ) {
      return {
        index: s.index,
        independent: s.independent,
        status: s.status,
        attempts: s.attempts,
        hint: s.hint,
        guess: s.guess,
      };
    }
  } catch {
    /* A new session also works when browser storage is unavailable or malformed. */
  }
  return newPracticeRun();
}
export function submitFourier(run: PracticeRun, grade: Grading): PracticeRun {
  if (run.status !== 'open' || grade.kind === 'invalid') return run;
  const correct = grade.kind === 'correct';
  return {
    ...run,
    attempts: run.attempts + 1,
    status: correct ? 'solved' : 'open',
    independent: run.independent + Number(correct && !run.hint && run.attempts === 0),
  };
}
export function nextFourier(run: PracticeRun): PracticeRun {
  return run.status === 'open'
    ? run
    : { ...newPracticeRun(), index: run.index + 1, independent: run.independent };
}
