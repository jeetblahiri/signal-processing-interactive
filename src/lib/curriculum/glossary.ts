import { lessons } from './lessons.ts';

export type GlossaryEntry = { term: string; definition: string; lesson: string };

/** Short definitions linked to the lesson that develops each idea. */
export const glossary: GlossaryEntry[] = [
  { term: 'Aliasing', lesson: 'sampling', definition: 'A frequency above half the sampling rate appearing as a lower frequency after sampling, because both produce the same samples.' },
  { term: 'Amplitude', lesson: 'fundamentals', definition: 'The peak size of an oscillation. For A·sin(2πft), the values range from −A to +A.' },
  { term: 'Angular frequency', lesson: 'fundamentals', definition: 'ω = 2πf, the rate at which the phase advances, in radians per second (CT) or radians per sample (DT).' },
  { term: 'Anti-alias filter', lesson: 'sampling', definition: 'An analog low-pass filter placed before a sampler so that no energy above fₛ/2 can fold into the band of interest.' },
  { term: 'BIBO stability', lesson: 'systems', definition: 'Bounded input, bounded output: every bounded input produces a bounded output. For an LTI system, the impulse response is absolutely integrable or summable.' },
  { term: 'Bin', lesson: 'dft', definition: 'One DFT output X[k], centred at k·fₛ/N Hz. Neighbouring bins are fₛ/N apart.' },
  { term: 'Carrier', lesson: 'modulation', definition: 'A high-frequency sinusoid that is multiplied by a message to move the message’s spectrum to a new frequency band.' },
  { term: 'Causality', lesson: 'systems', definition: 'A system is causal when its output at any time depends only on present and past inputs.' },
  { term: 'Continuous-time signal', lesson: 'representations', definition: 'A function x(t) with a value at every real time t.' },
  { term: 'Convolution', lesson: 'convolution-ct', definition: 'The operation y = x * h that gives an LTI system’s output from its input and impulse response: flip, slide, multiply, and integrate or sum.' },
  { term: 'Decimation', lesson: 'transformations', definition: 'Keeping every M-th sample, y[n] = x[Mn]. The discarded samples are lost.' },
  { term: 'DFT', lesson: 'dft', definition: 'Discrete Fourier transform: N complex coefficients that describe a record of N samples at N equally spaced frequencies.' },
  { term: 'Difference equation', lesson: 'equations', definition: 'A recursion that relates the present output to past outputs and inputs, such as y[n] = a·y[n−1] + x[n].' },
  { term: 'Discrete-time signal', lesson: 'representations', definition: 'A sequence x[n] defined only at integer indices n.' },
  { term: 'DTFT', lesson: 'dtft', definition: 'Discrete-time Fourier transform: a continuous spectrum X(e^{jω}) of a sequence that repeats every 2π rad/sample.' },
  { term: 'Dynamic range', lesson: 'stft', definition: 'The span in dB between the strongest component a display shows and the weakest. A wide range reveals noise floors and window side lobes.' },
  { term: 'Energy signal', lesson: 'classification', definition: 'A signal with finite total energy ∫|x|² dt (or Σ|x[n]|²). Its average power is zero.' },
  { term: 'Euler’s identity', lesson: 'complex', definition: 'e^{jθ} = cos θ + j sin θ, which connects complex exponentials to sinusoids.' },
  { term: 'Even and odd parts', lesson: 'classification', definition: 'xₑ = [x(t) + x(−t)]/2 and xₒ = [x(t) − x(−t)]/2. Every signal is their sum.' },
  { term: 'FFT', lesson: 'dft', definition: 'Fast Fourier transform: an algorithm that computes the DFT with about N·log₂N operations instead of N².' },
  { term: 'Fourier coefficient', lesson: 'series', definition: 'cₖ, the complex amplitude of the k-th harmonic in a Fourier series. Its magnitude and angle give the harmonic’s size and phase.' },
  { term: 'Fourier transform', lesson: 'ctft', definition: 'X(f) = ∫x(t)e^{−j2πft}dt, the continuous spectrum of a non-periodic signal.' },
  { term: 'Frequency', lesson: 'fundamentals', definition: 'The number of cycles per second (Hz) in continuous time, or cycles per sample in discrete time.' },
  { term: 'Frequency response', lesson: 'response', definition: 'H(e^{jω}) or H(jω): the complex gain an LTI system applies to a sinusoid at each frequency.' },
  { term: 'Gibbs phenomenon', lesson: 'series', definition: 'The roughly 9% overshoot that a truncated Fourier series shows next to a jump, however many terms it has.' },
  { term: 'Group delay', lesson: 'response', definition: 'τ_g = −dφ/dω, the delay a filter applies to the envelope of a narrow band of frequencies.' },
  { term: 'Harmonic', lesson: 'series', definition: 'A component at an integer multiple k/T of a periodic signal’s fundamental frequency.' },
  { term: 'Hop size', lesson: 'stft', definition: 'The number of samples H between the starts of neighbouring STFT frames. Overlap is 1 − H/L.' },
  { term: 'Impulse response', lesson: 'convolution-ct', definition: 'h(t) or h[n], the output of an LTI system when the input is a unit impulse. It fully characterises the system.' },
  { term: 'Laplace transform', lesson: 'laplace', definition: 'X(s) = ∫x(t)e^{−st}dt with s = σ + jω, which extends the Fourier transform to growing and decaying exponentials.' },
  { term: 'Linearity', lesson: 'systems', definition: 'Superposition: T{a·x₁ + b·x₂} = a·T{x₁} + b·T{x₂} for all inputs and constants.' },
  { term: 'LTI system', lesson: 'systems', definition: 'A linear, time-invariant system. Its impulse response determines its output for every input.' },
  { term: 'Nyquist rate', lesson: 'sampling', definition: 'Twice the highest frequency in a band-limited signal. Sampling faster than this rate avoids aliasing.' },
  { term: 'Parseval’s theorem', lesson: 'series', definition: 'Power or energy is the same whether you compute it in time or in frequency, for example P = Σ|cₖ|².' },
  { term: 'Period', lesson: 'fundamentals', definition: 'The smallest positive shift T for which x(t + T) = x(t). For a sinusoid, T = 1/f.' },
  { term: 'Phase', lesson: 'fundamentals', definition: 'The starting angle φ of a sinusoid. It shifts the waveform in time by φ/(2πf).' },
  { term: 'Phasor', lesson: 'complex', definition: 'The complex number A·e^{jφ} that stores a sinusoid’s amplitude and phase. Its frequency is understood from context.' },
  { term: 'Pole', lesson: 'poles', definition: 'A value of s or z where a rational transfer function becomes infinite. Poles set a system’s natural modes and stability.' },
  { term: 'Power signal', lesson: 'classification', definition: 'A signal with finite, nonzero average power, such as a sinusoid. Its total energy is infinite.' },
  { term: 'Region of convergence', lesson: 'laplace', definition: 'The set of s (or z) values where a Laplace (or Z) transform converges. It fixes which signal a formula describes.' },
  { term: 'Sampling period', lesson: 'sampling', definition: 'Tₛ = 1/fₛ, the time between consecutive samples.' },
  { term: 'Short-time Fourier transform', lesson: 'stft', definition: 'A sequence of DFTs of windowed frames that slide along a signal. Its magnitude is the spectrogram.' },
  { term: 'Sideband', lesson: 'modulation', definition: 'A copy of the message spectrum just above or just below the carrier, at f_c ± f_m.' },
  { term: 'Sinc', lesson: 'ctft', definition: 'sinc(u) = sin(πu)/(πu), the Fourier transform of a rectangular pulse and the kernel of ideal reconstruction.' },
  { term: 'Spectral leakage', lesson: 'dft', definition: 'Energy from one tone spreading into many DFT bins when the record does not hold a whole number of cycles.' },
  { term: 'Spectrogram', lesson: 'stft', definition: 'A picture of a signal’s spectrum over time: the magnitude of the short-time Fourier transform, frame by frame.' },
  { term: 'Support', lesson: 'classification', definition: 'The range of times where a signal is nonzero.' },
  { term: 'Time constant', lesson: 'equations', definition: 'τ in e^{−t/τ}: the time for a first-order response to fall to about 37% of its starting value.' },
  { term: 'Time–frequency trade-off', lesson: 'stft', definition: 'A window of L samples spreads events over about L/fₛ in time and fₛ/L in frequency, so sharpening one blurs the other.' },
  { term: 'Time invariance', lesson: 'systems', definition: 'Shifting the input only shifts the output: x(t − t₀) produces y(t − t₀).' },
  { term: 'Time reversal', lesson: 'transformations', definition: 'y(t) = x(−t), the mirror image of a signal about t = 0.' },
  { term: 'Time scaling', lesson: 'transformations', definition: 'y(t) = x(at). |a| > 1 compresses the signal in time, and |a| < 1 stretches it.' },
  { term: 'Time shift', lesson: 'transformations', definition: 'y(t) = x(t − d). A positive d delays the signal (moves it right).' },
  { term: 'Window function', lesson: 'dft', definition: 'A taper such as Hann or Hamming applied to a record before a DFT. It reduces leakage and widens the main lobe.' },
  { term: 'Window length', lesson: 'stft', definition: 'The number of samples L in each STFT frame. It sets the time spread L/fₛ and the frequency spread of about fₛ/L.' },
  { term: 'Z-transform', lesson: 'ztransform', definition: 'X(z) = Σx[n]z^{−n}. On the unit circle it becomes the DTFT.' },
  { term: 'Zero', lesson: 'poles', definition: 'A value of s or z where a transfer function equals zero. A zero near the jω axis or unit circle creates a notch.' },
  { term: 'Zero-order hold', lesson: 'sampling', definition: 'Reconstruction that holds each sample value constant until the next sample, giving a staircase.' },
  { term: 'Zero-padding', lesson: 'dft', definition: 'Appending zeros to a record before a DFT. It samples the spectrum more finely but does not improve resolution.' },
];

export function searchGlossary(query: string): GlossaryEntry[] {
  const q = query.trim().toLowerCase();
  if (!q) return glossary;
  return glossary.filter(
    (entry) => entry.term.toLowerCase().includes(q) || entry.definition.toLowerCase().includes(q),
  );
}

export function validateGlossary() {
  const ids = new Set(lessons.map((l) => l.id));
  for (const entry of glossary)
    if (!ids.has(entry.lesson)) throw new Error('Unknown glossary lesson: ' + entry.term);
}
