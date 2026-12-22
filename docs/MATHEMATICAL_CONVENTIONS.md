# Signal Studio mathematical conventions

## Coordinates and parameters

Continuous time uses seconds. Frequency uses cycles per second (Hz), and angular frequency is 2π times frequency. Discrete time uses integer index n. Its frequency uses cycles per sample, so frequencies differing by an integer produce identical complex phase progressions. Phase controls use degrees and are converted to radians for evaluation.

Each experiment is a directed acyclic graph. A source stores its generator and numerical parameters. A unary operation references one input ID and a binary operation references two ordered input IDs. Changing an upstream parameter recalculates every descendant. Graph equations use the symbols of their immediate inputs, allowing each intermediate expression to be inspected separately. A graph may contain both time domains. Each operation requires inputs in its output domain.

## Sources

The variable q below denotes t or n. A denotes amplitude, c a center or onset, W a positive full width, φ a phase in radians, f a frequency, and r a rate.

| Source | Definition |
| --- | --- |
| Sine, cosine | A sin(2πfq + φ) or A cos(2πfq + φ) |
| Exponential | A exp(rq) for all q. A decaying exponential grows toward negative infinity when r < 0. Multiply by a step to impose a causal onset. |
| Step | A for q ≥ c and 0 elsewhere |
| Ramp | A max(q − c, 0) |
| CT impulse approximation | A/W on the interior of a rectangle of width W centered at c. Its area equals A. The chosen finite width directly affects its peak and energy. An ideal Dirac distribution has no ordinary point values or finite squared energy. |
| DT impulse | A at n = c and 0 at every other index |
| CT rectangular pulse | A for absolute distance from c below W/2, A/2 at each boundary, and 0 outside |
| DT rectangular pulse | A at integer indices whose absolute distance from c is at most W/2 and 0 elsewhere |
| Triangular pulse | A max(1 − 2 abs(q − c)/W, 0). W is the full base width. |
| Gaussian | A exp(−(q − c)²/(2σ²)) with σ > 0 |
| Linear chirp | A sin(2π(fq + rq²/2) + φ). The instantaneous frequency in continuous time is f + rq. |
| Quadratic chirp | A sin(2π(fq + kq³/3) + φ). The instantaneous frequency in continuous time is f + kq², so the sweep starts slowly and speeds up. k is in Hz/s² (CT) or cycles/sample³ (DT). With k = 0 it is a sine. |
| Piecewise affine | Each row contributes m q + b on its half-open interval [start, end). Unspecified coordinates evaluate to zero. Intervals must be sorted and disjoint. |
| Manual sequence | The first list entry is at the chosen integer start index. All indices outside the list evaluate to zero. |

A DT source center or onset, a manual start index, and DT piecewise boundaries must be integers. Width and Gaussian standard deviation control shape and may be real.

## Operations and order

| Operation | Output |
| --- | --- |
| Amplitude scaling | a x(q) |
| Amplitude shifting | x(q) + b |
| Delay by d | x(q − d), so a positive d moves events later |
| Reversal | x(−q) |
| Time scaling | x(aq), with nonzero a. Absolute values greater than one compress time. Negative a includes reversal. |
| Discrete expansion by L | x[n/L] on multiples of positive integer L, with zeros at all other indices |
| Composition | x(q) + h(q), x(q) − h(q), or x(q) h(q) |
| Even part | (x(q) + x(−q))/2 |
| Odd part | (x(q) − x(−q))/2 |

A discrete shift accepts an integer. Discrete time scaling accepts a nonzero integer and samples x[an]. A positive scale greater than one performs decimation. Zero-insertion expansion is available as a separate operation.

Order matters. Delaying by d and then reversing gives x(−q − d). Reversing first and then delaying gives x(d − q).

## Sampled data and numerical estimates

