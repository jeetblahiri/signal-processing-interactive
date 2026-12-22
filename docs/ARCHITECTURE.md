# Computational architecture

A version 1 experiment stores domain, viewport, selected node, graph order and presentation metadata. A source holds a generator ID and parameters. A unary operation names its parent. A binary operation names two ordered parents. Windowed operations store their numerical settings in the node. Editing an input keeps the edges intact, so descendants update. Saved JSON holds the construction itself.

| Layer | Source | Responsibility |
| --- | --- | --- |
| Signal representation | `src/lib/signal-engine/types.ts`, `graph.ts` | Discriminated unions for sources and operations, domains, compiled evaluators, and graph validation |
| Generation | `src/lib/signal-engine/generators.ts` | Generator implementations, parameter schemas, domain checks and reproducible sampled sources |
| Transformation | `transformations.ts`, `advanced.ts` in the signal engine | Unary operations, domain restrictions and bounded numerical tables |
| Composition | `src/lib/signal-engine/composition.ts`, `advanced.ts` | Ordered binary evaluation and shared finite convolution records |
| Analysis | `analysis.ts`, `harmonics.ts` in the signal engine | Analytical source properties, supported harmonic moments, finite observations and conservative inference |
| Numerical computation | `src/lib/signal-engine/numerical.ts`, `src/lib/systems/`, `src/lib/transforms/` | Integration, summation, system simulation, spectral transforms and rational-system evaluation |
| Visualization adapter | `src/lib/signal-engine/visualization.ts`, `features.ts`, `src/components/visualizations/` | Feature-aware CT samples, exact integer stems, independent axes, cursor coordinates, gestures and accessible controls |
| Workspace state | `src/lib/workspace/model.ts` | Immutable graph edits, grouped parameter history, undo/redo, selections, visibility and domain changes |
| Persistence | `src/lib/workspace/persistence.ts` | Versioned schema, storage adapter, named records, autosave and portable data files |
| Course and progression | `src/lib/curriculum/`, `src/components/learning/` | A prerequisite graph and progress records, with the shared engine and numerical scenarios behind each experiment |
| Listening | `src/lib/audio/`, `src/components/audio/` | Pure playback mapping, normalization and clip sources; one shared Web Audio player; the Listen panel |
| Linked views | `src/components/visualizations/LinkedCursor.tsx`, `src/components/learning/SymbolFocus.tsx`, `src/lib/curriculum/symbols.ts` | Shared hover cursors between plots, and equation symbols that highlight plot features |
| Time–frequency analysis | `src/lib/transforms/stft.ts`, `src/lib/curriculum/time-frequency.ts`, `src/components/learning/TimeFrequencyLab.tsx` | Windows, window metrics and the STFT shared by the Studio spectrogram and the lesson; the lesson's test signals and verdicts |
| Knowledge search | `src/lib/curriculum/search.ts`, `src/components/studio/CommandPalette.tsx` | One index over lessons, theory, glossary, signals, examples and commands; ranking; the Cmd/Ctrl + K palette |
| Sharing and challenges | `src/lib/workspace/share.ts`, `challenge.ts`, `src/lib/curriculum/lab-settings.ts`, `src/components/sharing/` | Link payloads and their validation; hidden parameters, grading and concealment; the schema for each lab's controls |
| Code and equations | `src/lib/export/`, `src/components/export/` | Python, MATLAB and LaTeX programs for a graph node, its spectrum or spectrogram, and the lesson systems |
| Presentation and deep links | `src/lib/curriculum/presentation.ts`, `theory-links.ts`, `src/lib/workspace/lesson-workspaces.ts`, `src/components/presentation/` | Slides and stepping rules; the concept behind each signal, operation and monitor; a Studio workspace for each lesson |

## Entry points

The Next.js App Router entry and the standalone HTML bundle both mount the same Studio component. The application starts with two named generator nodes. The editor sends graph changes through the state manager, and consumers evaluate the resulting snapshot. A node symbol stays stable through upstream edits.

