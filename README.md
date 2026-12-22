# Phaseform · Signal Studio

**Live site: https://jeetblahiri.github.io/signal-processing-interactive/**

Phaseform is an interactive signals and systems laboratory. Build signals, transform them, and watch their waveforms and spectra respond in real time. A 20-lesson guided course explains the theory behind every tool, from sinusoids to poles and zeros.

You can also open **dist/index.html** in a modern browser after `npm run build`. That file contains the complete application and works offline. The first experiment, **Harmonic study**, overlays a 1 Hz sine wave and a 0.5 Hz cosine wave. Storage belongs to the browser and origin where you open the application. An exported JSON file is a portable copy.

## Learn with the guided course

New visitors see a welcome card with two starting points: **Start the guided course** and **Take the Studio tour**. The tour highlights each part of the Studio in turn. The help button (?) reopens the tour, the course and the glossary at any time.

Every lesson in the **Learning lab** follows the same path, and the section bar at the top of each lesson jumps between the stages:

1. **Theory.** *The big idea* explains the intuition in plain words. **Theory and key equations** develops the concepts and lists the defining relations with their conventions. **Hide theory** collapses the panel for returning learners.
2. **Experiment.** The interactive lab runs on the Studio engine. **Try this** lists guided actions that use the lab's own controls. Tick them off as you go; the checklist is saved in the browser.
3. **Practice.** A worked example and a lab challenge, followed by **Common pitfalls** and **Where you will meet it**.
4. **Check.** A wrong answer to the knowledge check gets a targeted hint without revealing the answer. **Think deeper** adds two optional questions with an explanation for every option.
5. **Summary.** Key takeaways, then **Mark complete** and a link to the next lesson.

Press **Cmd/Ctrl + K**, or use **Search** in the header, to search lessons, theory concepts and equations, glossary terms, signals and examples at once. The highlighted result shows its definition, and Enter opens the lesson section, loads the example or adds the signal.

The **Glossary** defines more than 60 terms, and each entry links to the lesson that develops it. In the Studio, the **Theory** button in the monitor bar opens the lesson that explains the active monitor or tool, for example the DFT lesson from **Frequency**, the time–frequency lesson from the spectrogram, or the sampling lesson from **Sampling**. Once you start the course, the Studio header shows your progress and the next lesson.

The lesson content lives in [theory.ts](src/lib/curriculum/theory.ts) and [glossary.ts](src/lib/curriculum/glossary.ts).

## Try a complete experiment

1. Select **Sine** in the library. Change **Amplitude** to 1.5 and **Frequency** to 2 Hz in the inspector.
2. Open **Operations**, choose **Addition**, select **Reference** as the second signal, and apply. Both inputs and the sum remain in the rack.
3. Select **Time shift** on the sum and set the shift to 0.25 s. Apply **Time reversal** to that result. Its equation refers to the preceding node, so reversing the delay also changes the direction of the delay.
4. Use **Compare** in the signal rack to inspect two stages with synchronized axes. In **Workbench**, open **Operation graph**, **Equations**, **Analysis**, or **Samples**. Editing a source updates its descendants.
5. Choose **Save experiment**. Reopen it under **Experiments**. **Export** creates a graph configuration in JSON or an aligned table of sampled values in CSV. Importing JSON restores the configuration and view. Undo restores the previous workspace after a load or import.

On phones, use the tools below the monitor to switch between the signal rack, library, and inspector. In the monitor, use the hand to pan, the crosshair to probe, and **Axes** to enter exact bounds. Click a trace coordinate to pin the probe. The arrow keys step a focused probe. Expanded mode includes playback stepping.

## Walk through a transformation chain

In **Studio**, select a derived signal and choose **Chain** above the waveform. If your experiment contains only generators, **Open worked chain** opens a pulse, a delay and a reversal in the current time domain. **Undo** restores the previous workspace.

1. Choose the final signal in **Chain output**. Use **Next chain stage**, the stage selector, or the short stage path to visit its construction in dependency order. A sum shows both of its inputs, and shared ancestors appear once.
2. In **Explore**, compare the input and output on the same axes. **Before** and **After** show the equations. For gain, offset and affine time operations, **In source coordinates** expresses the result directly in terms of the original signal. **Overlay original source** adds that reference when it is distinct and unambiguous. Pin a point on the plot to see the output value and the input coordinates that produced it under **Explain a point**.
3. The Inspector follows the current stage. Edit a source or an operation parameter to see the change propagate. Applying a new operation to an intermediate creates a branch and makes that result the chain output.
4. Choose **Predict** to see the inputs and the operation. Pick a waveform or enter the output at a specified coordinate. **Check prediction** gives feedback. **Reveal output** opens the result, and **Replay** starts the walk again. Dense records and visually indistinguishable alternatives use a numerical prediction when a finite probe is available.

