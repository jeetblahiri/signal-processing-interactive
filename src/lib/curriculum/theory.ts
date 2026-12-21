import { lessons } from './lessons.ts';

/** A displayed relation. `expr` uses Unicode mathematics so it renders without a math library. */
export type Equation = { expr: string; label: string; note?: string };
/** A follow-up question with an explanation for every option. */
export type DeeperQuestion = {
  prompt: string;
  options: [string, string, string];
  correct: number;
  explain: [string, string, string];
};
export type LessonTheory = {
  /** Approximate time to read, explore and answer, in minutes. */
  minutes: number;
  /** The intuition in plain words, before any symbols. */
  bigIdea: string;
  concepts: { title: string; body: string }[];
  equations: Equation[];
  /** Guided actions that use the lesson's own experiment controls. */
  steps: string[];
  pitfalls: string[];
  applications: string[];
  takeaways: string[];
  /**
   * Feedback for each knowledge-check option. The entry at the correct index is unused
   * (the lesson rationale is shown instead), so a wrong answer receives a hint without the answer.
   */
  checkHints: [string, string, string];
  deeper: DeeperQuestion[];
};

export const theory: Record<string, LessonTheory> = {
  fundamentals: {
    minutes: 6,
    bigIdea:
      'A sinusoid is the shadow of a point moving around a circle at a steady speed. Amplitude is the radius of the circle, frequency is the number of laps per second, and phase is where the point starts. Every later lesson either builds signals out of these three numbers or measures signals against them.',
    concepts: [
      {
        title: 'Period and frequency',
        body: 'Frequency f counts cycles per second (hertz). The period T = 1/f is the time between matching points on consecutive cycles. Doubling f halves T, so twice as many peaks fit in the same window.',
      },
      {
        title: 'Phase is a time offset in disguise',
        body: 'A phase φ in radians slides the whole waveform earlier by φ/(2πf) seconds. Because the slide depends on f, the same 90° moves a 1 Hz wave by 0.25 s but a 4 Hz wave by only 62.5 ms. Sine and cosine differ only by a quarter cycle: sin(θ + π/2) = cos θ.',
      },
      {
        title: 'Amplitude and power',
        body: 'Amplitude A scales every value, so the peaks sit at ±A. Averaged over a cycle, the square of a sinusoid is A²/2, so its RMS value is A/√2 ≈ 0.707·A. That is why a unit sine reads RMS 0.707 in the Studio.',
      },
    ],
    equations: [
      { expr: 'x(t) = [[amplitude:A]] sin(2π[[period:f]]t + [[phase:φ]])', label: 'General sinusoid', note: '[[amplitude:A]] amplitude · [[period:f]] frequency (Hz) · [[phase:φ]] phase (rad)' },
      { expr: '[[period:T = 1/f]],   ω = 2πf', label: 'Period and angular frequency', note: 'ω is measured in rad/s' },
      { expr: '[[phase:Δt = φ / (2πf)]]', label: 'Time slide produced by phase', note: 'Positive φ moves the waveform earlier (left)' },
      { expr: 'P = A²/2,   [[rms:x_rms = A/√2]]', label: 'Average power and RMS' },
    ],
    steps: [
      'Set Frequency to 2 Hz. Count the peaks between t = 0 and t = 1 s and confirm they are 0.5 s apart.',
      'Raise Amplitude toward its maximum. The peaks grow taller, but their spacing does not change.',
      'Drag Phase to 90°. Watch the first peak slide to t = 0, then switch Generator to Cosine at 0° and compare.',
      'Click the plot near t = 0 to pin a reading, and check that it equals A·sin(φ).',
    ],
    pitfalls: [
      'Confusing f with ω. sin(2t) has ω = 2 rad/s, so f = 1/π ≈ 0.318 Hz, not 2 Hz.',
      'Treating phase as a fixed delay. The delay is φ/(2πf), so the same angle moves a fast wave less than a slow one.',
    ],
    applications: [
      'Mains electricity is a 50 or 60 Hz sinusoid. The quoted 230 V or 120 V is its RMS value, not its peak.',
      'Musical pitch is frequency. A4 is 440 Hz, and every octave doubles the frequency.',
    ],
    takeaways: [
      'A sets the height, f sets how often the shape repeats, and φ sets where it starts.',
      'T = 1/f, and a phase φ slides the wave by φ/(2πf) seconds.',
      'A sinusoid has RMS A/√2 and average power A²/2.',
    ],
    checkHints: [
      'Four is the number of cycles in each second. The question asks how long one cycle lasts, so invert it.',
      '',
      '2π appears inside the angle 2πft, but a period is measured in seconds and depends on f.',
    ],
    deeper: [
      {
        prompt: 'What is the RMS value of x(t) = 2 cos(2π·5t)?',
        options: ['2', '√2 ≈ 1.414', '1'],
        correct: 1,
        explain: [
          '2 is the peak amplitude. RMS is the square root of the mean of the squared signal.',
          'Correct. RMS = A/√2 = 2/√2 = √2.',
          '1 would be the RMS of a sinusoid with amplitude √2.',
        ],
      },
      {
        prompt: 'A 2 Hz sine receives a phase of +90°. How far, and in which direction, does the waveform move?',
        options: ['0.125 s earlier (left)', '0.25 s later (right)', '90 s later'],
        correct: 0,
        explain: [
          'Correct. Δt = (π/2)/(2π·2) = 0.125 s, and a positive phase advances the waveform.',
          'A positive phase advances the waveform, and its size is (π/2)/(2π·2) = 0.125 s.',
          'Phase is an angle. Convert it to time through the frequency: φ/(2πf).',
        ],
      },
    ],
  },
  representations: {
    minutes: 7,
    bigIdea:
      'A continuous-time signal is like a film with infinitely many frames. A discrete-time signal is a numbered list of snapshots. A sequence has no value between its snapshots, and because it lives only on integers, its frequency wraps around like the hands of a clock.',
    concepts: [
      {
        title: 'Indices, not seconds',
        body: 'x[n] is defined only for integer n. When a sequence comes from sampling, x[n] = x(nTₛ), and the sampling period Tₛ links each index to a time. Without that link, n is simply a count.',
      },
      {
        title: 'Discrete frequency lives on a circle',
        body: 'In x[n] = cos(2πf₀n), f₀ is measured in cycles per sample. Adding 1 to f₀ adds a whole turn per sample, which is invisible at integer n, so the sequence is unchanged. Distinct real oscillations need only 0 ≤ f₀ ≤ 0.5. At 0.5 cycles/sample the sequence alternates +1, −1, which is the fastest a sequence can oscillate.',
      },
      {
        title: 'Periodicity is stricter',
        body: 'Every CT sinusoid is periodic. A DT sinusoid repeats only when f₀ is a ratio of integers k/N, and its period is the smallest N for which f₀·N is an integer. cos(n) has f₀ = 1/(2π) and never repeats exactly.',
      },
    ],
    equations: [
      { expr: 'x[n] = A sin(2πf₀n + φ),  n ∈ ℤ', label: 'Discrete sinusoid', note: 'f₀ in cycles per sample' },
      { expr: 'x[n] = x(nTₛ)', label: 'Link to sampling', note: 'Tₛ is the sampling period' },
      { expr: 'cos(2π(f₀ + k)n) = cos(2πf₀n)', label: 'Frequency wrap', note: 'for every integer k' },
      { expr: 'N = min{ N > 0 : f₀N ∈ ℤ }', label: 'Fundamental period' },
    ],
    steps: [
      'Set Time domain to Discrete time. The horizontal axis becomes integer indices and the curve becomes stems.',
      'Set Frequency to 0.25 cycles/sample. Predict x[0] to x[3] for a sine, then pin each stem to check.',
      'Raise Frequency to 0.5 cycles/sample with Cosine selected. The stems alternate sign at the fastest possible rate.',
      'Keep 0.5 cycles/sample and switch to Sine. Every sample is zero. Explain why: sin(πn) = 0 for every integer n.',
    ],
    pitfalls: [
      'Reading values between stems. A sequence has no value at n = 1.5. Lines drawn between stems are an interpretation, not data.',
      'Assuming a larger f₀ always oscillates faster. Above 0.5 cycles/sample, frequencies wrap and the sequence looks slower again.',
    ],
    applications: [
      'CD audio stores 44,100 samples per second, and each one is a value x[n].',
      'Daily closing prices and monthly rainfall totals are naturally discrete-time signals.',
    ],
    takeaways: [
      'CT signals are functions of real t. DT signals are sequences indexed by integer n.',
      'DT frequency is measured in cycles per sample, and it is only unique within a range of width 1.',
      'A DT sinusoid repeats only when its frequency is a ratio of integers.',
    ],
    checkHints: [
      'That describes a continuous-time signal. What kind of number is the index of a sequence?',
      'The markers are the data. Nothing is defined between them.',
      '',
    ],
    deeper: [
      {
        prompt: 'Which frequency produces exactly the same sequence as cos(2π·0.1n)?',
        options: ['0.2 cycles/sample', '1.1 cycles/sample', '0.05 cycles/sample'],
        correct: 1,
        explain: [
          'Doubling the frequency doubles the turn per sample, which gives a different sequence.',
          'Correct. 1.1 = 0.1 + 1 adds one extra full turn per sample, and that is invisible at integer n.',
          'Halving the frequency gives a different sequence.',
        ],
      },
      {
        prompt: 'What is the fundamental period of x[n] = cos(2π·(3/8)·n)?',
        options: ['8 samples', '3 samples', '8/3 samples'],
        correct: 0,
        explain: [
          'Correct. (3/8)·N must be an integer, and the smallest such N is 8. That covers three full turns.',
          'After 3 samples the angle has advanced 9/8 of a turn, which is not a whole number of turns.',
          'A sequence can only have an integer period.',
        ],
      },
    ],
  },
  complex: {
    minutes: 8,
    bigIdea:
      'A complex exponential is a point spinning around a circle. Its real part traces a cosine and its imaginary part traces a sine, the two shadows of one rotation. If you work with the spinning point instead of its shadows, trigonometry turns into multiplication.',
    concepts: [
      {
        title: 'Euler’s identity',
        body: 'e^{jθ} = cos θ + j sin θ places a point of unit length at angle θ. With θ = 2πft the point turns f times per second, counterclockwise when f is positive.',
      },
      {
        title: 'Phasors',
        body: 'In A·e^{jφ}·e^{j2πft}, the fixed complex number A·e^{jφ} (the phasor) stores the amplitude and phase, and the rotating factor stores the frequency. Delaying the signal, or passing it through an LTI system, multiplies the phasor by one more complex number.',
      },
      {
        title: 'Negative frequency is real',
        body: 'cos(2πft) = ½e^{j2πft} + ½e^{−j2πft}. A real cosine is two phasors turning in opposite directions, and their imaginary parts cancel. That is why the spectrum of a real signal is symmetric about zero frequency.',
      },
    ],
    equations: [
      { expr: 'e^{jθ} = cos θ + j sin θ', label: 'Euler’s identity' },
      { expr: 'x(t) = A·e^{j(2πft + φ)}', label: 'Complex sinusoid', note: '|x(t)| = A at every instant' },
      { expr: 'cos θ = (e^{jθ} + e^{−jθ}) / 2', label: 'Cosine from two phasors' },
      { expr: 'sin θ = (e^{jθ} − e^{−jθ}) / 2j', label: 'Sine from two phasors' },
    ],
    steps: [
      'Drag the Time cursor. The horizontal coordinate of the point follows the cosine and its vertical coordinate follows the sine.',
      'Set Phase to 90°. At the starting time, which projection is zero and which is at its peak?',
      'Set Phase to 180° and vary Amplitude. The point slides along the negative real axis, and its distance from the origin is the amplitude.',
      'Play the cursor sweep and count how many laps the point completes each second.',
    ],
    pitfalls: [
      'Treating j as a label. Multiplying by j rotates a phasor by 90°, and multiplying by e^{jφ} rotates it by φ.',
      'Dismissing negative frequencies as unphysical. They are the clockwise partners that make a signal real.',
    ],
    applications: [
      'Power engineers analyse AC circuits with phasors, which turns differential equations into algebra.',
      'Radios and Wi-Fi chips carry signals as I (real) and Q (imaginary) components of a complex baseband.',
    ],
    takeaways: [
      'e^{jθ} is a unit point at angle θ, and its projections are cos θ and sin θ.',
      'A phasor A·e^{jφ} stores amplitude and phase. Frequency is how fast it spins.',
      'A real sinusoid is a pair of conjugate phasors at +f and −f.',
    ],
    checkHints: [
      '',
      'The magnitude of e^{jθ} is 1 for every θ.',
      'The real part is the horizontal projection, which is cos θ.',
    ],
    deeper: [
      {
        prompt: 'What does multiplying a phasor by j do?',
        options: ['Rotates it by +90°', 'Doubles its length', 'Reflects it across the real axis'],
        correct: 0,
        explain: [
          'Correct. j = e^{jπ/2}, so multiplying adds 90° to the angle and keeps the length.',
          '|j| = 1, so the length is unchanged.',
          'Reflection across the real axis is complex conjugation, not multiplication by j.',
        ],
      },
      {
        prompt: 'Which complex exponential frequencies does cos(2π·3t) contain?',
        options: ['+3 Hz only', '+3 Hz and −3 Hz, each with weight ½', '0 Hz and 3 Hz'],
        correct: 1,
        explain: [
          'A lone +3 Hz exponential has an imaginary part. A real cosine also needs its mirror image.',
          'Correct. cos θ = ½e^{jθ} + ½e^{−jθ}.',
          'A pure cosine has no DC component.',
        ],
      },
    ],
  },
  transformations: {
    minutes: 10,
    bigIdea:
      'Every time operation edits the clock that the signal reads from. To find where a feature lands, ask which value of t makes the argument equal the feature’s original position. Work from the argument rather than the operation’s name, and the order of operations stops being confusing.',
    concepts: [
      {
        title: 'Read the argument',
        body: 'In y(t) = x(at + b), the output at time t shows the input value at time at + b. A feature of x at t₀ therefore appears in y where at + b = t₀, that is, at t = (t₀ − b)/a.',
      },
      {
        title: 'Order matters',
        body: 'Delay, then reverse: x(t − d) becomes x(−t − d), and a feature at t₀ lands at −t₀ − d. Reverse, then delay: x(−t) becomes x(−(t − d)) = x(d − t), and the feature lands at d − t₀. Each new operation substitutes into the whole expression built so far.',
      },
      {
        title: 'Amplitude operations also have an order',
        body: 'Gain and offset change values vertically and commute with time operations. They do not commute with each other: A·(x + B) ≠ A·x + B.',
      },
      {
        title: 'Discrete scaling removes or inserts samples',
        body: 'x[2n] keeps every other sample (decimation), so information can be lost. Zero insertion x[n/L] spreads the samples apart with zeros between them. Nothing is lost, but nothing is filled in either.',
      },
    ],
    equations: [
      { expr: 'y(t) = x(t − d)', label: 'Delay', note: 'd > 0 moves features later (right)' },
      { expr: 'y(t) = x(−t)', label: 'Reversal', note: 'mirror about t = 0' },
      { expr: 'y(t) = x(at)', label: 'Time scaling', note: '|a| > 1 compresses; t₀ moves to t₀/a' },
      { expr: 'y(t) = A·x(at + b) + B', label: 'General affine form', note: 'a feature at t₀ lands at (t₀ − b)/a' },
    ],
    steps: [
      'Keep Delay, then reverse with Delay = 0.5 s. Step to stage 2 and predict where the triangle’s peak sits.',
      'Choose Predict, pick the waveform you expect for stage 3, and select Check prediction.',
      'Switch Operation order to Reverse, then delay. Predict the final peak position before revealing it.',
      'Change Transformation preset to Signed time scaling, then switch Time domain to Discrete time to see which samples decimation keeps.',
    ],
    pitfalls: [
      'Shifting the wrong way. x(t − 2) moves the signal right (later), not left.',
      'Applying the second operation to t alone. Reversing x(t − d) gives x(−t − d), not x(−t + d).',
    ],
    applications: [
      'Echo and reverb effects add delayed copies x(t − d) of a sound.',
      'Fast-forward playback is time compression x(at) with a > 1, and it also raises the pitch.',
    ],
    takeaways: [
      'Locate a feature by solving argument = original position.',
      'Each new operation substitutes into the entire previous expression, so order matters.',
      'Discrete decimation can discard samples, and zero insertion cannot bring them back.',
    ],
    checkHints: [
      'Compression by 2 pulls features toward zero, not away from it. Solve 2t = 1.',
      '',
      'Nothing here reverses time: the scale factor 2 is positive.',
    ],
    deeper: [
      {
        prompt: 'A peak at t = 1 passes through y(t) = x(−t + 3). Where does it land?',
        options: ['t = 2', 't = −2', 't = 4'],
        correct: 0,
        explain: [
          'Correct. −t + 3 = 1 gives t = 2.',
          'Solve −t + 3 = 1. The sign of t flips, but the +3 still counts.',
          'That would be x(t − 3), a pure delay with no reversal.',
        ],
      },
      {
        prompt: 'x[n] = [1, 2, 3, 4] starts at n = 0. Which values remain in y[n] = x[2n] for n ≥ 0?',
        options: ['1 and 3', '2 and 4', '1, 2, 3, 4 with zeros between them'],
        correct: 0,
        explain: [
          'Correct. y[0] = x[0] = 1 and y[1] = x[2] = 3. The samples at odd indices are discarded.',
          'y[1] = x[2] = 3. The odd-indexed samples of x are the ones dropped.',
          'That describes zero insertion x[n/2], the opposite operation.',
        ],
      },
    ],
  },
  classification: {
    minutes: 9,
    bigIdea:
      'Any signal splits in exactly one way into a mirror-symmetric part and an antisymmetric part, and the two always add back to the original. Energy and power answer a different question: how much the signal carries. A finite window can only report what it saw.',
    concepts: [
      {
        title: 'Even and odd parts',
        body: 'xₑ(t) = [x(t) + x(−t)]/2 is symmetric about t = 0. xₒ(t) = [x(t) − x(−t)]/2 is antisymmetric and always zero at t = 0. Their sum is exactly x(t). A pulse centred away from zero needs both parts.',
      },
      {
        title: 'Energy signals and power signals',
        body: 'Energy is E = ∫|x|² dt. A pulse has finite energy and zero average power. A sinusoid has infinite energy but a finite average power P. Some signals, such as a ramp, have neither.',
      },
      {
        title: 'A finite window is evidence, not proof',
        body: 'The Studio measures over the displayed interval. For a power signal, window energy grows with the window. For an energy signal, the window’s mean power falls as the window widens. Anything outside the window is invisible.',
      },
    ],
    equations: [
      { expr: 'xₑ(t) = [x(t) + x(−t)] / 2', label: 'Even part' },
      { expr: 'xₒ(t) = [x(t) − x(−t)] / 2', label: 'Odd part', note: 'x(t) = xₑ(t) + xₒ(t)' },
      { expr: 'E = ∫|x(t)|² dt,   E = Σ|x[n]|²', label: 'Energy (CT, DT)' },
      { expr: 'P = lim (1/2T) ∫₋ₜᵀ |x(t)|² dt', label: 'Average power', note: 'limit as T → ∞' },
    ],
    steps: [
      'Step through the chain to the even part. Pin a point at some t and at −t, and confirm the values match.',
      'Check the odd part at the same pair of points. The values are negatives of each other, and zero at t = 0.',
      'Move Pulse center toward 0. The odd part shrinks and disappears once the pulse is symmetric.',
      'Switch Classification view to Measurements and widen the window. The energy stays fixed while the mean power falls.',
    ],
    pitfalls: [
      'Expecting an odd signal to look irregular. sin(t) is perfectly smooth, and it is odd.',
      'Concluding that a signal is zero everywhere because one window shows zero energy.',
    ],
    applications: [
      'Symmetry halves the work in Fourier analysis. A real, even signal has a purely real spectrum.',
      'Radar and communication link budgets distinguish energy per pulse from average transmitted power.',
    ],
    takeaways: [
      'Every signal is uniquely the sum of an even part and an odd part.',
      'Energy signals have finite E and zero power. Power signals have finite P and infinite E.',
      'A finite-window measurement describes the window, not the whole signal.',
    ],
    checkHints: [
      'The window covers only part of the time axis. Could the signal be nonzero somewhere else?',
      'Energy says nothing about repetition. A zero window is consistent with many different signals.',
      '',
    ],
    deeper: [
      {
        prompt: 'What is the value of the odd part of any signal at t = 0?',
        options: ['Always zero', 'Equal to x(0)', 'Equal to x(0)/2'],
        correct: 0,
        explain: [
          'Correct. xₒ(0) = [x(0) − x(0)]/2 = 0.',
          'x(0) belongs entirely to the even part.',
          'The even part carries all of x(0). The odd part cancels at the origin.',
        ],
      },
      {
        prompt: 'A unit-amplitude sinusoid is observed over longer and longer windows. What happens?',
        options: [
          'Energy grows; mean power stays near 0.5',
          'Energy stays fixed; mean power falls',
          'Energy stays at zero',
        ],
        correct: 0,
        explain: [
          'Correct. It is a power signal. Energy accumulates in proportion to the window while P approaches A²/2 = 0.5.',
          'That pattern describes a finite-energy pulse.',
          'Every cycle contributes positive energy.',
        ],
      },
    ],
  },
  systems: {
    minutes: 10,
    bigIdea:
      'A system is a rule that turns an input signal into an output signal. Properties such as linearity and time invariance are promises about every possible input. No number of examples can prove such a promise, but a single failing example disproves it.',
    concepts: [
      {
        title: 'Linearity means superposition',
        body: 'T{a·x + b·z} = a·T{x} + b·T{z} for every pair of inputs and every pair of constants. Combining then processing must equal processing then combining. A system that adds a constant, such as y = x + 1, fails because T{0} must be 0.',
      },
      {
        title: 'Time invariance',
        body: 'Delaying the input only delays the output: if x[n] produces y[n], then x[n − k] produces y[n − k]. A system whose coefficients depend on n, such as y = n·x[n], breaks this.',
      },
      {
        title: 'Causality, memory, stability, invertibility',
        body: 'Causal: the output depends only on present and past inputs. Memoryless: it depends only on the present input. BIBO stable: every bounded input gives a bounded output. Invertible: different inputs always give different outputs.',
      },
      {
        title: 'Why LTI matters',
        body: 'If a system is both linear and time invariant, its response to a single impulse, h[n], determines its response to every input through convolution. That is the bridge to the next two lessons.',
      },
    ],
    equations: [
      { expr: 'T{a·x₁ + b·x₂} = a·T{x₁} + b·T{x₂}', label: 'Linearity (superposition)' },
      { expr: 'x[n − k] ↦ y[n − k]', label: 'Time invariance', note: 'for every shift k' },
      { expr: '|x[n]| ≤ M  ⇒  |y[n]| ≤ M′', label: 'BIBO stability' },
      { expr: 'y[n] depends on x[m] only for m ≤ n', label: 'Causality' },
    ],
    steps: [
      'Choose System: Square · x[n]² with Property: Linearity, and find where the two test paths disagree.',
      'Lower Coefficient b to 0. Can you make the square system look linear for this input? Raise b again to break it.',
      'Switch System to Time multiplier · n x[n] and Property to Time invariance. Explain why a shifted input does not give a shifted output.',
      'Test Advance · x[n+1] for Causality and Average for Memory.',
    ],
    pitfalls: [
      'Testing linearity with one input pair, or one amplitude, and declaring success.',
      'Calling y = 2x + 1 linear because its graph is a straight line. It is affine: T{0} = 1 ≠ 0.',
    ],
    applications: [
      'Audio equalisers, room acoustics and most filters are modelled as LTI systems.',
      'Clipping amplifiers and squaring power detectors are deliberately nonlinear.',
    ],
    takeaways: [
      'A property must hold for all inputs, so one counterexample disproves it.',
      'Linearity is superposition. Time invariance means a shifted input gives a shifted output.',
      'An LTI system is completely described by its impulse response.',
    ],
    checkHints: [
      '',
      'A property that must hold for every input fails as soon as it fails for one input.',
      'Infinitely many cases would be needed to prove the property, not to disprove it.',
    ],
    deeper: [
      {
        prompt: 'Is y[n] = x[n] + 1 linear?',
        options: ['No: a zero input gives a nonzero output', 'Yes: it is a straight line', 'Only for positive inputs'],
        correct: 0,
        explain: [
          'Correct. Setting a = b = 0 in the superposition test requires T{0} = 0.',
          'A straight line with an offset is affine, not linear.',
          'Superposition must hold for every input.',
        ],
      },
      {
        prompt: 'Which system is time invariant but not causal?',
        options: ['y[n] = x[n + 1]', 'y[n] = n·x[n]', 'y[n] = x[n]²'],
        correct: 0,
        explain: [
          'Correct. Its rule does not change with n, but it needs a future input sample.',
          'This one is causal but time varying, because its gain depends on n.',
          'This one is causal and time invariant, but nonlinear.',
        ],
      },
    ],
  },
  'convolution-ct': {
    minutes: 12,
    bigIdea:
      'An LTI system’s output is a pile of echoes. Every past input value launches a scaled copy of the impulse response, and convolution adds all of those copies at once. Flip-and-slide is a way to compute how much each past input contributes at the present moment.',
    concepts: [
      {
        title: 'From impulses to convolution',
        body: 'Write x(t) as a continuum of scaled, shifted impulses x(τ)·δ(t − τ). Linearity and time invariance send each one to x(τ)·h(t − τ). Adding (integrating) all of them gives y(t).',
      },
      {
        title: 'Flip, slide, multiply, integrate',
        body: 'To find y at one time t, flip h to get h(−τ), slide it to h(t − τ), multiply it by x(τ) point by point, and take the signed area. Positive and negative areas can cancel.',
      },
      {
        title: 'Support and smoothing',
        body: 'If x lasts T₁ seconds and h lasts T₂ seconds, y lasts T₁ + T₂ seconds and starts at the sum of their start times. Two rectangles convolve to a triangle, so convolution smooths.',
      },
    ],
    equations: [
      { expr: '[[output:y(t)]] = ∫ [[input:x(τ)]] [[kernel:h(t − τ)]] dτ', label: 'Convolution integral', note: 'The output at t is the area under the [[product:pointwise product]]' },
      { expr: 'x * h = h * x', label: 'Commutativity' },
      { expr: 'x(t) * δ(t − t₀) = x(t − t₀)', label: 'Convolving with a shifted impulse' },
      { expr: 'supp y ⊆ [a₁ + a₂, b₁ + b₂]', label: 'Output support', note: 'for x on [a₁, b₁] and h on [a₂, b₂]' },
    ],
    steps: [
      'Choose Original kernel, then Flip at zero. Note where a kernel feature at +τ moves.',
      'Choose Flip & slide and drag the kernel across the input. The product plot changes sign where the kernel is negative.',
      'Choose Predict, estimate y(0.5) from the positive and negative areas, and select Check prediction.',
      'Select Show calculation and compare your estimate with the signed contributions.',
    ],
    pitfalls: [
      'Forgetting to flip h. Sliding without flipping computes correlation, not convolution.',
      'Using the overlap length when the signals are not unit-height rectangles. The value is the area of the product.',
    ],
    applications: [
      'A blurred photograph is the scene convolved with the lens’s point-spread function.',
      'Convolution reverb plugins convolve a dry recording with the measured impulse response of a hall.',
    ],
    takeaways: [
      'At each t, y(t) is the signed area of x(τ)·h(t − τ).',
      'Durations add under convolution, and the result is smoother than either input.',
      'Knowing h(t) lets you predict an LTI system’s response to any input.',
    ],
    checkHints: [
      'The sum of the widths sets how long the output lasts, not its value at one particular shift.',
      '',
      'The distance matters only through how much the rectangles overlap, and that also depends on their widths.',
    ],
    deeper: [
      {
        prompt: 'x(t) lasts 2 s and h(t) lasts 3 s. How long does y = x * h last?',
        options: ['5 s', '6 s', '3 s'],
        correct: 0,
        explain: [
          'Correct. Supports add: 2 + 3 = 5 s.',
          'Durations add. They do not multiply.',
          'The output lasts longer than either input.',
        ],
      },
      {
        prompt: 'What do you get by convolving a signal with δ(t − 2)?',
        options: ['The signal delayed by 2 s', 'The signal scaled by 2', 'Zero except at t = 2'],
        correct: 0,
        explain: [
          'Correct. A shifted impulse is the impulse response of a pure delay.',
          'An impulse has unit area, so it does not scale the signal.',
          'Multiplying by an impulse samples a signal. Convolving with one shifts it.',
        ],
      },
    ],
  },
  'convolution-dt': {
    minutes: 10,
    bigIdea:
      'Discrete convolution is a sliding weighted sum. For each output sample y[n], line the reversed kernel up under the input, multiply sample by sample, and add. It is the same idea as the integral, with sums you can work out by hand.',
    concepts: [
      {
        title: 'The sum',
        body: 'y[n] = Σₖ x[k]·h[n − k]. Only indices where both x[k] and h[n − k] are nonzero contribute, so finite sequences give finite sums.',
      },
      {
        title: 'Lengths and indices',
        body: 'Inputs of lengths L₁ and L₂ give an output of length L₁ + L₂ − 1. The first output index is the sum of the two first input indices.',
      },
      {
        title: 'Polynomial view',
        body: 'Convolution multiplies polynomials. [1, 2] * [1, −1] gives the coefficients of (1 + 2z⁻¹)(1 − z⁻¹) = 1 + z⁻¹ − 2z⁻². This is the Z-transform in miniature.',
      },
    ],
    equations: [
      { expr: '[[output:y[n]]] = Σₖ [[input:x[k]]] [[kernel:h[n − k]]]', label: 'Convolution sum', note: 'Each output sample adds up the [[product:pointwise product]] at one shift n' },
      { expr: 'L_y = L_x + L_h − 1', label: 'Output length' },
      { expr: 'n₀(y) = n₀(x) + n₀(h)', label: 'First output index' },
      { expr: 'x[n] * δ[n − k] = x[n − k]', label: 'Shifting with an impulse' },
    ],
    steps: [
      'Choose Flip at zero and confirm that the kernel sample h[k] moves to index −k.',
      'Choose Flip & slide and step with Next. At each index, list which products are nonzero.',
      'Choose Predict, work out y[0] by hand, and select Check prediction.',
      'Type three values of your own into Input x samples, and predict the output length before sliding.',
    ],
    pitfalls: [
      'Off-by-one lengths. The output has L₁ + L₂ − 1 samples, not L₁ + L₂.',
      'Losing track of the start index when the inputs do not start at n = 0.',
    ],
    applications: [
      'A moving average y[n] = (x[n] + x[n−1] + x[n−2])/3 smooths noisy sensor data by convolution.',
      'Convolutional neural networks slide small kernels across images with the same sum.',
    ],
    takeaways: [
      'y[n] = Σ x[k]·h[n−k]: reverse, shift, multiply, add.',
      'The output length is L₁ + L₂ − 1, and the start indices add.',
      'Discrete convolution is polynomial multiplication.',
    ],
    checkHints: [
      'Lengths add (minus one). They do not multiply.',
      'Close. The first and last overlaps share a sample position, so subtract one.',
      '',
    ],
    deeper: [
      {
        prompt: 'What is [1, 1, 1] * [1, 1]?',
        options: ['[1, 2, 2, 1]', '[1, 1, 1, 1, 1]', '[2, 2, 2]'],
        correct: 0,
        explain: [
          'Correct. The overlaps are 1, 2, 2 and 1 samples long, and every product equals 1.',
          'That is concatenation, not convolution.',
          'The output must have 3 + 2 − 1 = 4 samples.',
        ],
      },
      {
        prompt: 'x starts at n = −1 and h starts at n = 2. Where does y = x * h start?',
        options: ['n = 1', 'n = −2', 'n = 2'],
        correct: 0,
        explain: [
          'Correct. The start indices add: −1 + 2 = 1.',
          'Start indices add. They do not multiply.',
          'The start of x also moves the start of the output.',
        ],
      },
    ],
  },
  equations: {
    minutes: 12,
    bigIdea:
      'Many systems remember. A difference or differential equation says how the next output depends on the input and on the output so far. The feedback coefficient, or the time constant, decides whether that memory fades, rings or grows without bound.',
    concepts: [
      {
        title: 'Recursion is memory',
        body: 'y[n] = a·y[n−1] + x[n] feeds the previous output back in. After an impulse, the output is aⁿ for n ≥ 0. It decays when |a| < 1, grows when |a| > 1, and alternates in sign when a < 0.',
      },
      {
        title: 'Natural and forced response',
        body: 'The total response is the zero-input response, caused by the initial conditions, plus the zero-state response, caused by the input. For a linear equation the two simply add.',
      },
      {
        title: 'The continuous-time counterpart',
        body: 'τ·y′(t) + y(t) = x(t) is a first-order low-pass system, like an RC circuit. Its impulse response (1/τ)e^{−t/τ}u(t) falls to about 37% of its starting value after τ seconds.',
      },
      {
        title: 'Steady-state gain',
        body: 'Drive the system with a sinusoid. Once the transients die out, the output is a sinusoid at the same frequency, scaled by |H|. For the DT recursion, H(e^{jω}) = 1/(1 − a·e^{−jω}).',
      },
    ],
    equations: [
      { expr: 'y[n] = [[pole:a]]·y[n−1] + x[n]', label: 'First-order recursion', note: 'the feedback coefficient a is the pole of H(z) = z/(z − a)' },
      { expr: '[[impulse:h[n] = aⁿ u[n]]]', label: 'Its impulse response', note: 'stable if and only if [[boundary:|a| < 1]]' },
      { expr: 'τ·dy/dt + y(t) = x(t)', label: 'First-order CT system' },
      { expr: '[[impulse:h(t) = (1/τ) e^{−t/τ} u(t)]]', label: 'CT impulse response', note: 'one [[pole:pole at s = −1/τ]]' },
    ],
    steps: [
      'Switch Time domain to Discrete time with Pole a = 0.7. Read the impulse response: 1, 0.7, 0.49, and so on.',
      'Drag Pole a below zero, to about −0.5. The response alternates in sign while it decays.',
      'Push Pole a past 1. The response grows, so the system is no longer stable.',
      'Give Initial y[−1] a nonzero value, then compare the driven response with the zero-state impulse response.',
    ],
    pitfalls: [
      'Ignoring initial conditions. The same input can give different outputs from different starting states.',
      'Assuming a negative coefficient means instability. In discrete time, stability depends on |a| < 1.',
    ],
    applications: [
      'An RC circuit, a cooling cup of coffee and a car’s cruise control all behave as first-order systems.',
      'Exponential moving averages in finance and IIR filters in audio are first-order recursions.',
    ],
    takeaways: [
      'Feedback gives a system memory, and the coefficient sets how quickly it forgets.',
      'Total response = zero-input response + zero-state response.',
      'A causal first-order DT system is stable if and only if |a| < 1.',
    ],
    checkHints: [
      '',
      'A constant output would need a multiplier of exactly 1.',
      'Growth needs a multiplier with magnitude above 1, and |−0.5| < 1.',
    ],
    deeper: [
      {
        prompt: 'y[n] = 0.5·y[n−1] + x[n] starts at rest and receives a unit step. What value does the output approach?',
        options: ['2', '1', '0.5'],
        correct: 0,
        explain: [
          'Correct. At steady state y = 0.5y + 1, so y = 2. This is the DC gain 1/(1 − 0.5).',
          'The feedback keeps adding half of the previous output, so the output climbs above 1.',
          '0.5 is the feedback coefficient, not the steady-state value.',
        ],
      },
      {
        prompt: 'A CT system has time constant τ = 2 s. When has its impulse response fallen to about 37% of its starting value?',
        options: ['t = 2 s', 't = 0.5 s', 't = 37 s'],
        correct: 0,
        explain: [
          'Correct. e^{−t/τ} = e^{−1} ≈ 0.37 at t = τ.',
          'That is τ/4.',
          '37% is the fraction remaining, not a time.',
        ],
      },
    ],
  },
  series: {
    minutes: 12,
    bigIdea:
      'Almost any periodic waveform is a chord: a fundamental tone plus harmonics at whole-number multiples of it. The Fourier series gives the loudness and timing (amplitude and phase) of each note. Sharp corners need many high harmonics.',
    concepts: [
      {
        title: 'Harmonics',
        body: 'A signal with period T can only contain the frequencies k/T for integer k. The k = 1 term is the fundamental, k = 2, 3 and so on are the harmonics, and k = 0 is the average value (DC).',
      },
      {
        title: 'Coefficients by correlation',
        body: 'cₖ = (1/T)∫ x(t)e^{−j2πkt/T} dt over one period measures how closely x resembles the k-th rotating phasor. For real x, c₋ₖ is the complex conjugate of cₖ.',
      },
      {
        title: 'Shape lives in the coefficients',
        body: 'A square wave uses only odd harmonics, with amplitudes 4/(πk). A triangle wave uses odd harmonics that fall as 1/k². Faster decay means a smoother waveform. A partial sum of a square wave overshoots by about 9% next to each jump, however many terms it has. This is the Gibbs phenomenon.',
      },
    ],
    equations: [
      { expr: 'x(t) = Σₖ cₖ e^{j2πkt/T}', label: 'Synthesis' },
      { expr: 'cₖ = (1/T) ∫_T x(t) e^{−j2πkt/T} dt', label: 'Analysis' },
      { expr: 'sq(t) = (4/π) Σ_{k odd} sin(2πkt/T) / k', label: 'Square wave' },
      { expr: 'P = Σₖ |cₖ|²', label: 'Parseval’s theorem', note: 'average power = sum of line powers' },
    ],
    steps: [
      'Load the Square partial sum. Select harmonic 3 and Mute it, then describe how the corners change.',
      'Solo the fundamental, then use Hear fundamental and Hear mix to compare the two sounds.',
      'Change one harmonic’s Phase without changing its amplitude. The magnitude spectrum stays the same, but the waveform does not.',
      'Switch to Triangle partial sum and compare how quickly its harmonic amplitudes fall.',
    ],
    pitfalls: [
      'Expecting the Gibbs overshoot to vanish with more terms. It gets narrower, but stays near 9%.',
      'Ignoring phase. Two waveforms with identical harmonic amplitudes can look completely different.',
    ],
    applications: [
      'Timbre: a violin and a flute playing the same note have different harmonic mixes.',
      'Power-quality engineers measure harmonic distortion on the electrical grid.',
    ],
    takeaways: [
      'A periodic signal contains only the harmonics k/T.',
      'cₖ holds an amplitude and a phase, and a real signal has conjugate-symmetric coefficients.',
      'Smooth waveforms have fast-decaying coefficients, and jumps cause Gibbs ripple.',
    ],
    checkHints: [
      'A continuum of frequencies belongs to non-periodic signals and the Fourier transform.',
      '',
      'Remember the DC term at 0 Hz and the fundamental at exactly 1/T.',
    ],
    deeper: [
      {
        prompt: 'Which harmonics does a symmetric square wave contain?',
        options: ['Odd harmonics only', 'Even harmonics only', 'Every harmonic, equally strong'],
        correct: 0,
        explain: [
          'Correct. Its half-wave symmetry cancels every even harmonic.',
          'The even harmonics are exactly the ones that cancel.',
          'The amplitudes fall as 1/k, and the even harmonics are absent.',
        ],
      },
      {
        prompt: 'What changes if you alter only the phases of the harmonics?',
        options: ['The shape, but not the power', 'The power, but not the shape', 'Nothing you can see'],
        correct: 0,
        explain: [
          'Correct. By Parseval, power depends only on |cₖ|², but the shape depends on how the harmonics line up.',
          'Power is set by the magnitudes alone.',
          'Phase alignment decides where peaks reinforce or cancel.',
        ],
      },
    ],
  },
  ctft: {
    minutes: 12,
    bigIdea:
      'Stretch a periodic signal’s period toward infinity and its harmonic lines merge into a continuous spectrum. The Fourier transform measures how much of each frequency a one-off signal contains. A signal that is short in time is always wide in frequency.',
    concepts: [
      {
        title: 'From series to transform',
        body: 'As T → ∞, the harmonic spacing 1/T shrinks to zero and the lines become a density X(f). In hertz, X(f) = ∫ x(t)e^{−j2πft} dt.',
      },
      {
        title: 'Time–frequency duality',
        body: 'A rectangle of width W has X(f) = W·sinc(Wf), with its first zero at 1/W. Halve the width and the main lobe doubles in width. A Gaussian transforms to a Gaussian, and the product of their two widths stays constant.',
      },
      {
        title: 'A shift becomes a phase',
        body: 'Delaying by t₀ multiplies X(f) by e^{−j2πft₀}. The magnitude is unchanged, and the phase gains a linear slope of −2πt₀ per hertz.',
      },
      {
        title: 'DC is the area',
        body: 'X(0) = ∫ x(t) dt, the signed area under the signal.',
      },
    ],
    equations: [
      { expr: 'X(f) = ∫ x(t) e^{−j2πft} dt', label: 'Analysis (Hz convention)' },
      { expr: 'x(t) = ∫ X(f) e^{j2πft} df', label: 'Synthesis' },
      { expr: 'rect(t/W) ⟷ W·sinc(Wf)', label: 'Rectangle pair', note: 'sinc(u) = sin(πu)/(πu)' },
      { expr: 'x(t − t₀) ⟷ e^{−j2πft₀} X(f)', label: 'Time shift' },
    ],
    steps: [
      'Choose Compare pulse widths and select Pin current signal. Make the pulse narrower and compare the width of the main lobe.',
      'Switch CT input to Rectangular pulse, find the first spectral zero, and check that it sits at 1/W.',
      'Choose Compare pulse delays and change Input delay. The magnitude does not move. Then switch Spectrum component to Phase.',
      'Select DC and check that X(0) equals the area of the pulse.',
    ],
    pitfalls: [
      'Mixing conventions. With ω in rad/s, the inverse transform picks up a factor of 1/(2π).',
      'Expecting a delay to change the magnitude spectrum. It only adds linear phase.',
    ],
    applications: [
      'Short radar pulses need wide bandwidth, which is duality at work.',
      'MRI scanners measure a Fourier transform of the body’s magnetisation and invert it into an image.',
    ],
    takeaways: [
      'X(f) is a continuous spectrum for a non-periodic signal.',
      'Narrow in time means wide in frequency, and the reverse.',
      'A delay adds linear phase, and X(0) is the signal’s area.',
    ],
    checkHints: [
      'At f = 0 the exponential equals 1 everywhere, so every point contributes, not only the peak.',
      'Power involves |x|², but the transform is linear in x.',
      '',
    ],
    deeper: [
      {
        prompt: 'Halving a pulse’s duration does what to the width of its main spectral lobe?',
        options: ['Doubles it', 'Halves it', 'Leaves it unchanged'],
        correct: 0,
        explain: [
          'Correct. x(2t) ⟷ ½X(f/2): compressing time stretches frequency.',
          'That is the opposite of time–frequency duality.',
          'Duration and bandwidth are inversely linked.',
        ],
      },
      {
        prompt: 'How does a delay of t₀ change |X(f)|?',
        options: ['It does not change it', 'It scales it by t₀', 'It shifts it by t₀ Hz'],
        correct: 0,
        explain: [
          'Correct. |e^{−j2πft₀}| = 1, so only the phase changes.',
          'The delay factor has unit magnitude.',
          'A shift in frequency comes from modulation, not from a delay.',
        ],
      },
    ],
  },
  dtft: {
    minutes: 10,
    bigIdea:
      'A sequence lives on the integers, so its spectrum lives on a circle: frequencies that differ by one full turn per sample cannot be told apart. The DTFT is a continuous curve that repeats every 2π, and one period tells you everything.',
    concepts: [
      {
        title: 'Definition',
        body: 'X(e^{jω}) = Σₙ x[n]e^{−jωn}, with ω in radians per sample. Each sample contributes one phasor, and the phasors add to give the spectrum at that frequency.',
      },
      {
        title: 'Periodicity',
        body: 'Replacing ω with ω + 2π multiplies each term by e^{−j2πn} = 1, so X repeats every 2π. The highest distinct frequency is ω = π, which is 0.5 cycles/sample.',
      },
      {
        title: 'Two-tap intuition',
        body: '[1, 1] adds each sample to its neighbour. At DC the two reinforce (X = 2), and at π they cancel (X = 0), so it is a low-pass filter. [1, −1] does the opposite. It takes a difference, which is a high-pass filter.',
      },
      {
        title: 'A delay is linear phase',
        body: 'x[n − k] ⟷ e^{−jωk}·X(e^{jω}). The magnitude is unchanged, and the phase tilts by −k radians per rad/sample.',
      },
    ],
    equations: [
      { expr: 'X(e^{jω}) = Σₙ x[n] e^{−jωn}', label: 'DTFT' },
      { expr: 'x[n] = (1/2π) ∫₋π^π X(e^{jω}) e^{jωn} dω', label: 'Inverse DTFT' },
      { expr: 'X(e^{j(ω+2π)}) = X(e^{jω})', label: 'Periodicity' },
      { expr: 'x[n − k] ⟷ e^{−jωk} X(e^{jω})', label: 'Delay' },
    ],
    steps: [
      'Choose Compare two-tap sequences. Probe DC and π for both [1, 1] and [1, −1].',
      'Select One period across and compare the reading 2π away. It is identical.',
      'Choose Compare a sample delay. The magnitude stays fixed while the phase tilts.',
      'Type a three-tap average such as 1, 1, 1 into Sequence values and look for its zeros.',
    ],
    pitfalls: [
      'Plotting beyond ±π and believing you have found new frequencies. It is the same curve repeating.',
      'Confusing the DTFT, which is continuous in ω, with the DFT, which samples it.',
    ],
    applications: [
      'FIR filter design starts from the DTFT magnitude you want.',
      'The curve on a digital audio equaliser is the DTFT of a short filter kernel.',
    ],
    takeaways: [
      'The DTFT is continuous in ω and repeats every 2π.',
      'ω = π is the fastest a sequence can oscillate.',
      'Sums of neighbours are low-pass, and differences are high-pass.',
    ],
    checkHints: [
      '',
      'Check what e^{−jωn} does when ω increases by π/2. It is not 1 for every n.',
      'N is the length of a DFT, not a property of the DTFT.',
    ],
    deeper: [
      {
        prompt: 'For x = [1, 1] at n = 0 and n = 1, what is |X| at ω = 0?',
        options: ['2', '0', '1'],
        correct: 0,
        explain: [
          'Correct. Both samples add with no rotation: 1 + 1 = 2.',
          'The zero occurs at ω = π, where the second sample is rotated by 180°.',
          'At DC the samples simply add, so the value is their sum.',
        ],
      },
      {
        prompt: 'Which frequency, in rad/sample, gives exactly the same spectrum value as ω = 0.3π?',
        options: ['2.3π', '0.6π', '−0.3π'],
        correct: 0,
        explain: [
          'Correct. 2.3π = 0.3π + 2π.',
          'Doubling ω gives a different frequency.',
          'For a real signal, −0.3π has the same magnitude but the conjugate phase, so it is a different value.',
        ],
      },
    ],
  },
  dft: {
    minutes: 14,
    bigIdea:
      'A computer only ever sees N samples. The DFT asks how much of each of N evenly spaced frequencies is in that record. A tone that completes a whole number of cycles lands in a single bin. One that does not leaks into its neighbours, and the window shape decides how badly.',
    concepts: [
      {
        title: 'Bins',
        body: 'X[k] = Σ x[n]e^{−j2πkn/N} for n = 0 to N − 1 samples the record’s DTFT at ω = 2πk/N. At sampling rate fₛ, bin k sits at k·fₛ/N Hz, so the bins are fₛ/N apart.',
      },
      {
        title: 'Leakage',
        body: 'A tone with a non-integer number of cycles per record matches no bin. The abrupt ends of the record spread its energy across every bin. Hann and Hamming windows taper the ends, which lowers distant leakage at the cost of a wider main lobe.',
      },
      {
        title: 'Zero-padding is not resolution',
        body: 'Appending zeros samples the same spectrum more densely, which makes the plot smoother. It cannot separate two tones closer than about 1/(record duration). Only a longer acquisition does that.',
      },
      {
        title: 'The FFT',
        body: 'The FFT computes exactly the same X[k] with about N·log₂N operations instead of N². It does this by splitting the sum into even and odd samples again and again (the butterflies).',
      },
    ],
    equations: [
      { expr: 'X[k] = Σₙ₌₀^{N−1} x[n] e^{−j2πkn/N}', label: 'DFT' },
      { expr: 'x[n] = (1/N) Σₖ₌₀^{N−1} X[k] e^{j2πkn/N}', label: 'Inverse DFT' },
      { expr: 'fₖ = k·fₛ / N', label: 'Bin frequency', note: 'bin spacing fₛ/N' },
      { expr: 'N log₂N  vs  N²', label: 'FFT vs direct cost', note: 'N = 1024: about 10⁴ vs 10⁶' },
    ],
    steps: [
      'Set Cycles per record to 3. A single bin (and its mirror) lights up. Then try 3.5 and watch the energy leak.',
      'Use Inspect a Fourier bin to build one bin’s sum sample by sample, and watch the phasors add or cancel.',
      'At 3.5 cycles, switch Analysis window to Hann. Compare its main-lobe width and distant leakage with Rectangular.',
      'Raise the Zero-padding factor. The curve gets smoother, but no new detail appears.',
    ],
    pitfalls: [
      'Believing zero-padding improves frequency resolution.',
      'Reading leakage as extra tones that are not really there.',
    ],
    applications: [
      'Spectrum analysers, guitar tuners and audio fingerprinting all run FFTs.',
      'OFDM, used in Wi-Fi and 4G/5G, places data on DFT bins.',
    ],
    takeaways: [
      'The DFT samples the record’s DTFT at N equally spaced frequencies.',
      'A non-integer number of cycles per record causes leakage. Windows trade main-lobe width for lower leakage.',
      'The FFT is a fast DFT: the same numbers with far fewer operations.',
    ],
    checkHints: [
      'Padding appends zeros after acquisition. It does not record any more of the signal.',
      '',
      'The zeros are not measurements, so the number of measured samples is unchanged.',
    ],
    deeper: [
      {
        prompt: 'N = 64 samples are taken at fₛ = 128 Hz. What is the bin spacing?',
        options: ['2 Hz', '0.5 Hz', '64 Hz'],
        correct: 0,
        explain: [
          'Correct. fₛ/N = 128/64 = 2 Hz.',
          '0.5 is the record duration in seconds (N/fₛ), not the bin spacing.',
          '64 Hz is the Nyquist frequency fₛ/2.',
        ],
      },
      {
        prompt: 'Why apply a Hann window before a DFT?',
        options: ['To reduce leakage far from a peak', 'To improve frequency resolution', 'To add more samples'],
        correct: 0,
        explain: [
          'Correct. Tapering the ends of the record lowers the side lobes.',
          'A window slightly widens the main lobe, which reduces resolution.',
          'A window reweights the existing samples and adds none.',
        ],
      },
    ],
  },
  stft: {
    minutes: 14,
    bigIdea:
      'A single DFT of a whole recording says which frequencies are present, but not when. The short-time Fourier transform slides a window along the signal and takes a DFT of each slice, so the spectrum becomes a picture over time. The window length is a dial: long windows measure pitch finely but blur events, short windows catch events but blur pitch.',
    concepts: [
      {
        title: 'Frames and hops',
        body: 'Cut the record into frames of L samples that start every H samples. Each frame is multiplied by a window and transformed. With overlap, H < L and neighbouring frames share samples, which makes the picture smoother in time without changing its resolution.',
      },
      {
        title: 'The resolution trade-off',
        body: 'A frame of L samples lasts L/fₛ seconds, so events closer than that blur together. Its bins are fₛ/L apart, and two tones closer than about one main lobe merge. Making L longer improves one and worsens the other: their product is fixed by the window’s shape.',
      },
      {
        title: 'Two tones or one beating tone',
        body: 'Tones at 150 Hz and 165 Hz add up to one 157.5 Hz tone whose loudness pulses 15 times a second. A long window resolves the two lines. A short window sees the pulsing instead. Both pictures are correct descriptions of the same signal.',
      },
      {
        title: 'Window shape and dynamic range',
        body: 'Every window trades main-lobe width against side lobes. Rectangular has the narrowest main lobe but side lobes only 13 dB down. Hann, Hamming and Blackman push the side lobes to −31, −43 and −58 dB. A spectrogram shown over a wide dB range reveals those skirts around strong components.',
      },
    ],
    equations: [
      {
        expr: '[[spectrogram:X(m, k)]] = Σₙ x[n] [[window:w[n − mH]]] e^{−j2πkn/N}',
        label: 'Short-time Fourier transform',
        note: 'frame m starts at sample mH; H is the hop',
      },
      { expr: 'Δt ≈ L/fₛ,   Δf ≈ fₛ/L', label: 'Time and frequency spread' },
      { expr: 'Δt · Δf ≈ constant', label: 'The trade-off', note: 'set by the window shape, not its length' },
      { expr: 'H = L(1 − overlap)', label: 'Hop and overlap', note: '75% overlap: H = L/4' },
    ],
    steps: [
      'Choose Two close tones and two clicks with a 32-sample window. The clicks stand apart in time, but the tones merge into one band that pulses.',
      'Raise Window length to 256. The 150 Hz and 165 Hz tones split into two lines, and the clicks blur into one wide stripe.',
      'Switch to Linear chirp and set Compare with to a 512-sample window. Which window follows the dashed true frequency more tightly?',
      'Set Window to Rectangular and Dynamic range to 100 dB, then switch to Blackman. Watch the side-lobe skirts drop.',
    ],
    pitfalls: [
      'Expecting zero-padding or more overlap to sharpen the picture. Only the window length and shape set resolution.',
      'Reading the pulsing of two close tones as a fault in the analysis. It is the true beat of their sum.',
    ],
    applications: [
      'Speech and music software shows audio as spectrograms; phonemes and notes appear as ridges and bands.',
      'Radar and sonar track chirps and Doppler shifts frame by frame, and EEG analysis follows brain rhythms over time.',
    ],
    takeaways: [
      'The STFT is a sequence of windowed DFTs, one per frame.',
      'Longer windows sharpen frequency and blur time; shorter windows do the reverse.',
      'Window shape trades main-lobe width for side-lobe level, and dynamic range decides how much of the skirts you see.',
    ],
    checkHints: [
      '',
      'Look at the two spreads, L/fₛ and fₛ/L. Can shrinking L shrink both?',
      'The hop decides how often frames start, but each frame’s duration is still L/fₛ.',
    ],
    deeper: [
      {
        prompt: 'A 512-sample window at fₛ = 1,000 Hz is replaced by a 64-sample window. What happens to the bin spacing?',
        options: ['It grows from about 2 Hz to about 16 Hz', 'It shrinks from about 16 Hz to about 2 Hz', 'It stays the same'],
        correct: 0,
        explain: [
          'Correct. fₛ/L goes from 1000/512 ≈ 2 Hz to 1000/64 ≈ 16 Hz.',
          'That is the reverse: a shorter window has wider bins.',
          'The spacing is fₛ/L, so it changes with L.',
        ],
      },
      {
        prompt: 'Overlap is raised from 50% to 87.5%. What changes in the spectrogram?',
        options: [
          'More frames, so it looks smoother in time, with the same resolution',
          'Sharper frequency resolution',
          'Fewer frames',
        ],
        correct: 0,
        explain: [
          'Correct. The hop shrinks from L/2 to L/8, so there are four times as many frames, each still L samples long.',
          'Each frame still has L samples, so its frequency resolution is unchanged.',
          'A smaller hop gives more frames, not fewer.',
        ],
      },
    ],
  },
  response: {
    minutes: 10,
    bigIdea:
      'Sinusoids are the natural signals of LTI systems. A sinusoid goes in and a sinusoid at the same frequency comes out, only scaled and shifted. The frequency response H lists that gain and phase shift for every frequency.',
    concepts: [
      {
        title: 'Eigenfunctions',
        body: 'The input e^{jωn} gives the output H(e^{jω})·e^{jωn}, where H is the DTFT of the impulse response h[n]. For a real cosine, the output is |H|·cos(ωn + ∠H).',
      },
      {
        title: 'Filters',
        body: 'A low-pass filter keeps |H| ≈ 1 below its cutoff and |H| ≈ 0 above it. High-pass, band-pass and band-stop filters rearrange which bands pass. A real filter has a transition band, and it narrows as the number of taps grows.',
      },
      {
        title: 'Phase and delay',
        body: 'A symmetric FIR filter with M taps has linear phase −ω(M − 1)/2. Every frequency is delayed by the same (M − 1)/2 samples (the group delay), so the shape of a waveform in the passband is preserved.',
      },
      {
        title: 'Convolution becomes multiplication',
        body: 'y = x * h in time is Y = X·H in frequency. Filtering is multiplying spectra.',
      },
    ],
    equations: [
      { expr: 'H(e^{jω}) = Σₙ h[n] e^{−jωn}', label: 'Frequency response' },
      { expr: 'cos(ωn) ↦ |H| cos(ωn + ∠H)', label: 'Sinusoidal steady state' },
      { expr: 'Y(e^{jω}) = H(e^{jω}) X(e^{jω})', label: 'Convolution theorem' },
      { expr: 'τ_g(ω) = −dφ/dω', label: 'Group delay', note: '(M − 1)/2 samples for a symmetric FIR' },
    ],
    steps: [
      'With Low-pass selected, move the Frequency probe from 0.05 to 0.3 cycles/sample. The output tone shrinks as it crosses the cutoff.',
      'Read the probe gain and compare it with the output amplitude on the time plot.',
      'Change FIR taps from 15 to 63. The transition band sharpens and the group delay grows.',
      'Switch Filter family to Band-stop and find a frequency that it rejects.',
    ],
    pitfalls: [
      'Expecting a filter to create new frequencies. An LTI system can only scale and shift the ones already present.',
      'Ignoring delay. A sharp linear-phase filter shifts its output by many samples.',
    ],
    applications: [
      'Noise-cancelling headphones and audio equalisers shape |H|.',
      'Anti-alias and reconstruction filters sit on either side of every ADC and DAC.',
    ],
    takeaways: [
      'A sinusoid passes through an LTI system with its frequency unchanged.',
      '|H| scales the amplitude, and ∠H shifts the phase.',
      'Filtering in time is multiplication in frequency.',
    ],
    checkHints: [
      'arg H describes the phase shift, not the change in size.',
      'A gain above 1 should make the output larger, not smaller.',
      '',
    ],
    deeper: [
      {
        prompt: 'Can an LTI filter turn a 0.1 cycles/sample input into a 0.2 cycles/sample output?',
        options: ['No, LTI systems cannot create frequencies', 'Yes, with enough taps', 'Yes, if it is high-pass'],
        correct: 0,
        explain: [
          'Correct. Each frequency is only scaled and phase shifted.',
          'More taps sharpen the response, but the filter is still LTI.',
          'A high-pass filter only attenuates low frequencies.',
        ],
      },
      {
        prompt: 'A symmetric 31-tap FIR filter delays every frequency by how much?',
        options: ['15 samples', '31 samples', 'It depends on the frequency'],
        correct: 0,
        explain: [
          'Correct. Linear phase gives a group delay of (M − 1)/2 = 15 samples.',
          'The delay is half the span of the taps.',
          'Linear phase means the delay is the same at every frequency.',
        ],
      },
    ],
  },
  sampling: {
    minutes: 14,
    bigIdea:
      'A sampler is a strobe light. If it flashes more than twice per cycle of the fastest component, the motion can be rebuilt perfectly. If it flashes too slowly, a fast wheel can appear to turn slowly or even backwards. That illusion is aliasing.',
    concepts: [
      {
        title: 'The Nyquist–Shannon theorem',
        body: 'A signal band-limited to B Hz is completely determined by samples taken at fₛ > 2B. The Nyquist frequency, fₛ/2, is the highest frequency the samples can represent without ambiguity.',
      },
      {
        title: 'Folding',
        body: 'A tone at f appears at |f − k·fₛ|, using the integer k that brings the result into [0, fₛ/2]. A 7 Hz tone sampled at 8 samples/s appears at 1 Hz. At 16 samples/s it stays at 7 Hz.',
      },
      {
        title: 'Spectral copies',
        body: 'Sampling repeats the spectrum every fₛ Hz. If the copies overlap, their contents are mixed for good. That is why an analog anti-alias low-pass filter comes before the ADC.',
      },
      {
        title: 'Reconstruction',
        body: 'Ideal reconstruction adds one shifted sinc pulse per sample. Practical DACs use a zero-order hold (a staircase) or linear interpolation, and both depart from the original between sample instants.',
      },
    ],
    equations: [
      { expr: 'x[n] = x(nTₛ),   Tₛ = 1/fₛ', label: 'Sampling' },
      { expr: 'fₛ > 2B', label: 'Nyquist criterion' },
      { expr: 'f_a = | f − round(f/fₛ)·fₛ |', label: 'Apparent (aliased) frequency' },
      { expr: 'x(t) = Σₙ x[n] sinc((t − nTₛ)/Tₛ)', label: 'Ideal sinc reconstruction' },
    ],
    steps: [
      'Load the 7 Hz at 8 samples/s preset. Predict the apparent frequency, then select Check prediction.',
      'Raise Sampling rate to 16 samples/s and predict again.',
      'Try the 8 Hz at 8 samples/s preset. Every sample lands at the same phase, so what frequency do you see?',
      'Switch between the reconstruction methods and find where each one misses the original between samples.',
    ],
    pitfalls: [
      'Thinking fₛ = 2f is enough. At exactly twice the frequency, every sample can land on a zero crossing.',
      'Believing aliasing can be undone after sampling. Once folded, an alias is indistinguishable from a real tone.',
    ],
    applications: [
      'CD audio samples at 44.1 kHz to capture the roughly 20 kHz range of human hearing.',
      'Wagon wheels that turn backwards on film are aliased by the 24 frames-per-second camera.',
    ],
    takeaways: [
      'Sample faster than twice the highest frequency present.',
      'An undersampled tone folds to |f − k·fₛ|.',
      'Filter before sampling, and reconstruct by interpolating.',
    ],
    checkHints: [
      '',
      'After sampling, the folding has already happened, and later processing cannot separate it.',
      'Plot resolution is a display setting. It does not change the sampling rate.',
    ],
    deeper: [
      {
        prompt: 'A 9 Hz tone is sampled at 12 samples/s. Which frequency appears?',
        options: ['3 Hz', '9 Hz', '21 Hz'],
        correct: 0,
        explain: [
          'Correct. 9 Hz is above the 6 Hz Nyquist frequency, and |9 − 12| = 3 Hz.',
          '9 Hz is above fₛ/2 = 6 Hz, so it cannot appear at its true frequency.',
          '21 Hz would also alias to 3 Hz, but it is not what you would observe.',
        ],
      },
      {
        prompt: 'What is the minimum sampling rate for a signal band-limited to 4 kHz?',
        options: ['More than 8 kHz', '4 kHz', '2 kHz'],
        correct: 0,
        explain: [
          'Correct. fₛ must exceed 2B = 8 kHz.',
          'Sampling at B gives only one sample per cycle of the highest component.',
          'That is half the bandwidth, which is far too slow.',
        ],
      },
    ],
  },
  modulation: {
    minutes: 10,
    bigIdea:
      'Multiplying a message by a high-frequency cosine slides its whole spectrum up to the carrier frequency, where antennas and shared airwaves can carry it. Each message frequency splits into two sidebands, one just above the carrier and one just below it.',
    concepts: [
      {
        title: 'Product to sum',
        body: 'cos α·cos β = ½[cos(α − β) + cos(α + β)]. A message tone at f_m multiplied by a carrier at f_c gives tones at f_c − f_m and f_c + f_m.',
      },
      {
        title: 'The modulation theorem',
        body: 'x(t)·cos(2πf_c t) ⟷ ½[X(f − f_c) + X(f + f_c)]. The entire message spectrum, both halves, is copied around ±f_c at half height.',
      },
      {
        title: 'Suppressed carrier and conventional AM',
        body: 'Suppressed-carrier modulation (DSB-SC) contains only the sidebands. Conventional AM adds a DC bias, A_c[1 + μx(t)]·cos(2πf_c t). That adds a carrier line, and a simple envelope detector can recover x(t) as long as 1 + μx(t) stays positive.',
      },
      {
        title: 'Bandwidth',
        body: 'A message of bandwidth B occupies 2B around the carrier under double-sideband modulation.',
      },
    ],
    equations: [
      { expr: 'cos α·cos β = ½[cos(α − β) + cos(α + β)]', label: 'Product-to-sum identity' },
      { expr: 'x(t) cos(2πf_c t) ⟷ ½[X(f − f_c) + X(f + f_c)]', label: 'Modulation theorem' },
      { expr: 'y(t) = A_c [1 + μx(t)] cos(2πf_c t)', label: 'Conventional AM', note: 'μ is the modulation index' },
      { expr: 'BW_DSB = 2B', label: 'Double-sideband bandwidth' },
    ],
    steps: [
      'With Single tone and Suppressed carrier, set Message frequency to 2 Hz and Carrier frequency to 8 Hz. Confirm the sidebands at 6 and 10 Hz.',
      'Move Carrier frequency and watch both sidebands travel together.',
      'Switch Modulation to Conventional AM. A carrier line appears and the envelope follows the message.',
      'Choose Two tones for the message and count the sidebands.',
    ],
    pitfalls: [
      'Expecting a component at the message frequency in the output. Multiplication moves it away entirely.',
      'Over-modulating AM (μ > 1). The envelope crosses zero and simple detection fails.',
    ],
    applications: [
      'AM radio stations broadcast on carriers between about 530 and 1700 kHz.',
      'Every radio, phone and Wi-Fi chip uses mixers to shift signals up and down in frequency.',
    ],
    takeaways: [
      'Multiplying by a cosine shifts the spectrum to ±f_c.',
      'Each message frequency produces sidebands at f_c ± f_m.',
      'Conventional AM adds a carrier so that an envelope detector can recover the message.',
    ],
    checkHints: [
      'Those are the input frequencies. Multiplication produces their difference and their sum.',
      '',
      'The sum is 12 Hz. The other component is the difference, not a doubled carrier.',
    ],
    deeper: [
      {
        prompt: 'A message with 5 kHz bandwidth is double-sideband modulated. How much bandwidth does it occupy?',
        options: ['10 kHz', '5 kHz', '2.5 kHz'],
        correct: 0,
        explain: [
          'Correct. Each of the two sidebands takes 5 kHz.',
          'One sideband takes 5 kHz, and double sideband keeps both.',
          'Modulation does not compress the message.',
        ],
      },
      {
        prompt: 'Why does conventional AM add a DC bias to the message?',
        options: ['So an envelope detector can recover it', 'To double the bandwidth', 'To remove the sidebands'],
        correct: 0,
        explain: [
          'Correct. While 1 + μx(t) stays positive, the envelope is a faithful copy of the message.',
          'The bandwidth is 2B with or without the carrier.',
          'The sidebands still carry the information.',
        ],
      },
    ],
  },
  laplace: {
    minutes: 12,
    bigIdea:
      'The Fourier transform only tests a signal against pure oscillations e^{jωt}. The Laplace transform also tries growing and decaying oscillations e^{st}, with s = σ + jω. That extra freedom handles signals that blow up, but the same formula can then describe different signals, so you must also say where it converges.',
    concepts: [
      {
        title: 'Definition',
        body: 'X(s) = ∫ x(t)e^{−st} dt. On the line s = jω it reduces to the Fourier transform, provided that line lies in the region of convergence.',
      },
      {
        title: 'The region of convergence',
        body: 'The ROC is the set of s for which the integral converges. For a rational X(s) it is a vertical strip bounded by poles. A right-sided signal has an ROC to the right of its rightmost pole, and a left-sided signal has one to the left of its leftmost pole.',
      },
      {
        title: 'One formula, different signals',
        body: '1/(s + 2) is e^{−2t}u(t) when Re(s) > −2, but −e^{−2t}u(−t) when Re(s) < −2. The ROC is part of the answer.',
      },
      {
        title: 'Stability and causality',
        body: 'An LTI system is BIBO stable if and only if its ROC contains the jω axis. It is causal if and only if its ROC is a right half-plane. So a rational system is causal and stable exactly when all of its poles are in the open left half-plane.',
      },
    ],
    equations: [
      { expr: 'X(s) = ∫ x(t) e^{−st} dt,   s = σ + jω', label: 'Laplace transform' },
      { expr: '[[impulse:e^{−at}u(t)]] ⟷ 1/([[pole:s + a]]),   [[roc:Re(s) > −a]]', label: 'Right-sided pair' },
      { expr: '[[impulse:−e^{−at}u(−t)]] ⟷ 1/([[pole:s + a]]),   [[roc:Re(s) < −a]]', label: 'Left-sided pair' },
      { expr: 'X(jω) = X(s)|_{s = jω}', label: 'Fourier as a slice', note: 'valid when the [[boundary:jω axis]] lies in the [[roc:ROC]]' },
    ],
    steps: [
      'With First order · real pole at −1, select the right-sided ROC. The impulse response is a decaying causal exponential.',
      'Switch Region of convergence to left-sided. H(s) is unchanged, but the response now lives in negative time.',
      'Drag First pole to +1. Which ROC still contains the jω axis, and is that system causal?',
      'Choose Second order · conjugate pair and switch Response view to Frequency response.',
    ],
    pitfalls: [
      'Writing H(s) without its ROC. The formula alone does not determine h(t).',
      'Assuming causal means stable. A causal system with a pole in the right half-plane grows without bound.',
    ],
    applications: [
      'Control engineers place poles to keep aircraft, robots and power converters stable.',
      'Analog filters such as Butterworth and Chebyshev designs are laid out in the s-plane.',
    ],
    takeaways: [
      'The Laplace transform generalises Fourier with s = σ + jω.',
      'The ROC is part of the transform, and it fixes which side of t = 0 the signal lives on.',
      'Stable means the jω axis is in the ROC. Causal and stable means every pole is in the left half-plane.',
    ],
    checkHints: [
      'All the poles are strictly to the left, so the imaginary axis cannot pass through one.',
      'A causal ROC extends to the right of the rightmost pole. Where is the imaginary axis relative to that pole?',
      '',
    ],
    deeper: [
      {
        prompt: 'H(s) = 1/(s − 1) with ROC Re(s) > 1 describes a system that is:',
        options: ['Causal but unstable', 'Stable but not causal', 'Causal and stable'],
        correct: 0,
        explain: [
          'Correct. A right half-plane ROC means causal, and it excludes the jω axis, so h(t) = eᵗu(t) grows.',
          'The ROC is a right half-plane, which means causal, and it excludes the jω axis.',
          'The pole at +1 makes the causal response grow.',
        ],
      },
      {
        prompt: 'Which ROC for H(s) = 1/(s − 1) gives a stable system?',
        options: ['Re(s) < 1', 'Re(s) > 1', 'No ROC can'],
        correct: 0,
        explain: [
          'Correct. The left-sided ROC contains the jω axis, which gives the stable but anticausal h(t) = −eᵗu(−t).',
          'This ROC excludes the jω axis.',
          'The left-sided choice is stable, at the price of causality.',
        ],
      },
    ],
  },
  ztransform: {
    minutes: 10,
    bigIdea:
      'The Z-transform is the discrete-time version of the Laplace transform. It tests a sequence against growing and shrinking spirals zⁿ. The unit circle |z| = 1 plays the role of the jω axis: if the ROC contains it, the DTFT exists and the system is stable.',
    concepts: [
      {
        title: 'Definition',
        body: 'X(z) = Σₙ x[n]z^{−n}. On z = e^{jω} it becomes the DTFT. A delay of one sample multiplies X(z) by z⁻¹.',
      },
      {
        title: 'The ROC is a ring',
        body: 'A right-sided sequence converges outside the circle through its outermost pole. A left-sided sequence converges inside the circle through its innermost pole.',
      },
      {
        title: 'Pole radius is the decay rate',
        body: 'aⁿu[n] ⟷ z/(z − a) with |z| > |a|. A pole at radius 0.9 keeps 90% of the response each step. At 0.5 the response halves every step, and beyond radius 1 it grows.',
      },
      {
        title: 'Stability',
        body: 'A causal system is stable if and only if all its poles lie strictly inside the unit circle.',
      },
    ],
    equations: [
      { expr: 'X(z) = Σₙ x[n] z^{−n}', label: 'Z-transform' },
      { expr: '[[impulse:aⁿu[n]]] ⟷ z/(z − [[pole:a]]),   [[roc:|z| > |a|]]', label: 'Right-sided pair' },
      { expr: '[[impulse:−aⁿu[−n−1]]] ⟷ z/(z − [[pole:a]]),   [[roc:|z| < |a|]]', label: 'Left-sided pair', note: 'the DTFT exists when the [[boundary:unit circle]] lies in the ROC' },
      { expr: 'x[n − 1] ⟷ z⁻¹ X(z)', label: 'Unit delay' },
    ],
    steps: [
      'With the pole at 0.7 and the right-sided ROC, read the impulse response: 1, 0.7, 0.49, and so on.',
      'Drag First pole toward 0.95. The response decays more slowly as the pole nears the unit circle.',
      'Move the pole to −0.7. The response alternates in sign.',
      'Push the pole past 1 and switch between the two ROCs. Which one contains the unit circle?',
    ],
    pitfalls: [
      'Checking |a| < 1 without checking which side the ROC is on. A left-sided ROC reverses the conclusion.',
      'Confusing z⁻¹, a delay, with z, an advance.',
    ],
    applications: [
      'Every IIR digital filter in audio and communications is designed by placing poles and zeros in the z-plane.',
      'Digital control loops in drones and motor drives are analysed with the Z-transform.',
    ],
    takeaways: [
      'The Z-transform is Σ x[n]z^{−n}, and on the unit circle it is the DTFT.',
      'A pole’s radius sets how fast its mode decays or grows.',
      'A causal system is stable exactly when its poles are strictly inside the unit circle.',
    ],
    checkHints: [
      '',
      'The DTFT evaluates X(z) at z = e^{jω}. Which set of z values is that?',
      'The DTFT lives on complex z of unit magnitude, not on the real line.',
    ],
    deeper: [
      {
        prompt: 'A causal pole at z = 0.5 means the impulse response:',
        options: ['Halves every sample', 'Doubles every sample', 'Alternates in sign'],
        correct: 0,
        explain: [
          'Correct. h[n] = 0.5ⁿu[n].',
          'Doubling would need a pole at 2.',
          'Alternation needs a negative real pole.',
        ],
      },
      {
        prompt: 'Multiplying X(z) by z⁻¹ corresponds to what operation on x[n]?',
        options: ['Delaying it by one sample', 'Advancing it by one sample', 'Reversing it'],
        correct: 0,
        explain: [
          'Correct. Σ x[n−1]z^{−n} = z⁻¹X(z).',
          'An advance corresponds to multiplying by z.',
          'Reversal replaces z with 1/z.',
        ],
      },
    ],
  },
  poles: {
    minutes: 12,
    bigIdea:
      'Poles are resonances: frequencies where a system wants to ring. Zeros are notches: frequencies it refuses to pass. The distances from a frequency to each pole and zero give the gain there, and the poles’ position relative to the stability boundary tells you whether the ringing dies out.',
    concepts: [
      {
        title: 'Reading |H| geometrically',
        body: 'For H(s) = K∏(s − zᵢ)/∏(s − pᵢ), |H(jω)| = |K| times the product of the distances from jω to the zeros, divided by the product of the distances to the poles. Near a pole the gain peaks, and near a zero it dips.',
      },
      {
        title: 'Poles set the natural response',
        body: 'A real pole p contributes e^{pt}. A conjugate pair σ ± jω_d contributes e^{σt}cos(ω_d t): σ sets the decay and ω_d sets the ringing frequency. A pair closer to the boundary rings longer and gives a sharper resonance.',
      },
      {
        title: 'Stability boundaries',
        body: 'In continuous time the boundary is the jω axis: a causal system is stable when every pole has Re(p) < 0. In discrete time it is the unit circle: a causal system is stable when every |p| < 1. The ROC decides which interpretation applies.',
      },
      {
        title: 'Zeros shape the response, not stability',
        body: 'Zeros never affect stability. They shape the frequency response and the start of the transient.',
      },
    ],
    equations: [
      { expr: 'H(s) = K ∏(s − [[zero:zᵢ]]) / ∏(s − [[pole:pᵢ]])', label: 'Rational system' },
      { expr: '[[gain:|H(jω)|]] = |K| ∏|[[probe:jω]] − [[zero:zᵢ]]| / ∏|[[probe:jω]] − [[pole:pᵢ]]|', label: 'Gain from distances' },
      { expr: '[[pole:p = σ ± jω_d]]  ⇒  [[impulse:h(t) ∝ e^{σt} cos(ω_d t)]]', label: 'Response of a pole pair' },
      { expr: '[[boundary:Re pᵢ < 0]] (CT),   [[boundary:|pᵢ| < 1]] (DT)', label: 'Causal stability' },
    ],
    steps: [
      'With the conjugate pair, drag Pole real part toward 0. The impulse response rings longer and the frequency peak sharpens.',
      'Raise Pole imaginary magnitude. The ringing gets faster and the resonant peak moves up in frequency.',
      'Drag Pole real part past 0 and compare both Region of convergence choices before deciding on stability.',
      'Switch Transform plane to Z-transform z-plane, where the unit circle is the boundary. Then choose One real zero and look for a dip.',
    ],
    pitfalls: [
      'Judging stability from the pole positions without the ROC.',
      'Thinking zeros in the right half-plane make a system unstable. They do not. They make it non-minimum-phase.',
    ],
    applications: [
      'A guitar body’s resonances and a building’s sway modes are lightly damped pole pairs.',
      'Notch filters remove 50/60 Hz mains hum by placing zeros on the jω axis or the unit circle.',
    ],
    takeaways: [
      'Poles create resonances and natural modes, and zeros create notches.',
      'The gain at a frequency is the product of distances to zeros divided by the product of distances to poles.',
      'Stability needs poles left of the jω axis (CT) or inside the unit circle (DT), with the matching ROC.',
    ],
    checkHints: [
      'Presentation choices never change the mathematics.',
      '',
      'Resolution changes the drawing, not the signal that the formula describes.',
    ],
    deeper: [
      {
        prompt: 'A CT pole pair moves from −0.1 ± 2j to −1 ± 2j. What happens to the impulse response?',
        options: ['It decays faster and rings at the same rate', 'It rings at a higher frequency', 'It becomes unstable'],
        correct: 0,
        explain: [
          'Correct. The real part sets the decay e^{σt}. The imaginary part, which sets the ringing, is unchanged.',
          'The ringing frequency comes from the imaginary part, which stayed at 2.',
          'The poles moved further left, which makes the system more stable.',
        ],
      },
      {
        prompt: 'What does a zero placed exactly on the jω axis at ω₀ do?',
        options: ['Gives zero gain at ω₀ (a notch)', 'Gives infinite gain at ω₀', 'Makes the system unstable'],
        correct: 0,
        explain: [
          'Correct. The distance from jω₀ to the zero is zero, so |H(jω₀)| = 0.',
          'Infinite gain happens at poles, not zeros.',
          'Zeros never affect stability.',
        ],
      },
    ],
  },
};

