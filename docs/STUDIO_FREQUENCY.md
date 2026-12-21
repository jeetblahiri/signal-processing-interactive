# Studio frequency analysis

The frequency instrument analyzes the selected real-valued graph node over the active time viewport. Parameter changes and edits to any ancestor affect the measurement. **Spectrum** analyzes the whole observation record. **Spectrogram** applies the same one-sided amplitude measurement to overlapping short records.

Use **Edit observation window** to change the time range directly from the frequency monitor. The time and frequency views share those bounds. The two views keep separate vertical scales.

## Sampling the workspace

- **Continuous time.** For N selected samples in [a,b), the instrument reads x(a + n/fₛ) for n = 0,…,N−1 with fₛ = N/(b−a) Hz. The right boundary is excluded to give N equal sample intervals. Choose 256–4,096 samples. The separate time-plot rendering resolution has no effect on this numerical record. Frequencies above Nyquist, fₛ/2, can alias into the measurement. Rapidly varying features can be missed between sample times.
- **Discrete time.** Every integer index from ceil(a) through floor(b) contributes once. The sampling rate is 1 in normalized coordinates, so spectra use cycles per sample. The Studio supports up to 16,384 observed DT indices. Empty integer intervals and nonfinite input values display a diagnostic.
- **Reproducibility.** The exported frequency settings include the view mode, window, amplitude scale, CT sample count, padding factor, and STFT frame length. The graph and active time bounds supply the remaining inputs.

## One-sided amplitude and dB reference

The FFT uses the unnormalized negative-exponent convention. For L acquired samples with symmetric rectangular or Hann weights w, M FFT points, and C = Σw, the displayed value is 2|FFT(wx)[k]|/C for positive interior bins. The DC bin and the even-M Nyquist bin use |FFT(wx)[k]|/C. A coherent isolated interior tone therefore measures approximately its peak amplitude. With Hann weighting, finite length and overlap of the positive/negative lobes can affect this estimate.

FFT length starts at the next power of two at or above L, with 1×, 2×, or 4× padding up to 16,384 points. The grid spacing is fₛ/M and the native record spacing is fₛ/L. Padding refines the frequency grid. Window duration and window shape govern the ability to resolve nearby components. The strongest displayed bin includes DC. Strong leakage, a DC offset, off-grid tones, or several components can influence its location. Half of a frequency grid step describes nearest-grid rounding for an isolated resolved tone.

Absolute dB uses 20 log₁₀(A/1 amplitude unit). Zero amplitude has a mathematical value of −∞ dB. Spectrum plotting clips at −120 dB for a finite graph. The readout and CSV preserve the zero case. The reported quantity is peak amplitude per bin. Power spectral density would require a different scaling and bandwidth normalization.

The Hann control uses the same symmetric finite-record window as the Fourier labs. Records or frames shorter than three samples use rectangular weights because a length-two symmetric Hann has zero coherent gain. One observed sample supplies only a DC coefficient and cannot establish oscillatory structure.

## Reading local peaks

Expand **Local peaks** to inspect up to five maxima from the original one-sided FFT bins. Select a row’s bin button to move the numerical probe to its calibrated frequency and amplitude. DC and Nyquist can qualify at the boundaries. Contiguous bins tied to floating-point precision form one plateau, represented by its middle bin (the lower middle when even). A flat multisample spectrum has no distinct local maximum. Candidates at or below 10⁻¹² of the strongest amplitude are omitted to suppress numerical roundoff. This relative floor also works for quiet signals.

Nearby components can merge into a single apparent maximum. Leakage and window side lobes can create extra maxima. The beating-tones example uses a four-second record and resolves its two half-amplitude lines at 5 and 6 Hz.

## Time–frequency measurement

The short-time frame length can be selected from 8–1,024 samples or chosen automatically. Automatic mode aims for one quarter of the current record, rounded down to a power of two and bounded to 8–512 samples. A shorter record becomes one complete frame. The hop is max(1, floor(frameLength/4)) samples. A final full frame ends at the record boundary, so its last hop can be shorter. No time-domain samples are fabricated beyond the observed interval.

Every frame is transformed at the next power-of-two length. Frame time is its center sample coordinate, including half-integer centers for even frame lengths. Shorter frames localize changes more sharply in time and have coarser native frequency spacing. Each frame is normalized by its own window sum, so linear amplitude and dB have the same reference throughout the map.

The heatmap pools maxima into at most 640 time columns and 256 frequency rows. Its dB palette spans up to 80 dB below the largest measurement with a lower display bound of −120 dB. Click a cell or use arrow keys on the heatmap to change the probe. The frame and frequency sliders provide the same full-resolution values through the keyboard. A single frame can display one spectrum without showing temporal evolution.

The spectrogram view adds the analysed record above the heatmap, with the selected frame's samples shaded, and the selected frame's spectrum below it. Hovering any of the three moves dashed crosshairs in the others. Clicking the record selects the frame centred nearest that time, and clicking the frame spectrum selects a bin. On the single spectrum, a click selects the bin shown in the Fourier bin inspector.

## CSV

**Export spectrum CSV** writes every physical FFT bin, including bins combined for on-screen rendering. Fields identify the bin index, frequency and units, one-sided linear amplitude, dB re 1 amplitude unit, window, acquired sample count, FFT length, sample rate, and first sample coordinate. A numeric `-Infinity` entry denotes an exactly zero amplitude. Source and operation-chain parameters are available in the companion experiment JSON.

## Independent checks

`tests/studio-frequency.test.ts` verifies coherent-tone gain, DC and Nyquist exceptions, zero-padding spacing, selected graph nodes and operation-chain scaling, inclusive DT capture, absolute CT sampling coordinates, finite and empty windows, two localized tone bursts, frame timing, exact zero dB export, reduced raster construction, and settings validation.