For example, start with the worked continuous-time pulse centered at zero. A delay of 0.5 s puts its peak at +0.5 s. Reversing the delayed signal moves the peak to −0.5 s and gives x₃(t) = x₁(−t − 0.5). Reversing first and delaying second puts the peak at +0.5 s.

**Learning lab → Shifting, reversal, and scaling** uses the same chain viewer. Practice with the lesson presets or choose **Practice graph → Current Studio chain** when your active domain has a transformed signal. The lesson also covers gain and offset, signed time scaling, and discrete decimation and zero insertion. **Symmetry, energy, and support** uses the viewer to follow both decomposition branches through their sum.

**Return to Studio** resumes your existing workspace. **Open this experiment in Studio** transfers the practiced graph, output, stage, mode and axes. Studio saves those choices in experiment JSON. Prediction attempts belong to the current practice session.

## Flip and slide a convolution

Choose **Convolution** above the Studio waveform. The worked example opens at an overlap with both positive and negative contributions. **Use rack signals** lets you choose an input, a kernel, and the record interval. **Add convolution** makes the output available to the rest of the graph. **Edit inputs** changes that output and updates every operation that uses it.

1. Choose **Original kernel**, then **Flip at zero**. A feature of the kernel at coordinate +1 moves to −1. Choose **Flip & slide** and drag horizontally across the upper plot. The slider, arrow keys, and previous/next controls also move the kernel.
2. Read the product on the middle plot. Its signed area gives the continuous-time output. In discrete time, add the signed stem heights. **Inspect a product term** shows which input values produced it.
3. Choose **Predict**, enter a signed output value, and select **Check prediction**. The calculation shows the positive and negative contributions after a correct answer or **Show calculation**. Move to another position to try again. **Explore** includes playback and shows the output curve through the current position.

Both convolution lessons use this workbench. **Open this convolution in Studio** carries over the two inputs, record, position, kernel orientation and practice mode. **Undo** returns to the previous Studio experiment.

## Explore and practice Fourier analysis

Open **Learning lab → Fourier analysis → Fourier series synthesis**. In the **Harmonic mixer**, select a line in the spectrum, solo it, and adjust its amplitude or phase. **Hear fundamental** and **Hear mix** play 1.5-second comparisons at an audible pitch. **Open mix in Studio** turns the active components into editable cosine and addition nodes. **Analyze a waveform** still supports CT and DT partial sums from presets or Studio signals.

- **Continuous-time Fourier transform** has paired pulse-width and delay examples. Pin your own reference, change a parameter, then click a frequency to compare both complex coefficients. The probe can switch between Hz and rad/s.
- **Discrete-time Fourier transform** compares signed two-tap sequences and sample delays. Probe DC or π, then move one full period along the spectrum and compare the readings.
- **DFT, FFT, and spectral leakage** lets you select a bin and build its complex sum one sample at a time. **Studio → Frequency → Inspect a Fourier bin** opens the same inspector for your own signal using the active window and padding.
- **Practice** in each of these four lessons supplies new parameterized problems, optional hints, worked calculations and solution plots. An unaided first-try solution passes the lesson check. Each lesson's practice position and answers persist across reloads in the current browser tab. Use **Studio → Frequency → Practice Fourier analysis** for direct access to DFT practice.

## Predict what a sampler captures

Open **Studio → Sampling** to sample the selected continuous-time rack signal. **Open sampling lesson** takes that setup into the course. You can also start at **Learning lab → Sampling and modulation → Sampling and reconstruction** for a 7 Hz tone.

1. Set the sampling rate to 8 samples/s. Inspect the original and its sample markers, enter the apparent frequency in Hz, and check your prediction.
2. Compare the spectrum with the two waveforms. A 1 Hz cosine passes through the same samples as the original 7 Hz cosine. Raise the rate to 16 samples/s and try again. This time the apparent tone is 7 Hz.
3. Switch between sinc, straight-line interpolation, and a zero-order hold. Inspect where each curve meets the samples and how much it deviates between them. For a signal with several components, predict the strongest measured frequency bin.

