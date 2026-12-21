# Fourier, sampling, and modulation laboratories

The Learning Lab accepts compatible Signal Studio graph nodes in its CT and DT input selectors. Selecting a named preset gives the student a reproducible starting point without editing the workspace. The laboratory components read source functions from the Studio engine. Fourier routines, windows, sampling, and filters live in the React-independent module `src/lib/transforms/spectral.ts`.

Experiment assembly, readouts, record selection, and plotted arrays are computed in the pure module `src/lib/transforms/spectral-experiments.ts`. React memoizes these scenarios when users change display components.

## Moving between representations

The harmonic mixer uses one-sided real cosine amplitudes and phases in degrees. Each nonzero real harmonic of amplitude A and phase φ has a conjugate pair of series coefficients with magnitude A/2 and phases ±φ. The audio preview shifts every component to 110 times its plotted frequency, preserves relative phases, and applies a common gain and short fades. The Studio handoff retains the frequencies shown on the plot.

Pinned CTFT and DTFT references hold the original signal, record bounds, and plotted coefficients. Selecting a frequency evaluates both records at the same physical frequency, even between plot samples. The CTFT uses the same trapezoidal quadrature as the plotted transform, and the DTFT sums the stored sequence at its original signed indices. Switching units uses ω = 2πf. Direction and length on the complex plane represent phase and magnitude on a shared scale. Wrapped-phase lines break at the branch cut and phase readings are omitted near zero.

The DFT bin inspector shares its construction with Studio's one-sided spectrum. At bin k it accumulates the windowed sample at position m times exp(−j2πkm/N), where N includes padding. The running sum ends at the unnormalized coefficient. Studio's one-sided amplitude applies the window normalization and doubles interior positive-frequency bins. DC and the even-length Nyquist bin retain unit gain. Phase uses the start of the acquired record as its origin.

The four practice decks rotate through 13 exercise families. The worked calculation and response plot appear after a correct submission or a reveal. The tab keeps practice state separately for each lesson. Valid submissions count toward the course's attempt total. A correct first submission without a hint also passes the lesson check.

## Experiments

| Lesson | Student experiment | Quantitative check |
| --- | --- | --- |
| Fourier series | Periodically extend one Studio interval or choose a square, pulse train, triangle, sawtooth, half-wave sine, or full-wave sine. Sweep the harmonic order, inspect a coefficient, and overlay its harmonic with the partial sum. Switch between CT and DT. | Compare complex coefficients, DC, series spacing, and reconstruction, including the single Nyquist coefficient for even DT periods. |
| Continuous-time Fourier transform | Change a pulse width, delay, time cutoff, or frequency cutoff. Compare the original signal with its finite-band inverse and inspect magnitude, phase, real, or imaginary parts. | Compare the zero-frequency transform with the signed time integral. A Gaussian supplies a smooth reference with known transform. |
| Discrete-time Fourier transform | Edit a finite sequence and its first index, or capture a Studio interval. Inspect two periods of the spectrum and invert over one period. | Observe 2π-periodicity, DC gain, phase shifts, and maximum inverse error. |
| DFT and FFT | Capture a test tone, editable sequence, or Studio record. Select the observation length, symmetric window, padding, and direct or fast algorithm. Plot bins on the underlying DTFT. | Inspect leakage and bin spacing. Compare inverse values with the exact padded, windowed record. |
| Time–frequency analysis | Choose a linear or quadratic chirp, two close tones with two clicks, or tone bursts. Set the window shape, length (16–512 samples), overlap and dB dynamic range, and compare a second window length on the same time axis. Toggle the true frequencies drawn over the spectrogram and zoom the frequency axis. | Frame duration L/fₛ, bin spacing fₛ/L, the merge distance from the measured main lobe and the duration × bandwidth product. Tones 15 Hz apart split from 128 samples upward; clicks 40 ms apart split below 40 samples. Plain-language verdicts state which features the current window can separate. |
| Frequency response | Drive a low-pass, high-pass, band-pass, or band-stop FIR with a tone or a Studio sequence. Change filter length, cutoff, and probe frequency. | Read magnitude and phase at the probe and inspect the actual convolution output. The linear phase slope corresponds to a group delay of (M−1)/2 samples away from response zeros. |
| Sampling | Choose the built-in cosine or a CT graph node. Set rate or period, duration, and reconstruction method. Predict the folded tone or the strongest measured bin. | Check the one-sided spectrum in Hz. Compare the input, sample markers, and reconstruction, then inspect the RMS error and the contribution of an individual sample. Studio and the lesson share this view. |
| Modulation | Multiply a tone, two-tone signal, or Studio input by a cosine carrier. Adjust carrier frequency and gain. Add a DC bias to study conventional AM and envelope reversal. | Track the sidebands in the measured finite-record spectrum against the predicted sum and difference frequencies for a single message tone. |

## Conventions

The angular-frequency CTFT uses X(jω) = ∫x(t)e^(−jωt)dt with ω in rad/s. Its inverse uses the 1/(2π) factor. The DTFT uses the finite record sum X(e^jω) = Σx[n]e^(−jωn), including each sample's absolute integer index. Its inverse integrates over one 2π period with the same reciprocal factor. The modulation spectrum is plotted against f = ω/(2π) in Hz.