- **Plot and CSV.** Continuous CSV samples lie on a uniform endpoint-inclusive grid. The plot additionally samples mapped pulse edges, breakpoints, and Gaussian peak neighborhoods. Closely spaced one-sided points make discontinuities visible. Continuous functions with fine oscillations can still look aliased at low rendering resolution. Discrete plots and CSV include each integer from ceil(xMin) through floor(xMax), inclusive.
- **Energy over a window.** In continuous time the estimate approximates ∫ |x(t)|² dt. For single sinusoids and their supported unary transforms, closed-form harmonic moments capture finite-window energy even if the plotting grid locks onto zero crossings. Very short phase arcs and other smooth signals use a 4,097-point composite trapezoidal rule. When known breakpoints or peaks occur within the window, the engine splits the interval at those coordinates and applies two-node Gaussian quadrature on open subintervals. Values at isolated jumps have zero integration weight. Sharp regions inherited through shifts, reversal, scaling, and composition propagate to this partition. In discrete time energy is the sum of squared magnitudes over the included indices.
- **Average power and RMS.** CT power divides window energy by elapsed duration. DT power divides by the number of observed samples. RMS is the square root of that mean square. A DT window containing no indices has zero summed energy and undefined mean square, peak, and RMS.
- **Peak.** The engine checks extrema analytically on supported harmonic arcs. Other peak estimates use the largest absolute value among sampled points and known feature coordinates. Finite resolution can miss extrema. Narrower observation windows can improve numerical estimates for rapidly varying signals.
- **Classification.** Source classifications use analytical rules for their families, including nonzero localized energy signals, sinusoids, and the zero signal. A finite-window energy, power, or symmetry estimate describes that finite experiment. Derived signals without supported global classification rules retain the real, deterministic classification.
- **Period.** A CT sinusoid of nonzero frequency has fundamental period 1/abs(f). A DT sinusoid has a verified short integer period when Nf is an integer to floating-point precision. The rational-relation search considers N up to 4,096 and accounts for constant and zero sequences. “A period” on a composition or decimated sequence reports a valid recurrence that may be a multiple of the fundamental period. Unsupported derivations and inconclusive searches display “Undetermined.”
- **Symmetry.** The classifier compares x(q) with x(−q) and −x(−q) at sampled coordinate pairs. Its numerical tolerance is 10⁻⁸ times the largest paired magnitude. A zero-valued observation window can be consistent with both symmetries. The explicitly constructed even and odd components have their symmetry by definition.
- **Causality.** A causal signal is zero at every negative coordinate. Supported source families use their known support. A derived signal with a nonzero negative sample supplies a witness of noncausality. An absence of such samples leaves global causality unverified.

The engine uses JavaScript double-precision floating point. Extreme parameters may overflow, round distinct coordinates together, or underflow exponential tails. Finite computations cannot resolve arbitrarily high frequencies. CT plotting accepts 2–65,536 regular samples. DT displays enumerate up to 16,384 indices per observation window. Graphs are limited to 128 nodes, 64 levels, and an expanded evaluation cost of 2,048 operations per point. Breakpoint discovery is bounded to protect interactivity on heavily branched experiments.

## Implementation map

The React-independent modules live in `src/lib/signal-engine`.

| Module | Responsibility |
| --- | --- |
| `types.ts`, `graph.ts` | Typed signal representation, graph validation, and evaluator compilation |
| `generators.ts` | Source catalog, parameter descriptors, validation, and generating functions |
| `transformations.ts`, `composition.ts` | Unary and binary signal operations |
| `equations.ts` | Symbolic rendering from the same graph |
| `analysis.ts`, `harmonics.ts` | Window statistics, period rules, symmetry, causality, and classification |
| `features.ts`, `numerical.ts` | Mapped landmarks, sampling, quadrature, and compensated accumulation |
| `visualization.ts` | Pure graph-to-point adapter for the interactive plot |

## Additional canonical sources

