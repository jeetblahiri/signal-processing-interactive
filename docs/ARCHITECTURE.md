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

## Entry points

The Next.js App Router entry and the standalone HTML bundle both mount the same Studio component. The application starts with two named generator nodes. The editor sends graph changes through the state manager, and consumers evaluate the resulting snapshot. A node symbol stays stable through upstream edits.

The monitor samples every integer in the visible discrete interval. Continuous rendering samples a regular grid and supplements known features. CSV uses an aligned regular grid so its rows can be compared across signals. The two display adapters keep rendering resolution independent from mathematical frequency. Inspector metrics use their own documented estimator.

The workspace accepts a storage object for independent unit tests. It checks input references, graph size, numerical settings, editable names, domains, and autosave/file versions before restoring. A quota failure leaves export available. Named saves are independent from the draft. Loading or importing goes through undo history.

## Studio instruments

A version 1 graph may include an optional `instruments` object. The state manager validates the monitor, tool, frequency settings, example ID and domain-specific probe coordinates on import. Old experiments omit this field. Instrument adjustments update the draft and named saves without consuming graph-edit undo steps. Adding data from CSV, opening an example, and following a graph input use existing workspace actions.

- `signal-engine/trace.ts` reads the same compiled graph and operator definitions used by the time monitor. The trace follows both node ID and effective coordinate.
- `signal-engine/analysis-evidence.ts` collects finite pair residuals and witnesses during the engine's analysis. The workbench renders the evidence and the summary from that one calculation.
- `signal-engine/measurements.ts` measures intervals and aligned trace differences. `transforms/studio-frequency.ts` samples the selected graph, computes the FFT and short-time frames, and provides calibrated bins, raster data and CSV.
- `workspace/sample-import.ts` parses and validates sample records, then creates a normal sequence node. `workspace/examples.ts` builds each example with the same public graph actions available to the editor.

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