The DFT uses the negative exponent and no forward normalization. The inverse divides by N. The independently implemented radix-2 FFT applies bit-reversal and iterative butterflies to compute the same DFT. Window choices use length L and denominator L−1 in the symmetric cosine windows. Zero padding appends zeros after windowing. The displayed real inverse assumes the spectrum of a real record.

Continuous Fourier series coefficients use midpoint quadrature on [0, T). DT series coefficients divide a one-period DFT by the period in samples. A harmonic pair k, −k contributes a real sinusoid, with cosine coefficient 2 Re(cₖ) and sine coefficient −2 Im(cₖ). DC and the even-length DT Nyquist term are unpaired. A chosen repetition interval may be a multiple of the fundamental period.

The filter examples use odd-length, symmetric Hamming-windowed sinc impulse responses, shifted to integer indices 0 through M−1. The low-pass and band-stop designs normalize at DC, the high-pass at Nyquist, and the band-pass at its center. Filtered samples include the input prehistory required by the finite convolution.

## Approximation boundaries

- A finite CT record approximates the forward integral, and a finite displayed frequency span approximates inversion. The numerical CTFT uses 768 equal subintervals in the CTFT lab. Arbitrarily narrow edges and rapidly oscillating signals can exceed this resolution. Ideal impulse distributions and ideal line spectra require separate analytical conventions.
- Each finite DT record is zero-extended for its DTFT. Truncating an infinite-duration Studio sequence changes its spectrum. Magnitude and wrapped principal phase use an explicit angular-frequency axis. Phase is omitted below a relative magnitude threshold of 10⁻⁹.
- The sample spectrum uses the finite record from time zero up to the observation endpoint, excluding that endpoint. Rectangular-window FFT bins can miss an off-bin tone’s exact frequency. The analytic alias of a known tone and the location of the strongest measured bin are reported separately. A constant nonzero record produces DC. A silent record has no line.
- The waveform comparison offers finite-radius sinc interpolation, linear interpolation, and zero-order hold. Sinc uses neighboring samples beyond the displayed interval. Two analog signals with identical samples give the same reconstruction for a given method. An analog anti-alias filter limits out-of-band energy before sampling.
- The practical FFT lab compares a direct DFT with a radix-2 implementation and reports inverse error. The butterfly inspector reads the actual working array at adjacent radix-2 stages of the current padded record. Its twiddle factor, input pair, and two output values update when the stage or pair changes.

## Fourier property experiments

Open **Explore transform properties** in either transform lab. Choose an identity to display the original and operated complex signals, the directly measured transform, its independent prediction, and the maximum absolute complex residual. The component control selects magnitude, wrapped principal phase, real part, or imaginary part. Parseval compares integrated energies across the time and frequency domains.

The CT reference is x(t) = g(t) + (j/2)g(t−1/2) with g(t) = max(1−abs(t), 0). Its transform follows from G(ω) = sinc²(ω/(2π)). A narrower triangle supplies h. Time-domain integration uses the full compact support whenever the operated signal has finite duration. For duality, the measured integral truncates the infinite spectral tail of X(t). For pointwise multiplication, the predicted frequency convolution truncates the integrand on a wider frequency interval. Both bounds are shown in the experiment. The differentiation experiment estimates x′ by a centered difference. The integration experiment differences two compact pulses to enforce zero DC and uses the limiting quotient at ω = 0.

The DT reference is a finite complex record on n = −2,…,2. A second real record starts at n = 0. Discrete convolution includes every nonzero sample. Product and Parseval checks integrate over one DTFT period. Downsampling includes the sum of all aliased spectra. Expansion inserts zeros and evaluates X(Lω).

| Domain | Available identities |
| --- | --- |
| Both | Linearity, delay, modulation by a complex exponential, reversal, conjugation, convolution, pointwise multiplication, and Parseval |
| Continuous | Nonzero real time scale, transform duality, time derivative, and zero-DC integration |
| Discrete | Integer decimation, zero-insertion expansion, first difference, finite cumulative sum, and 2π frequency periodicity |

## Reference checks

Run `node --test tests/spectral.test.ts` from the project directory. The suite checks Gaussian CTFT values and inversion, absolute DT indices, inverse DTFT, analytic DFT bins, FFT/direct agreement, window and padding conventions, signed Fourier coefficients, DT Nyquist uniqueness, FIR gain and phase, signed aliasing, sinc cardinality, and cosine modulation sidebands. The property suite in `tests/fourier-properties.test.ts` checks both domains, signed scale and delay, the duality factor, residual bounds, and energy integrals.

The scenario suite in `tests/spectral-experiments.test.ts` exercises the same readouts, Studio graph inputs, plot data, and intermediate FFT butterfly values as the interface.

Run `node --test tests/sampling-{lab,workspace}.test.ts` to check folded frequencies, finite-record spectra, interpolation at the sample instants, phase cancellation, and experiment restoration. The browser suite also exercises the prediction, retry, and lesson handoff controls in both display sizes.