/** The lesson that explains what a Studio monitor or inspection tool shows. */
export function studioTheoryLesson(monitor: string, tool: string, domain: 'ct' | 'dt') {
  if (monitor === 'frequency') return tool === 'spectrogram' ? 'stft' : 'dft';
  if (monitor === 'chain') return 'transformations';
  if (monitor === 'convolution') return domain === 'dt' ? 'convolution-dt' : 'convolution-ct';
  if (monitor === 'sampling') return 'sampling';
  if (tool === 'measure') return 'classification';
  if (tool === 'trace') return 'systems';
  return domain === 'dt' ? 'representations' : 'fundamentals';
}

export function lessonTheory(id: string): LessonTheory | undefined {
  return theory[id];
}

/** Throws when a lesson lacks theory or a question is malformed. Used by the test suite. */
export function validateTheory() {
  for (const lesson of lessons) {
    const t = theory[lesson.id];
    if (!t) throw new Error('Missing theory for ' + lesson.id);
    if (!t.bigIdea || t.concepts.length < 2 || t.equations.length < 2 || t.steps.length < 3)
      throw new Error('Incomplete theory for ' + lesson.id);
    if (t.takeaways.length < 2 || t.pitfalls.length < 1 || t.applications.length < 1)
      throw new Error('Incomplete summary for ' + lesson.id);
    t.checkHints.forEach((hint, i) => {
      if (i !== lesson.correct && hint.length < 10) throw new Error('Missing hint for ' + lesson.id);
    });
    for (const q of t.deeper)
      if (!q.options[q.correct] || new Set(q.options).size !== 3 || q.explain.some((e) => e.length < 8))
        throw new Error('Invalid deeper question for ' + lesson.id);
  }
}
