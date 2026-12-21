# Systems, convolution and equations

Four lessons use the Studio generator and operation engines or accept compatible signals from the experiment graph. The numerical routines live in `src/lib/systems/lti.ts` and can run without React.

## Property tests

Six deterministic discrete-time operators cover a gain, a square, a delay, an advance, a two-tap average and an index-dependent multiplier. Superposition and shift tests compare two independent evaluations. Causality and memory tests use pairs of inputs that agree through or at the inspection index. Inverse tests either recover a two-sided input or demonstrate a collision between distinct inputs. The stability probe uses the bounded constant-one input. Algebraic explanations establish the general result. A single matching finite test cannot establish a global property.

## Convolution

Studio and both lessons use `ConvolutionWorkbench`. Its input is a typed binary convolution node. The same pair of finite records supplies the input overlay, signed product, output curve, point calculation and prediction check. The original, reflected and sliding views show the second operand at h(τ), h(−τ) and h(t−τ), or at the corresponding integer indices. In Predict mode, the output plot shows checked positions and the current answer is revealed on a correct prediction or explicit request.

In continuous time both operands are cropped to [a,b], sampled at cell midpoints, held constant over each cell, and zero-extended. At any output time, the workbench integrates the actual overlap widths of the held cells. Sliding between knots produces partial-cell areas and a piecewise-linear output. For the worked unit pulse on [0,1] and biphasic kernel, at t = 0.5 s the positive area is 0.5 and the negative area is −0.25, giving y(0.5) = 0.25. General continuous inputs are approximated. Increasing the record length captures longer tails, while increasing the cell count resolves narrower features.

In discrete time, x[k] is paired with h[n−k] at integer k. The output is the full sum of products of the finite, zero-extended records. The worked input starts at −1 with values [1, 2, −1]. The kernel starts at 0 with values [1, −0.5]. At n = 1 the two nonzero contributions are 2 × (−0.5) and (−1) × 1, giving y[1] = −2. The lesson supports 1–64 editable samples per input, signed first indices and importing Studio samples over [−6,6]. Explore also compares commutativity, associativity, distributivity, identity and shifting.

## Equations and blocks

Continuous examples are a first-order low-pass and a second-order oscillator. The input-driven transient uses fixed-step fourth-order Runge–Kutta. Independent closed forms supply the zero-state impulse response, including underdamped, critically damped and overdamped cases. A frequency probe evaluates the transfer magnitude for stable parameter selections. The solver starts at t = 0, using the selected initial position and, for second order, velocity.

The discrete recurrence uses one or two real poles, with explicit previous output samples as initial conditions. Its zero-state impulse response uses the discrete unit impulse. Poles on or outside the unit circle disable the interpretation as a BIBO-stable steady-state frequency response.

The equations lab also draws its poles on the s-plane or z-plane. Dragging a pole edits the equation: a first-order CT pole at σ sets τ = −1/σ, and a second-order pair sets ω₀ and ζ, with a pair near the real axis read as critical damping. In discrete time the real poles are the coefficients a and b. **Listen to the filter** plays a listening input and the zero-state output, one after the other for A/B comparison. White noise through a low-pass loses its hiss, and a DT pole near −1 brings out the highest frequencies.

The two-block editor supports cascade, parallel addition and negative feedback with a one-step return delay. Discrete blocks provide gain, delay, accumulation and backward difference. Sampled continuous blocks use a gain, trapezoidal integration and backward differentiation. These sampled blocks start with zero history. The derivative's first displayed value is set to zero.

The tests check nonzero origins, each discrete convolution frame, finite convolution identities, triangle overlap, a causal exponential pair, counterexamples for the property tests, analytic continuous responses across damping regimes, recurrence pole powers and block connections.

## Numerical operations in the Studio graph

Open the inspector's Operations tab and expand **Advanced operations**. The graph records the following operators together with their original inputs, numerical parameters, base interval, and quadrature resolution. Source edits propagate through these nodes. Saving and restoring JSON reproduces the numerical tables and CSV samples.

- **Centered derivative** estimates a continuous derivative from samples at t − h and t + h. The validator requires a known smooth source or a smooth composition. Ramps with corners, jumps, pulse edges and distributional derivatives are outside the supported derivative class. The evaluator reports an undefined sample if the two probes cannot be distinguished numerically.
- **First difference** returns x[n] − x[n−1] for a discrete sequence.
- **Windowed integral** approximates the input by uniform midpoint-held values inside [a,b], with zero outside. It integrates this model exactly from the anchor to the requested coordinate. The result is piecewise linear, and both tails hold their accumulated value.
- **Windowed accumulation** uses the exact integer samples within [a,b] and zero outside. With an anchor m it computes P[n] − P[m−1], where P[n] sums the zero-extended input through n. This definition gives signed accumulation to the left of the anchor.
- **Periodic extension** repeats the half-open base interval [o,o+T). Discrete periods and origins must be integers. The given T is a period. The base waveform can repeat on a shorter period.
- **Windowed convolution** zero-extends both inputs after cropping to the declared interval. DT returns the full finite convolution over integer indices. CT first reconstructs each input with equal-width midpoint-held boxes and calculates the convolution of these reconstructions using triangular box overlaps. The result has piecewise-linear segments and support inside [2a,2b]. Narrow input features can fall between quadrature points. Increase the cell count and compare results.

Numerical tables support up to 512 cells or integer samples. Expensive graphs also share an arithmetic work limit. A compiled accumulator uses prefix sums. A convolution table can be reused after checking its bounds and input samples. Display sampling, analysis and CSV export evaluate the same graph.
