# Signal Studio mathematical validation

The unit suite exercises the same TypeScript functions used by the plot, inspector, workspace, and exports. Run `npm test` in the project directory. The cases use analytic values and hand-indexed sequences, with direct comparisons against the engine's output. They require Node.js with native TypeScript support.

## Numerical reference cases

| Experiment | Independent reference | Verified result |
| --- | --- | --- |
| A 4,096 Hz sine with amplitude 2, DC offset 3, and time reversal, observed on [0, 1] | Full-cycle mean square 3² + 2²/2 = 11 and peak 5 | 11 and 5 |
| Two periods of 2 sin(2πt) on [−1, 1] | Energy 4, mean-square power 2, RMS √2, peak 2 | 4, 2, 1.41421356237, 2 |
| Samples [2, −3, 7] indexed from −1, observed on [−1.4, 1.9] | Include indices −1, 0, 1. Energy 4 + 9 + 49 = 62 and mean square 62/3 | 62 and 20.6666666667 |
| The same sequence on [−3, 3] | Four extra zero samples give mean square 62/7 and preserve energy | 62/7 and 62 |
| Gaussian with amplitude 1.2 and σ = 0.4 on [−4, 4] | Omitted tails are negligible at this tolerance. Full energy is 1.2² × 0.4 × √π | 1.02093341812, absolute error below 10⁻¹² |
| Ramp 2 max(0, t − 0.1) on [−0.5, 1.3] | Energy 4 × 1.2³ / 3 = 2.304 | 2.30400000000, absolute error below 10⁻¹² |
| A 0.5-second rectangular impulse approximation with weight 1.5 | Height 3 and area 1.5 | Integrated area 1.5 using 1,025 points on [−1, 1] |
| CT sum of 1.5 Hz and 1 Hz tones | Common period 2 seconds | 2 seconds |
| DT sinusoid at 3/8 cycles per sample, decimated by 2 | Original period 8, output repeats after 4 samples | 8 and 4 samples |

## Mathematical and interaction regressions

The test suite checks the twelve initial source types, phase units, pulse boundaries, half-open piecewise intervals, zero extension of finite sequences, and off-grid ramp onset. Discrete decimation uses integer index multiplication. Expansion inserts zeros between samples. Fractional DT shifts and ordinary fractional DT scaling raise validation errors.

The graph tests construct and retain a sum, shift it, reverse it, and edit a source amplitude and frequency. The measured descendant is compared at five coordinates with 2 sin(3π(−t − 0.25)) + 0.65 cos(π(−t − 0.25)). Additional cases exercise signed subtraction, multiplication, temporal reflection, and recovery of an asymmetric signal from its even and odd branches.

Classification tests check parity on sample pairs, a negative-time support witness outside the displayed window, the DT ramp's zero-valued onset, the zero-valued Nyquist sine, and power and energy signal families. A bounded search for an integer period reports undetermined when it finds no supported period.

Workspace checks cover undo, redo, grouped parameter edits, divergent history, graph import validation, JSON round trips, independent draft and named saves, corrupted storage, quota errors, integer sample alignment, and quoted CSV column labels. Graph imports reject dangling inputs, cycles, forward references, cross-domain operations, and excessive expanded evaluation cost.

## Scope of the numerical evidence

CT energy, mean-square power, RMS, and absolute peak describe the observation window. The engine uses a closed-form integral for supported CT sinusoidal chains. Other sources and compositions use a uniform grid or Gauss integration across known feature intervals. The peak search includes mapped source breakpoints and peaks. Technical checks include an off-grid impulse 0.00011 seconds wide followed by a shift and time reversal with compression. Rapidly oscillating components can still require a smaller window for a useful estimate. The DT path sums every integer index in the observation window.

For derived signals, an observed repeat or absence of negative-time activity cannot establish an infinite-domain property. The inspector distinguishes analytical family or graph deductions from numerical observations. A common period of composed signals can exceed the fundamental period. The CT impulse source represents a finite-width pulse with a chosen area.