The monitor samples every integer in the visible discrete interval. Continuous rendering samples a regular grid and supplements known features. CSV uses an aligned regular grid so its rows can be compared across signals. The two display adapters keep rendering resolution independent from mathematical frequency. Inspector metrics use their own documented estimator.

The workspace accepts a storage object for independent unit tests. It checks input references, graph size, numerical settings, editable names, domains, and autosave/file versions before restoring. A quota failure leaves export available. Named saves are independent from the draft. Loading or importing goes through undo history.

## Studio instruments

A version 1 graph may include an optional `instruments` object. The state manager validates the monitor, tool, frequency settings, example ID and domain-specific probe coordinates on import. Old experiments omit this field. Instrument adjustments update the draft and named saves without consuming graph-edit undo steps. Adding data from CSV, opening an example, and following a graph input use existing workspace actions.

- `signal-engine/trace.ts` reads the same compiled graph and operator definitions used by the time monitor. The trace follows both node ID and effective coordinate.
- `signal-engine/analysis-evidence.ts` collects finite pair residuals and witnesses during the engine's analysis. The workbench renders the evidence and the summary from that one calculation.
- `signal-engine/measurements.ts` measures intervals and aligned trace differences. `transforms/studio-frequency.ts` samples the selected graph, computes the FFT, calls `transforms/stft.ts` for short-time frames, and provides calibrated bins, raster data and CSV.
- `workspace/sample-import.ts` parses and validates sample records, then creates a normal sequence node. `workspace/examples.ts` builds each example with the same public graph actions available to the editor. `curriculum/studio-examples.ts` lists them in two groups, concept investigations and real-world signal models. Each real-world model documents its parameters and sources, and can ask Listen to start in real time.

## Shared transformation viewer

`components/visualizations/TransformationChain.tsx` accepts a graph snapshot, target node and viewport. Studio and both foundation lessons mount that same component. Its overlays select the actual inputs and output of a stage and reuse the full waveform monitor. Walking a stage does not rewrite signal visibility or the graph. The Studio inspector applies parameter edits to the active stage and retains the selected chain output.

`signal-engine/chain.ts` traverses dependencies left-first, visits shared ancestors once and preserves duplicate binary input slots. The local equations come from the engine formatter. A supported unary chain also retains the coefficients of the source-relative form A·x(a·t+b)+B. For example, applying an outer delay d replaces b with b−a·d. Applying an outer gain g multiplies both A and B by g. Source-relative expansion stops when an operation falls outside that form.

`signal-engine/chain-choices.ts` evaluates the recorded operation alongside plausible alternative operations on a shared coordinate grid. It retains visually distinguishable options, keeps their axes aligned and switches to a numerical question when the record is too dense or yields no distinct alternatives. The numerical question uses the graph evaluator and immediate input readings at their mapped coordinates. Nonzero answers accept 0.5% relative error. Exact zero uses an absolute tolerance of 10⁻¹².

The instrument settings store the chain stage and Explore/Predict mode. The selected signal supplies the target. Prediction attempts are local to the viewer and are invalidated when the graph or observation window changes. Course practice on a Studio chain uses an isolated snapshot until the learner explicitly opens it back in Studio.

## Extending the graph

Add a source to the generator union, defaults, validation, evaluator, equation formatter, and visual catalog. Document boundaries and units. Extend the analytical rules only for properties that the new family supports. Add at least one analytical reference and a JSON round-trip case.

A new operation records all settings needed for reproduction. Use input IDs to preserve source edits. Validate mixed-domain edges, integer-index requirements, and the cost of evaluation. Large numerical operations should reuse bounded tables. A new course experiment can call these graph operations or provide a pure numerical scenario in the systems/transforms layer. A lesson component owns inputs and plots.

## Validation boundaries

Browser checks use the actual application entry. DOM integration tests exercise its workflows on clean storage. Numerical tests can import the shared modules directly in Node.js. They compare against closed forms, direct sums, independently computed reference values, and inversion identities. The course suite checks prerequisites, experiment construction, and progress restoration.