| Source | Definition and parameters |
| --- | --- |
| Constant | A at every time or index |
| Parabolic ramp | ½ A max(0, t − c)². The factor ½ makes it the integral of the unit ramp for A = 1 and c = 0. |
| Signum | A sgn(t − c), with sgn(0) = 0 |
| Normalized sinc | A sinc((t − c)/w), sinc(u) = sin(πu)/(πu) and sinc(0) = 1. Positive w sets the spacing of the zero crossings. |
| Pulse train | Amplitude A when (t − c) mod P < dP and zero otherwise. P is positive, d is a fraction in [0, 1], and c is a rising edge. |
| Uniform noise realization | A(2U − 1), where U is a reproducible, midpoint-rounded sample in (0, 1). The absolute value is bounded by A. |
| Gaussian noise realization | A√(−2 log U₁) cos(2πU₂), using two counter-hash streams. A is the nominal standard deviation. |

DT sources use integer indices in place of t. Pulse-train periods are positive integers in DT and real-valued seconds in CT. The train includes its rising edge and excludes its falling edge. When all integer residues fall inside the duty interval, the DT train is constant. A sinc at integer indices with unit zero spacing and integer center takes a single nonzero sample at its center.

Noise graph nodes store an unsigned 32-bit seed, a nonnegative scale, and, in CT, a positive hold duration h. The engine hashes the seed with the signed integer index. The high and low words of the index participate, allowing deterministic random access to indices throughout the JavaScript safe-integer range. DT uses the sample index n. CT uses floor(t/h) and holds that value throughout each half-open interval [kh, (k+1)h). Panning, reversing time, evaluating branches in another order, and JSON restoration all reproduce the same realization. The CT model represents a held pseudorandom sequence. Coordinates in the same hold interval always share their sample. The indexable pseudorandom approximation uses finite-precision uniforms. In particular, the Gaussian amplitude is bounded by A√(2 log(2³³)), about 6.77A. The long-run realization classification and fundamental period are undetermined. The inspector reports finite-window measurements.

The plotting adapter locates hold boundaries, pulse edges, sinc lobe features and the parabolic or signum onset inside the current observation window. A repeated feature family spanning more than 2,049 candidate locations falls back to the bounded base grid. Zoom in to resolve densely packed features.

A complex exponential A exp((σ + j2πf)t + jφ) can be stored as a pair of real graph projections. For a nonzero growth rate, the cosine and sine components multiply the same exponential envelope node. The projections remain selectable and exportable. Phase in the Studio's controls is measured in degrees. Composition of scalar graph nodes follows real-valued arithmetic.

## Periodic waves, carriers and spectral windows

For the three bipolar periodic waves, let u be the fractional cycle position ((x − c) mod P) / P in [0, 1). The coordinate x is time in seconds for CT or an integer index for DT. The period P is positive and must be an integer for DT. The cycle origin c can be shifted independently of amplitude.

| Signal | Definition |
| --- | --- |
| Square wave | +A for u < duty and −A otherwise. Duty ranges from zero to one. The default half-duty waveform changes from +A to −A halfway through each cycle. |
| Sawtooth | A(2u − 1). At the start of the next cycle the waveform jumps to −A. |
| Triangle wave | A(1 − 4 abs(u − 1/2)). The minimum occurs at the cycle boundary and the maximum halfway through the cycle. An odd-length DT period may place the continuous maximum between two indices. |
| Damped sine | With r = x − c, the value is zero for r < 0 and A exp(−d r) sin(2πfr + φ) for r ≥ 0. The decay rate d ≥ 0 is per second or per sample. Right-sided signals with negative onset can have nonzero values at negative coordinates. |
| Two-tone | A₁ sin(2πf₁x + φ₁) + A₂ sin(2πf₂x + φ₂). Each tone has its own amplitude, frequency and phase. Equal-amplitude tones at neighboring frequencies produce beats. |
| Wave packet | With r = x − c, A exp(−r²/(2σ²)) cos(2πfr + φ). The cosine phase is measured at the center of the Gaussian envelope. σ is positive. |
| Hann window | Use α = 0.5 and β = 0.5 in the window formulas below. |
| Hamming window | Use α = 0.54 and β = 0.46. Its endpoints have value 0.08A. |