IEEE-754 arithmetic limits the exponent range and precision of extreme inputs. CSV uses empty numeric fields for nonfinite results. The Studio validates graph structure and supported index operations before an imported experiment is used.

The extended catalog was checked at both sides of pulse edges, at the signum origin, and at the removable singularity of the normalized sinc. The seeded-noise tests check negative indices, the high 32-bit index word, sample statistics over 16,384 deterministic samples, CT hold intervals, and reconstruction after JSON restoration. The complex exponential experiment compares each stored projection with an independently evaluated complex phasor.

## Release checks

The release with shared transformation-chain practice passed 166 automated tests, strict TypeScript checking, linting, and the Next.js production build. Native Chromium exercised the directly opened standalone file and the Next.js static export. The static-export check supplied the emitted HTML, CSS and JavaScript to Chromium through its request handler. The local HTTP server also returned a byte-identical index page. The checks constructed and edited a sinusoid, added a second signal, applied a delay and reversal, compared intermediates, inspected points, edited axes, undid and redid graph changes, saved and reloaded an experiment, downloaded its JSON and CSV, imported the configuration, and edited a discrete sequence.

Layout checks covered 1440, 800, 390 and 360 CSS pixels in width. Each of the nineteen learning labs rendered with an interactive control and a plot. The browser completed a knowledge check, recorded a lesson, and returned to the original Studio graph. The browser suite runs locally using the instructions in the project README.

## Instrument reference checks

| Experiment | Expected result and interaction |
| --- | --- |
| 0.5 cos(2π·5t) + 0.5 cos(2π·6t) over four seconds | Two local peaks at 5 and 6 Hz with amplitude 0.5. Chromium probed both bins and checked the exported numerical values. |
| Four-index echo with gain 0.5 | At n = 5, the trace reads the delayed input at n = 1 where it equals 1. Following that input selects its graph node and moves the probe to index 1. |
| Sine over a quarter-cycle | A/B from 0 to 0.25 s gives Δx = 0.25, Δy = 1, secant = 4, energy = 1/8 and RMS = 1/√2. Swapping the cursors preserves energy and slope. |
| One finite DT sample | Equal cursors include the sample once. Energy is its square, RMS is its magnitude, and the secant has zero denominator. |
| Narrow pulses and coherent high-frequency differences | Side-by-side comparisons check feature-aware quadrature, closed-form harmonic differences, grid-aligned zero crossings, one-sided edges and identical traces. Each peak has an evaluated coordinate. |
| Five-tap mean at sample 4 | The value trace exposes all five terms. Their sum agrees with the engine's convolution output. |

Additional regressions cover window endpoints, cancellation and aliases, paired-coordinate witnesses, time-frequency frame alignment, spectrum peaks, CSV parsing, imported record limits, example reproduction and restoration of per-domain instrument settings. The browser tests render real heatmap pixels, change the frequency observation window, follow a parent at its mapped coordinate, and inspect the discrete import preview.

## Transformation-chain checks

- A delay of 0.5 s followed by reversal places the centered triangular pulse's peak at −0.5 s. Reversing first and delaying second puts the peak at +0.5 s. The viewer uses the graph's operation order for both the plot and its source-relative equation.
- A chain that shifts by 3, reverses, scales time by 2, offsets amplitude by 5 and applies gain −2 reduces to y(t) = −2x(−2t−3)−10. Independent graph evaluations check this relation at several times.
- Discrete shifts, decimation and expansion use integer indices. Each correct prediction thumbnail agrees point by point with the engine output, including inserted zeros. Distractors and answers use the same axes.
- Tests cover shared ancestors, repeated binary input slots, finite-window contributions, sparse sequences, high-frequency signals, tiny nonzero values, exact zero, stale predictions after an edit, and graph branches with identical waveform values.
- Browser checks follow a student's own chain from the Studio into the lesson, check and retry predictions, compare both operands before reconstruction, and reopen a practiced discrete experiment in Studio. The transfer preserves its output, active stage, mode and viewport.