## Convolution workbench

`advanced.ts` constructs the zero-extended input records and evaluates their finite convolution. `convolution-workbench.ts` uses those records to expose individual products, overlap widths, signed contributions and plotted coordinates for a graph node. The same React workbench renders this model in Studio and both convolution lessons. `workspace/convolution.ts` configures graph edges and record settings, and the lesson adapter creates editable Studio experiments for handoff. The experiment stores the monitor, output position, kernel orientation and practice mode. Graded responses stay in the practice session.

## Fourier learning instruments

The harmonic mixer in `transforms/harmonic-mixer.ts` maps real harmonics to conjugate coefficients for synthesis, renders the audio cycle and constructs an editable Studio graph. `transforms/fourier-bin.ts` exposes the rotating reference, signed contribution and complex partial sum at each acquired sample. The DFT lesson and Studio frequency view use the same inspector. `curriculum/fourier-practice.ts` generates and grades the four decks and validates their tab-local state independently of React.

## Sampling and reconstruction

`transforms/sampling-lab.ts` acquires a finite record from a tone or compiled CT graph, computes its one-sided amplitude spectrum, and reconstructs the input using sinc, linear or hold interpolation. Prediction grading uses the folded frequency for recognized tones and the measured peak bin for general records. `SamplingWorkbench` is the shared Studio and lesson view. `workspace/sampling.ts` carries acquisition and reconstruction settings between the two and resolves their input against the experiment graph.

## Listening

`src/lib/audio/render.ts` turns a signal into audio samples: the playback mapping, mean removal, a shared gain for clips compared together, fades and the soft-clip curve. `sources.ts` builds clips from a Studio graph node, the sampling lab, the harmonic mixer and the equations lab, reusing the labs' own solvers. Neither file touches the Web Audio API, so the tests check pitch, aliasing and filter gain on plain arrays. `player.ts` holds one `AudioContext` for the whole app, routes every clip through a volume gain and a soft-clip wave shaper, and plays one owner's clips at a time. `ListenControls` stops playback when its signal changes, when it unmounts and when the page is hidden. The volume persists in local storage.

## Linked cursors and tagged symbols

A `CursorLink` provider holds one hover value per named axis, such as `time`, `frequency`, `tau` or `omega`, and coalesces updates to one render per animation frame. `LessonChart`, `Waveform` and `ConvolutionPlot` accept a `link` axis. The Studio's Compare dialog, the spectrogram (record strip, heatmap and frame spectrum), the convolution input and product panels, and the rational lab's magnitude, phase and delay charts are linked.

Theory strings tag symbols as `[[id:text]]`. `symbols.ts` parses tags and lists the tags each lesson's experiment can show. A test fails if a lesson uses a tag its experiment cannot show. `MathText` renders a tag as a focusable control inside a `SymbolFocus` provider. Hover or focus highlights the matching feature, and a click pins it. `Waveform` draws bands and levels, `PolePlane` rings poles, zeros or the probe and emphasizes the boundary or region of convergence, and `LessonChart` and `ConvolutionPlot` outline the chart or trace named by the tag.

## Time–frequency workbench

`transforms/stft.ts` holds the four analysis windows, their measured figures (coherent gain, equivalent noise bandwidth, first null and highest side lobe), the hop for an overlap, the frame loop and the resolution summary. `transforms/studio-frequency.ts` keeps its spectrogram API and calls it. `curriculum/time-frequency.ts` builds the lesson's four seeded test signals with their true frequency tracks and click times, its padded maps and frame spectra, and the plain-language verdicts. `TimeFrequencyLab.tsx` only arranges those results. It reuses the Studio's `Heatmap`, which accepts a dB range, a frequency band to zoom into, a shared time span so heatmaps with different window lengths line up, and an overlay of the true frequencies.

## Knowledge search

