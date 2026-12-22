# Curriculum

Signal Studio is the entry point. Learning lab opens the current lesson and keeps a route back to the Studio. The navigator and prerequisite map allow free exploration. Each lesson combines a working laboratory with an original example, challenge and knowledge check.

Key symbols in the theory are tagged so that pointing at them highlights the matching feature in the experiment. Write `[[id:text]]` in a theory string, for example `[[pole:pᵢ]]` or `[[kernel:h[n − k]]]`. The ids each lesson's experiment can show are listed in `src/lib/curriculum/symbols.ts`, and `tests/symbols.test.ts` rejects any other id. Seven lessons are tagged: amplitude, phase and frequency; both convolution lessons; differential and difference equations; the Laplace and Z-transforms; and poles, zeros and stability.

Every lesson has a prepared Studio workspace, opened with **Experiment in Studio**, and a slide deck, opened with **Present**. Every Studio generator, operation and view links to one concept through **Learn the math**. When you rename a concept in `theory.ts`, update `theory-links.ts`; `tests/lesson-links.test.ts` reports any link that no longer resolves.

## Signal foundations

| Lesson | Prerequisites | Experiment |
| --- | --- | --- |
| Amplitude, phase, and frequency | Starting point | Build a sine wave with two full cycles in one second. Shift its phase until a peak lies at the origin. |
| Continuous and discrete time | Amplitude, phase, and frequency | Use a discrete sinusoid with frequency 0.25 cycles/sample. Predict four sample values, then inspect the stems. |
| Complex sinusoids | Amplitude, phase, and frequency | Freeze the phase at 180°, then vary the amplitude. Describe the point’s path. |
| Shifting, reversal, and scaling | Continuous and discrete time | Predict the effect of delay and reversal in either order. Compare signed time scaling and gain with offset, then explore integer decimation and zero insertion in DT. |
| Symmetry, energy, and support | Shifting, reversal, and scaling | Follow the even and odd branches to their reconstruction in CT or DT. Compare both components with the source and measure energy over a chosen window. |

The transformations lesson opens in Predict mode at the first operation. When the active Studio domain has a derived signal, **Practice graph → Current Studio chain** uses an isolated copy of that graph. Students can return to their original workspace or open the practiced target, stage, mode and axes back in Studio.

## Systems and convolution

| Lesson | Prerequisites | Experiment |
| --- | --- | --- |
| Testing system properties | Shifting, reversal, and scaling | Find inputs for which a nonlinear system appears to pass superposition, then make it fail. |
| Continuous-time convolution | Testing system properties | Before moving the slider, predict the support and peak of the convolution of two equal rectangles. |
| Discrete-time convolution | Testing system properties, Continuous and discrete time | Create two three-sample inputs. Predict the center output sample before stepping through the animation. |
| Differential and difference equations | Testing system properties, Discrete-time convolution | Find a feedback coefficient that gives an alternating, decaying impulse response. |

## Fourier analysis

| Lesson | Prerequisites | Experiment |
| --- | --- | --- |
| Fourier series synthesis | Complex sinusoids | Start with the square partial sum. Predict how muting harmonic 3 will change the waveform, then mute it and compare. |
| Continuous-time Fourier transform | Fourier series synthesis, Symmetry, energy, and support | Compare two pulse widths. Find their first positive spectral zeros and explain which pulse has the wider central lobe. |
| Discrete-time Fourier transform | Complex sinusoids, Continuous and discrete time | Compare the two-tap sequences [1, 1] and [1, −1]. Predict which cancels at DC and which cancels at π rad/sample, then probe both. |
| DFT, FFT, and spectral leakage | Discrete-time Fourier transform | Compare 3 and 3.5 cycles per rectangular record. Predict whether the vectors cancel in a neighboring bin, then step through its sum. |
| Time–frequency analysis | DFT, FFT, and spectral leakage | Find one window length that separates two clicks 40 ms apart and another that separates tones at 150 Hz and 165 Hz. Compare window shapes, overlap and dynamic range on chirps and tone bursts, with the true frequencies drawn over the spectrogram. |
| Frequency response | Continuous-time Fourier transform, Discrete-time Fourier transform, Testing system properties | Select two test frequencies. Compare their gains and identify a passband and a stopband. |

## Sampling and modulation

| Lesson | Prerequisites | Experiment |
| --- | --- | --- |
| Sampling and reconstruction | Continuous-time Fourier transform, Discrete-time Fourier transform | Predict the apparent frequency of a 7 Hz tone at 8 and 16 samples/s. Compare the spectra and the three reconstruction methods between sample instants. |
| Modulation and frequency translation | Continuous-time Fourier transform | Choose a carrier and message to place positive-frequency sidebands at 3 and 7 Hz. |

## Complex transforms

| Lesson | Prerequisites | Experiment |
| --- | --- | --- |
| Laplace transform and convergence | Continuous-time Fourier transform, Differential and difference equations | Keep a pole fixed and switch the ROC. Compare sidedness and stability of the resulting responses. |
| Z-transform and convergence | Discrete-time Fourier transform, Differential and difference equations | Make a causal pole approach the unit circle. Observe the decay rate of the impulse response. |
| Poles, zeros, and stability | Laplace transform and convergence, Z-transform and convergence, Frequency response | Move a pole across a stability boundary. Compare the response in both ROC choices before deciding on stability. |

The course follows the conceptual progression requested in the project brief. MIT OpenCourseWare provides further reading on Fourier representations, system behavior, and sampling. [MIT 6.003 lecture notes](https://ocw.mit.edu/courses/6-003-signals-and-systems-fall-2011/pages/lecture-notes/)