**Open this sampling experiment in Studio** carries the input, sampling rate and interpolation settings back to the rack. Saving or exporting the experiment keeps those settings.

## Share a workspace or set a challenge

**Share** in the Studio makes a link that reopens the workspace exactly as you see it. **Share this lab** does the same for the controls of a lesson's experiment. The workspace is packed into the part of the address after `#`, which browsers do not send to a server, so nothing is uploaded. Opening a link replaces the current workspace, and **Undo** brings it back.

To set a prediction exercise, open **Share** and use **Instructor challenge**. Choose a signal, the parameters to hide, a question and a tolerance, then create the link. Students can use the waveform, the spectrum, the measurement cursors and Listen, but the equation, the code and every view that prints the hidden values stay locked. The values appear when they submit a prediction or ask for the answer, and they can overlay their prediction on the target. The answer travels inside the link in encoded form, not encrypted, so use challenges for practice rather than graded exams.

## Present in class

The projector button in the header, or **Alt + P** (**⌥P** on a Mac), starts presentation mode: black on white, black plots with larger labels and thicker traces, and no page chrome. In the Studio, ← and → step through the signals (or the stages of a chain) and ↑ and ↓ change the view. In a lesson, ← and → step through slides for the big idea, each concept, the key equations, the live experiment, the worked example, the question and the takeaways, and ↑ and ↓ change lesson. Page Up and Page Down work too, which is what most clickers send. **Esc** ends it.

## Take the code and the equations

The inspector's **Code & Math** tab writes the selected signal and its chain as Python (NumPy, SciPy and Matplotlib), MATLAB and LaTeX. With the frequency view open, the program computes the same windowed spectrum or spectrogram. The convolution, system-properties and equations lessons have the same panel for their current system. Copy the program or download it as a file.

## Move between theory and experiment

**Learn the math** in the Studio opens the exact concept behind the selected signal or view and marks it on the page. **Experiment in Studio** at the top of each lesson opens a workspace prepared for it, with a question to investigate and a link back.

## Try the instruments

| Investigation | Where to start | What to look for |
| --- | --- | --- |
| Separate two close tones | **Examples → Beating tones → Frequency** | The peaks at 5 and 6 Hz explain why the combined waveform swells once per second. Open **Local peaks** and select a bin to read its amplitude, or export all bins to CSV. |
| Follow frequency over time | **Examples → Track a chirp** | Follow the rising band in the spectrogram. Change the frame length and compare how sharply it locates the sweep in time and frequency. |
| Hear a vowel's formants | **Examples → Vowel /a/ from voice and vocal tract** | Harmonics of 120 Hz rise into humps at 730, 1,090 and 2,440 Hz. Listen at 1×, then move F1 and F2 to 270 Hz and 2,290 Hz to hear "ee". |
| Find powerline interference | **Examples → ECG with powerline hum** | A sharp line at 50 Hz sits above the heartbeat's harmonics. Set the hum node to 60 Hz, or hide it to see the clean trace. |
| Follow a computed value to its source | **Examples → Trace an echo** | At n = 5 the direct input is zero. The four-index delay reads the original at n = 1, where the value is 1. The gain of 0.5 produces the output of 0.5. Select **Inspect** beside an input to follow that step. |
| Measure a transient | **Examples → A decaying oscillation → Measure** | A and B begin one cycle apart. Change a coordinate or click the plot and read the interval RMS, energy, slope and amplitude change. |
| Test a classification | **Workbench → Analysis** | Read the actual positive/negative coordinate pairs, residuals and tolerance used for parity. The same panel shows the negative-time evidence, energy method and normalization divisor. |
| Inspect your own data | **Signal library → Import samples** | Paste a column of amplitudes and enter its start index, or open a CSV and choose an amplitude column. The preview shows the index range and first five values before adding an editable node. |

The other examples cover spectral leakage, five-tap smoothing, EEG alpha and beta rhythms, linear and quadratic FM chirps, and a room impulse response. The real-world models are synthetic, built from textbook parameters that each card documents, and every part is an editable node. The **Examples** gallery opens a fresh editable graph. **Undo** returns to the previous experiment. The selected monitor, frequency settings, A/B coordinates and value-trace coordinate travel with the experiment JSON. Older version 1 graphs open with the standard waveform monitor.

## Studio capabilities