`curriculum/search.ts` builds one index from `lessons.ts`, the concepts and equations in `theory.ts`, `glossary.ts`, `signal-guide.ts`, `studio-examples.ts` and a short list of app commands. Each entry carries an inline definition, an action label and a typed target: a lesson section, an example, a signal to add or a command. The ranking folds case, accents and dashes, requires every query word to match, prefers title over keyword, context and detail matches, tolerates one or two typing errors in title words and accepts run-together words. `CommandPalette.tsx` renders the index as an ARIA combobox and listbox. The Studio opens it with Cmd/Ctrl + K or the header search button and performs the chosen target. `Learning` takes a section and a request key, so a palette result can scroll to a section of the lesson that is already open.

## Share links

`workspace/share.ts` writes `#share=1z.` followed by base64url of raw-DEFLATE JSON, or `1j.` with plain JSON where the browser has no `CompressionStream`. The payload is `{ v: 1, kind: 'studio', experiment }` or `{ v: 1, kind: 'lab', lesson, settings, experiment? }`. A link is untrusted input. Decoding stops when the output passes the 2 MiB experiment limit, experiments go through the same `parseExperiment` as imported files, and `curriculum/lab-settings.ts` accepts only the settings each lab defines, within the ranges of its controls. The Studio reads the hash on load and on `hashchange`, clears it from the address bar and loads the experiment through undo history.

A lab stores each shareable control with `useLabSetting(key, initial)` instead of `useState`. `LabScope` supplies the linked values once and collects the current ones. A new control needs an entry in `lab-settings.ts`; `tests/sharing-ui.test.mjs` shares and reopens every lab, so it fails when one is missing.

## Challenges

`instruments.challenge` names a target node, the hidden parameter keys, a prompt and a tolerance. It stays open until it holds `answers`. `concealChallenge` returns the version of an experiment that other views may use while it is open. The Studio does not render the equation, parameters, code, analysis or JSON export of an open challenge's target, and `studioPrograms` refuses to produce code for it. The hidden values are present in the link and in browser storage, so this is a teaching aid and not a security boundary.

## Code export

`export/graph.ts` orders a node's dependencies and `expressions.ts` holds the per-language expression for each generator and operation. `python.ts`, `matlab.ts` and `latex.ts` assemble programs, `plan.ts` resolves the record, window, transform size and hop from the Studio's own settings, and `systems.ts` covers the lesson systems. A new generator or operation needs an expression here; the export tests iterate over the generator catalog. The tests run the Python programs and compare their arrays with the engine when an interpreter with NumPy and SciPy is on the path, or at `PHASEFORM_PYTHON`, and skip that comparison otherwise.

## Presentation mode

`curriculum/presentation.ts` is a pure state machine: a key gives a step, and a step gives the next signal, stage, view or slide. The Studio sets `data-presenting` on the document element. `presentation.css` hides the chrome and enlarges the root font size, and the `PlotScale` context makes each plot lay out in a smaller coordinate space so its text, strokes and markers grow together. Lesson slides are built from the same theory, example and question data as the page, and the experiment slide is the mounted lab, so its state survives stepping.

## Theory links

`theory-links.ts` maps each generator, operation and monitor to a lesson and a concept title. `lesson-workspaces.ts` builds a Studio experiment for each lesson and records the lesson ID in `instruments.lesson`, which gives the Studio its task text and the way back. Tests check that every mapped concept exists and that every lesson workspace validates.

## Pole–zero plane

`src/components/visualizations/PolePlane.tsx` is the shared s-plane and z-plane. It draws the region of convergence in green when it is stable and amber when it is not, the stability boundary, conjugate links, and vectors from every root to the frequency probe. Pointer moves are coalesced to one update per animation frame, and draggable roots also move with the arrow keys (Shift for five steps). The rational labs edit their roots directly. The equations lab maps a dragged root back to its parameters through `src/lib/systems/pole-map.ts`: τ = −1/σ for a first-order system, ω₀ = |s| and ζ = −σ/|s| for a second-order pair, or the real coefficients a and b in discrete time.