For CT, a window of width W > 0 and center c has value A[α + β cos(2π(x − c)/W)] for abs(x − c) ≤ W/2, and zero outside its support. For DT, k = n − start. A symmetric window has A[α − β cos(2πk/(N − 1))] on k = 0,…,N − 1 and zero elsewhere. A one-sample window has value A. The length-two symmetric Hann window is identically zero. The spectral-analysis windows and Fourier-series presets call the same implementations as Studio.

Frequencies are in Hz or cycles per sample and input phases use degrees. Two-tone analysis combines aliased DT frequencies into sine and cosine coefficients and handles DC, Nyquist and cancelling components. It reports a common period when the frequencies have a supported small-integer relation. Unresolved relations receive an undetermined result. The displayed frequency separation is distinct from the fundamental frequency of the sum.

CT two-tone energy uses the finite-interval product-to-sum integral. CT damped-sine energy integrates the squared exponential and oscillatory terms over the intersection of the window and the right-sided support. In nearly cancelling cases the engine can evaluate the residual numerically. Numerical peak estimates and plots sample the observation window and known turning points, discontinuities, or envelope boundaries. DT energy and peak include every integer sample in the window. Narrowing the observation window or increasing rendering resolution can make rapid oscillations easier to inspect.

## Listening

Lab frequencies of a few hertz are below the range of hearing, so playback maps signal coordinates onto audio time. The mapping is pure and lives in `src/lib/audio/render.ts`.

- **Continuous time.** A clip plays at a speed factor S of 1, 10, 55, 110 or 220 (default 110; the real-world examples start at 1×, real time, or 10× for EEG). Audio sample k evaluates x(t₀ + k·S/16,000) for k = 0 … 23,999, so 1.5 s of audio covers 1.5·S seconds of signal. Playback starts at the left edge of the view, t₀ = xMin, and continues past its right edge. A component at f Hz sounds at S·|f| Hz: at 110×, 1 Hz sounds at 110 Hz.
- **Discrete time.** One sequence sample becomes one audio sample at 4,000, 8,000 or 16,000 samples/s (default 8,000), starting at n₀ = ceil(xMin). A normalized frequency ν cycles/sample sounds at |ν − round(ν)| times the rate, so 0.25 cycles/sample sounds at 2,000 Hz at the default rate.
- **Level.** Each clip has its mean over the clip removed, because speakers cannot reproduce a constant offset. Clips that play together for an A/B comparison share one gain, which brings the larger peak to 0.5 (−6 dBFS), so a quieter output still sounds quieter. Each clip then gets a 10 ms raised-cosine fade at both ends. The output stage applies the volume (0–1) and a tanh soft clip above |x| = 0.8, which only acts when the volume is near full. A clip whose peak falls to 10⁻¹² of its scale is reported as constant rather than played. An undefined or unbounded sample stops playback with a message.
- **Sampling.** The sampling lab scales both the input and the sample rate by S, so a 7 Hz input sampled at 8 samples/s sounds at 770 Hz and its 1 Hz alias at 110 Hz. The reconstruction clip uses the selected method on the captured samples.
- **Equations.** The equations lab plays the zero-state response to a listening input: the driving input, a band-limited sawtooth with a 110 Hz audible fundamental, or seeded white noise. Continuous systems use the lab's fixed-step fourth-order Runge–Kutta solver with one step per audio sample. Discrete systems run the recurrence in blocks of 4,096 samples that carry the state across block boundaries. A system that is not BIBO stable has no output clip.

## Short-time Fourier transform

The Studio spectrogram and the time–frequency lesson share `src/lib/transforms/stft.ts`.

