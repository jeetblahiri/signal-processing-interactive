# Learning objectives

Each objective is paired with an experiment. Students can mark a lesson complete after interacting with the lab and passing its knowledge check. In the Fourier series, CTFT, DTFT and DFT lessons, solving a Practice problem unaided on the first try also passes the lesson check.

## Signal foundations

### Amplitude, phase, and frequency

Read amplitude, frequency, and phase from a sinusoid and predict how its peaks move.

**Knowledge check.** A 4 Hz sinusoid repeats after how many seconds?

**Expected reasoning.** The fundamental period is 1/f, so T = 1/4 s.

### Continuous and discrete time

Distinguish a function defined at every instant from a sequence indexed by integers.

**Knowledge check.** Where is a discrete-time sequence defined?

**Expected reasoning.** A sequence supplies x[n] at integer n. Interpolation requires an additional model.

### Complex sinusoids

Connect a rotating complex number to its real and imaginary projections.

**Knowledge check.** Which component of exp(jθ) equals sin(θ)?

**Expected reasoning.** Euler’s identity gives exp(jθ) = cos(θ) + j sin(θ).

### Shifting, reversal, and scaling

Track the location of a pulse through a sequence of time operations.

**Knowledge check.** Where does a peak at t = 1 move under y(t) = x(2t)?

**Expected reasoning.** The argument must reach 1 at the peak. Solving 2t = 1 gives t = 0.5.

### Symmetry, energy, and support

Reconstruct a signal from its even and odd components and interpret finite-window energy.

**Knowledge check.** What does zero measured energy in a finite interval establish?

**Expected reasoning.** A signal may have nonzero values outside the observation interval.

## Systems and convolution

### Testing system properties

Apply superposition and time shifts to input–output examples and interpret a counterexample.

**Knowledge check.** How many valid counterexamples are needed to disprove linearity?

**Expected reasoning.** Linearity must hold for every input and coefficient. A single mismatch suffices.

### Continuous-time convolution

Construct an LTI output by reversing, sliding, multiplying, and integrating.

**Knowledge check.** For unit-height rectangles, what determines the convolution at a given shift?

**Expected reasoning.** The pointwise product equals one on the overlap and zero elsewhere, so its integral is the overlap length.

### Discrete-time convolution

Compute an output sample as a finite sum over an indexed overlap.

**Knowledge check.** Two finite sequences of lengths 3 and 4 have a full convolution array of what length?

**Expected reasoning.** The extreme output indices span 3 + 4 − 1 = 6 positions.

### Differential and difference equations

Connect feedback, state, and initial conditions to a system’s output.

**Knowledge check.** What does a multiplier of −0.5 on the previous output produce after an impulse?

**Expected reasoning.** Each new zero-input sample reverses the sign and halves the magnitude.

## Fourier analysis

### Fourier series synthesis

Reconstruct a periodic waveform from harmonically related components.

**Knowledge check.** Where can a periodic signal of period T have Fourier-series lines?

**Expected reasoning.** A Fourier series uses exp(j2πkt/T), with integer harmonic index k.

### Continuous-time Fourier transform

Relate pulse duration and time shifts to the magnitude and phase of a continuous spectrum.

**Knowledge check.** For the Hz convention, what is X(0)?

**Expected reasoning.** At zero frequency the complex exponential is one, leaving the signed integral.

### Discrete-time Fourier transform

Relate a finite sequence to its continuous, periodic spectrum.

**Knowledge check.** What is the period of the DTFT in radians per sample?

**Expected reasoning.** The factor exp(−j2πn) equals one for each integer n.

### DFT, FFT, and spectral leakage

Compare finite DFT bins with the DTFT and observe the effect of record length and window choice.

**Knowledge check.** What does zero-padding a fixed record change?

**Expected reasoning.** Padding samples the same windowed spectrum at a finer set of frequencies.

### Time–frequency analysis

Read a spectrogram and choose a window length that resolves either fast events or close frequencies. Explain why the frame duration L/fₛ and the frequency spread fₛ/L cannot both shrink, and how window shape and dynamic range change what a spectrogram shows.

**Knowledge check.** What does halving the STFT window length do?

**Expected reasoning.** The time spread is L/fₛ and the frequency spread is about fₛ/L, so halving L halves one and doubles the other.

### Frequency response

Predict gain and phase of a sinusoidal steady-state response.

**Knowledge check.** What multiplies the amplitude of a sinusoidal input at steady state?

**Expected reasoning.** Complex multiplication scales the magnitude by |H| and adds the phase of H.

## Sampling and modulation

### Sampling and reconstruction

Predict the frequency a sampler will capture, check it in the spectrum, and compare the reconstruction with the original between sample instants.

**Knowledge check.** Which operation can prevent out-of-band energy from folding into baseband?

**Expected reasoning.** An analog anti-alias filter limits the bandwidth before the sampling operation.

### Modulation and frequency translation

Observe the paired frequency shifts caused by multiplication by a cosine.

**Knowledge check.** A 2 Hz cosine multiplied by a 10 Hz cosine yields positive-frequency components at which frequencies?

**Expected reasoning.** The difference and sum frequencies are 10 − 2 and 10 + 2.

## Complex transforms

### Laplace transform and convergence

Connect a rational expression and its region of convergence to a continuous-time impulse response.

**Knowledge check.** For a causal rational CT system with all poles strictly left of the imaginary axis, where is the imaginary axis?

**Expected reasoning.** The causal ROC extends rightward from the rightmost pole, including Re(s) = 0.

### Z-transform and convergence

Compare the Z-transform of right- and left-sided sequences and identify when the DTFT exists.

**Knowledge check.** A rational sequence has a DTFT when the ROC contains what set?

**Expected reasoning.** On z = exp(jω), the Z-transform becomes the DTFT wherever the defining sum converges.

### Poles, zeros, and stability

Use pole–zero location together with the ROC to predict stability and spectral behavior.

**Knowledge check.** What additional information can distinguish different impulse responses with the same rational expression?

**Expected reasoning.** The region of convergence determines the sidedness associated with the inverse transform.