- Twenty-eight generators and paired real/imaginary projections of a complex exponential. Search by waveform or alias, or filter by family. The catalog includes square, sawtooth, triangular and damped oscillators, two-tone signals, Gaussian wave packets, Hann and Hamming windows, indexed sequences, piecewise signals, pulses, linear and quadratic chirps and seeded noise.
- Typed operation graphs support gain, offset, time shift, reversal, time scaling, zero-insertion expansion, sums, differences, products, and even/odd branches. Advanced operations include finite differences, finite-window integration and accumulation, periodic extension, and cropped convolution.
- Curves, integer stems, overlays, synchronized side-by-side comparisons, independent axes, pan, zoom, amplitude fitting, point inspection, and cursor playback use the same graph.
- Window energy, mean power, RMS, peak, periodicity, symmetry, support, and signal classification appear alongside the equations. Each analysis names its numerical method and shows evidence behind the result. **Read this signal** in the inspector explains the selected source or operation.
- The frequency monitor provides one-sided spectra and short-time spectrograms for every selected node. CT spectra use Hz and DT spectra use cycles per sample. Edit the observation interval directly, inspect local peaks, probe a frame or bin, choose a rectangular, Hann, Hamming or Blackman window, set the spectrogram's overlap and dB dynamic range, and export the spectrum. [Frequency conventions](docs/STUDIO_FREQUENCY.md)
- The time monitor includes A/B cursors and a graph trace of the input coordinates that contribute to a value. The comparison view reports RMS and maximum observed differences over its shared axes. [Trace conventions](docs/TRACE.md)
- Undo/redo, draft autosave, named experiments, validated versioned JSON, and CSV operate locally. A source or intermediate node can be removed after removing its dependents.

## Learning lab

The 20 interactive lessons progress from signal construction and transformations through systems, CT and DT convolution, differential/difference equations, Fourier representations, DFT/FFT, time–frequency analysis, sampling, modulation, and rational Laplace/Z models. Each lesson includes an experiment, a worked example, a challenge, a knowledge check, and linked prerequisites. Progress is saved in this browser. Foundation experiments open as editable Studio graphs. Compatible Studio nodes are available as inputs in the systems and spectral laboratories.

The course model is in [lessons.ts](src/lib/curriculum/lessons.ts). See the [curriculum](docs/CURRICULUM.md), [learning objectives](docs/LEARNING_OBJECTIVES.md), and [implementation status](docs/ROADMAP.md).

## Deployment

Every push to `main` runs the type check, lint and test suite in GitHub Actions. It then builds the self-contained page and publishes it to the `gh-pages` branch, which GitHub Pages serves. See [deploy.yml](.github/workflows/deploy.yml).

## Run from source

Use Node.js 24.12 or newer and npm. The development and production web application uses Next.js App Router, React, and strict TypeScript.

```sh
npm ci
npm run dev
```

`npm run build` produces the Next.js static site in `out/` and the self-contained entry in `dist/index.html`. Run `npm start` to serve the standalone entry at **http://127.0.0.1:4173**. Set the `PORT` environment variable to choose another port. Serving the same origin between sessions keeps browser storage consistent.

```sh
npm run typecheck
npm run lint
npm test
npm run build
```

For native Chromium checks, install the Playwright browser with `npx playwright-core install chromium`, then run `npm run test:browser`. Alternatively, set `STUDIO_BROWSER` to a compatible Chromium executable. The script opens the standalone file by default. Set `STUDIO_URL` to test a running Next.js or static HTTP entry. Set `STUDIO_STATIC=1` to serve the exact files from `out/` through the browser test harness on hosts with restricted loopback access. `STUDIO_SCREENSHOTS` is an optional output directory. Constrained hosts with a compatible headless shell can set `STUDIO_SINGLE_PROCESS=1`.

## Architecture and numerical scope

The [architecture guide](docs/ARCHITECTURE.md) maps representations, evaluation, visualization, workspace state, and persistence. The [mathematical conventions](docs/MATHEMATICAL_CONVENTIONS.md) and [validation notes](docs/MATHEMATICAL_QA.md) give definitions and reference values. Specialized notes cover the [systems](docs/SYSTEMS_LABS.md), [spectral](docs/SPECTRAL_LABS.md), and [rational](docs/RATIONAL_LABS.md) experiments.

A CT impulse is an area-preserving rectangle with adjustable width. Continuous transforms and windowed operations use the documented quadrature, truncation, or analytical model. A discrete impulse is an exact unit sample. Signal Studio measures over the displayed observation interval. Fourier and convolution lessons expose the separate intervals their calculations use. The rational-system laboratory supports first- and second-order real-coefficient models with explicit regions of convergence.