- **Windows.** Symmetric generalized cosines of length L: w[n] = a₀ − a₁cos(2πn/(L−1)) + a₂cos(4πn/(L−1)) for n = 0 … L−1, with (a₀, a₁, a₂) = (1, 0, 0) rectangular, (0.5, 0.5, 0) Hann, (0.54, 0.46, 0) Hamming and (0.42, 0.5, 0.08) Blackman. L < 3 always uses rectangular weights.
- **Frames.** Frame m starts at sample mH, where the hop is H = max(1, floor(L(1 − overlap))). If the last full frame stops short of the record's end, one more frame ending on the last sample is added. Frame time is the frame's centre, start + (L − 1)/(2·rate).
- **Amplitude.** Each frame is zero-padded to N ≥ L points and transformed with the negative-exponent FFT. Bin k shows 2|X[k]|/Σw (|X[k]|/Σw at DC and Nyquist), so a steady tone of amplitude A reads A at its bin whatever the window. Zero-padding interpolates the picture and does not improve resolution.
- **Dynamic range.** The dB colour scale runs from the largest cell down by the chosen range (40–120 dB), never below −120 dB re 1.
- **Window figures.** Coherent gain Σw/L, equivalent noise bandwidth L·Σw²/(Σw)² bins, the first null and the highest side lobe are measured numerically from a 64×-padded window spectrum. Bins are fₛ/L. The time spread is the frame duration L/fₛ, and two equal tones merge when they are closer than about the first-null distance, so the product of time spread and bandwidth is fixed by the window's shape.
- **Lesson signals.** The time–frequency lesson samples 2 s at 1,000 Hz with seeded noise 60 dB below the signal, so dynamic range has something to reveal, and pads every frame to 1,024 points. The chirp verdict names the window length at which the sweep within one frame, ḟ·L/fₛ, equals the main-lobe width k·fₛ/L: L = fₛ√(k/ḟ).

## Phase, group delay and linked coordinates

- **Phase.** ∠H = atan2(Im H, Re H). The plotted phase is unwrapped along the 301-point frequency grid (0–7 rad/s in continuous time, 0–π rad/sample in discrete time) by removing jumps of more than π between neighbouring samples. A frequency where H = 0 has no phase.
- **Group delay.** τ(ω) = −d∠H/dω, evaluated in closed form from the roots rather than by differencing. With e = jω and e′ = j in continuous time, or e = e^{jω} and e′ = j·e^{jω} in discrete time, τ(ω) = Σ_poles Im(e′/(e − p)) − Σ_zeros Im(e′/(e − q)). It is measured in seconds or samples and is undefined on a root, or when the region of convergence excludes the frequency axis. The discrete sum includes the zeros at the origin that make the transfer function proper.
- **Linked cursors.** Plots that share an axis name share one hover coordinate. A discrete plot rounds it to the nearest integer, and a plot hides a shared cursor that falls outside its range. Clicking the spectrogram's record strip selects the frame whose centre is nearest. The shaded band covers that frame's samples, start through start + (L − 1)/rate. Clicking a spectrum selects bin round(f/Δf).
- **Phase markers.** Hovering φ in the fundamentals lesson marks the shift of x(t) = A·sin(2πft + φ) or A·cos(2πft + φ). The phase is wrapped to (−180°, 180°], and the reference feature moves to t = −φ/(2πf), a rising zero crossing for a sine or a crest for a cosine.

## Exported programs

Python, MATLAB and LaTeX exports use the conventions above. Continuous signals are functions of t in seconds and discrete signals are functions of the integer index n; phases are converted from degrees where they are used. Jumps take the value at the discontinuity that the engine uses. Spectra use the negative-exponent FFT, the same window samples and the one-sided amplitude 2|X[k]|/Σw, with |X[k]|/Σw at DC and Nyquist. Spectrograms use the frame length, hop and transform size resolved in the Studio. Windowed operations use the node's own record and step.

## Challenge grading

A prediction is compared with the hidden values of the target signal.

- **Tolerance.** A value is accepted when its error is at most the tolerance (2%, 5%, 10% or 20%; 5% by default) times the size of the true value, or one step of its slider if that is larger.
- **Phase.** The error is the distance around the circle, and the tolerance is a fraction of 180°.
- **Onset of a periodic wave.** The error is measured modulo the period, and the tolerance is a fraction of half a period.
- **Discrete counts.** A sample index or count must be exact. A discrete pulse width or duty cycle is accepted when it draws the same samples.
- **Equivalent descriptions.** Different parameters can draw the same signal: −A with φ + 180° for a sinusoid, the complementary duty cycle for an inverted square wave, or two tones in the other order. The prediction is graded against the equivalent description that matches it best.
