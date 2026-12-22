# Implementation status

| Phase | Delivered | Verification |
| --- | --- | --- |
| Architecture | A new local project, typed signal graph, separate computational layers, common component and experiment contracts | Strict TypeScript, React-independent engine tests |
| Studio milestone | Generator library, CT/DT operations, live overlays, stems, signal rack, independent axes, comparisons, equations, state history and persistence | Initial milestone passed the six-node student workflow before course implementation began |
| Studio instruments | 28 generators, numerical A/B measurements, sample tracing, linked analysis evidence, a spectrum and spectrogram with four windows, overlap and dynamic range, input CSV, eleven editable examples | Analytical fixtures, import/export round trips, and browser interaction checks |
| Transformation lab | Shared Studio and lesson stepper, input/output equations, source overlays, interactive prediction, custom graph practice, CT and DT lesson presets | Dependency ordering, affine composition, discrete indices, numerical grading and cross-view browser checks |
| Foundations | Domain representations, phasor projections, ordered transformations, even/odd decomposition and window estimates | Foundation graphs round-trip as native Studio experiments |
| Systems and convolution | Property probes, overlap playback, CT quadrature, exact finite DT summation, difference/differential models and block connections | Analytical and hand-indexed reference cases |
| Fourier analysis | CT/DT Fourier series, CTFT, DTFT, property comparisons, frequency-response experiments | Coefficient, inversion, residual and filter checks |
| DFT and modulation | Direct DFT and radix-2 FFT, windowing, zero-padding and sidebands | Direct/FFT agreement, leakage examples and modulation references |
| Sampling and reconstruction | Shared Studio and lesson sampler, frequency prediction, measured one-sided spectrum, three reconstruction methods, sample contributions and RMS error | Folding, Nyquist phase cancellation, interpolation at sample instants, finite-record FFT bins, lesson handoff and restoration |
| Complex transforms | Laplace and Z planes, coefficient editing, draggable roots, configurable ROCs, stability, impulse and Fourier responses | Rational transforms, repeated poles, reductions, sidedness and frequency-boundary cases |
| Course integration | Twenty lessons, prerequisite navigation, original challenges, knowledge checks, saved progress and shared Studio inputs | Course integrity and interaction tests |
| Packaging | Next.js static export and offline HTML entry from the same source | Production build and end-to-end Chromium workflow |
| Time–frequency workbench, real-world models and search | A time–frequency lesson with live window, length, overlap and dynamic-range controls over chirps, transients and close tones; vowel, ECG, EEG, FM chirp and room-response models; a quadratic chirp generator; a Cmd/Ctrl + K search across lessons, theory, glossary, signals and examples | Window figures against published values, resolution verdicts, preset physics (formants, 50 Hz hum, alpha/beta peaks, chirp ridges, RT60 decay), ranking fixtures and keyboard-driven DOM tests |
| Listening and direct manipulation | Web Audio playback with A/B comparison in the Studio, harmonic mixer, sampling lab and equations lab; draggable poles and zeros with live phase and group delay; linked crosshairs across views; equation symbols that highlight plot features | Pitch, alias, filter-gain and group-delay fixtures; DOM tests with a fake audio context and keyboard pole dragging |
| Teaching tools | Share links for the Studio and every lab, challenge links with hidden parameters, presentation mode with lesson slides, Python/MATLAB/LaTeX export, and links in both directions between concepts and Studio workspaces | Payload round trips and hostile input, grading fixtures, exported Python run against the engine, DOM tests of each workflow; MATLAB output has not been run in MATLAB |

## Scope for future development

The model supports bounded educational experiments. Rational editors handle up to two poles. The block editor supports the documented connections and system families. The Studio uses graph-backed real and imaginary projections to explore complex exponentials. A future general complex-valued workspace could extend signal values, composition, output formats and chart adapters together.

Higher-order arbitrary rational systems, general symbolic inverses, and cloud-synchronized course accounts would extend the present implementation. Browser storage and portable JSON currently provide persistence.
