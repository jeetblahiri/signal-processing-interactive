# Rational system laboratories

The Laplace, Z-transform, and pole–zero lessons share one bilateral rational-transform engine. The model accepts first- and second-order denominators, real or conjugate poles, and one optional real numerator zero in second-order systems. Students can drag roots, use sliders, or edit the monic denominator coefficients. Each valid region of convergence selects its own impulse response.

## Conventions

Laplace-domain systems use H(s) = K∏(s − q)/∏(s − p). These systems are strictly proper. A simple pole contributes A e^(pt) for t ≥ 0 in a right-sided branch or −A e^(pt) for t < 0 in a left-sided branch. A repeated pole adds a t multiplier. The branch convention chooses one endpoint value at t = 0. The engine reuses Signal Studio's exponential, impulse, and quadrantal sinusoid generators.

Discrete systems use H(z) = K∏(1 − qz⁻¹)/∏(1 − pz⁻¹). Multiplication by the appropriate power of z gives the finite zeros and poles displayed on the plane, including zeros at the origin. Equal polynomial degrees produce a direct Kronecker impulse. The inverse of 1/(z − p) is p^(n−1) on n ≥ 1 for the outer branch and −p^(n−1) on n ≤ 0 for the inner branch. Differentiating with respect to p produces the repeated-pole inverse. These formulas preserve the sample at n = 0, including cancellation between left-sided modes and the direct term.

The ROC excludes each surviving pole. In continuous time its boundaries depend on pole real parts. In discrete time its boundaries depend on pole magnitudes. The outer/rightmost region gives the causal realization. A mixed region gives right-sided modes below its lower boundary and left-sided modes above its upper boundary, including equality with either boundary. BIBO stability requires the imaginary axis or the entire unit circle, respectively, to lie in the ROC. Only stable choices display an ordinary frequency response. The differential or difference equation is shared by the possible bilateral realizations.

For a conjugate pair σ ± jωd, the CT display reports the natural frequency √(σ² + ωd²) and damping ratio −σ/√(σ² + ωd²). The DT display reports pole radius and angle. Changing the coefficients recalculates both roots. The model cancels exactly coincident pole–zero factors before assigning ROC and stability. Statements about stability concern the input–output transfer function.

## Direct manipulation

Drag any pole or zero, or focus it and use the arrow keys. A conjugate partner follows its root. Roots snap to 0.01. The plane shades the region of convergence and reports BIBO stability as the roots move, and the impulse response updates on every frame. While the system is stable, a frequency probe ◆ sits on the jω-axis or the unit circle, with a vector from every root to it. |H| is the gain times the product of zero-vector lengths divided by the product of pole-vector lengths. ∠H is the sum of zero-vector angles minus the sum of pole-vector angles. The magnitude, unwrapped phase and group delay charts share the probe and a hover cursor, and a pole pair near the axis shows up as a peak in |H| and in the delay at the same frequency.

## Reproducible experiments

| Choice | Validated consequence |
| --- | --- |
| CT pole −1, right-sided ROC | h(t) = exp(−t) for t ≥ 0 and H(j) = (1 − j)/2 |
| CT poles −1 and +1, region −1 < Re(s) < 1 | Stable, two-sided h(t) = −exp(−abs(t))/2 |
| CT poles −0.5 ± 2j, right-sided ROC | h(t) = exp(−t/2) sin(2t)/2 on t ≥ 0 |
| DT pole 0.5, outer ROC | h[0] = 1, DC gain 2 and gain 2/3 at π |
| DT poles 0.45 and 1.8, zero −0.25, annular ROC | A direct bilateral sum of h[n] agrees with H(exp(jω)) at five frequencies |
| DT repeated poles 0.55, or the pair 0.5 ± 0.55j | The causal inverse satisfies the denominator's difference equation on n ≥ 2 |
| DT outward pole 1.3 cancelled by a zero 1.3 | Reduced transfer has its remaining pole at 0.5 and a stable outer ROC |

Use `node --test tests/rational.test.ts` to repeat the analytic, bilateral summation, cancellation, boundary, and coefficient checks. `tests/rational-phase.test.ts` checks phase and group delay against −atan ω, the first-order DT delay formula and a numerical derivative.

## Scope and reading

The labs model real-coefficient, finite-order rational transfer functions with nonzero gain. The map emphasizes finite poles and zeros. The causal CT families exclude a direct Dirac impulse, while the DT model includes direct feedthrough. Fixed plotting intervals show a finite part of each impulse response. The map shows coincident poles and zeros at the same coordinate, and the annotation identifies exact cancellations. Responses close to repeated poles can lose numerical precision through subtraction of neighboring modes. Initial-condition-dependent dynamics and internal realizations with hidden cancelled modes are beyond the transfer-function model.

Bilateral inversion, pole locations, and ROC conventions follow the primary course material. [MIT OpenCourseWare, Lecture 20 on the Laplace transform](https://ocw.mit.edu/courses/res-6-007-signals-and-systems-spring-2011/resources/lecture-20-the-laplace-transform/) and [Lecture 22 on the Z-transform](https://ocw.mit.edu/courses/res-6-007-signals-and-systems-spring-2011/resources/lecture-22-the-z-transform/).
