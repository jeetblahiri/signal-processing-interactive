import type { Domain } from '../signal-engine/types.ts';
export type ExampleId =
  | 'beats'
  | 'sweep'
  | 'echo'
  | 'leakage'
  | 'smoothing'
  | 'ringdown'
  | 'vowel'
  | 'ecg'
  | 'eeg'
  | 'fm'
  | 'room';
export type ExampleCategory = 'concept' | 'real-world';
export const exampleCategories: { id: ExampleCategory; title: string; lead: string }[] = [
  {
    id: 'concept',
    title: 'Concept investigations',
    lead: 'Small graphs that isolate one idea.',
  },
  {
    id: 'real-world',
    title: 'Real-world signal models',
    lead: 'Synthetic models with published, textbook parameters. Every part is an editable node, so you can see how the signal is built and change it.',
  },
];
export type StudioExample = {
  id: ExampleId;
  title: string;
  domain: Domain;
  category: ExampleCategory;
  question: string;
  action: string;
  /** How the synthetic model is built and where its numbers come from. */
  model?: string;
  /** Default Listen speed for continuous-time playback; 1 plays the signal in real time. */
  listenSpeed?: number;
};
export const examples: StudioExample[] = [
  {
    id: 'beats',
    title: 'Beating tones',
    domain: 'ct',
    category: 'concept',
    question: 'Why does the amplitude swell and fade?',
    action:
      'Measure the spacing between envelope peaks. Switch to Frequency to find the two contributing tones.',
  },
  {
    id: 'sweep',
    title: 'Track a chirp',
    domain: 'ct',
    category: 'concept',
    question: 'Where does the frequency change happen?',
    action:
      'Move the spectrogram frame through the record. Compare its strongest bin with the upward sweep.',
  },
  {
    id: 'echo',
    title: 'Trace an echo',
    domain: 'dt',
    category: 'concept',
    question: 'Which input sample produced the echo?',
    action:
      'Follow the sum at n = 5 into the gain and delay nodes. Inspect the original sample at n = 1.',
  },
  {
    id: 'leakage',
    title: 'Spectral leakage',
    domain: 'dt',
    category: 'concept',
    question: 'Why does one tone appear in several bins?',
    action:
      'Compare the rectangular and Hann analysis windows around a tone that falls halfway between two DFT bins.',
  },
  {
    id: 'smoothing',
    title: 'Average a noisy sequence',
    domain: 'dt',
    category: 'concept',
    question: 'What goes into one smoothed sample?',
    action:
      'Trace the five weighted input samples at n = 4. Compare the variation in the noisy input with the filtered output.',
  },
  {
    id: 'ringdown',
    title: 'A decaying oscillation',
    domain: 'ct',
    category: 'concept',
    question: 'How fast does a resonance die away?',
    action:
      'Cursors A and B are one cycle apart. Compare their amplitudes, then change the decay rate in the inspector.',
  },
  {
    id: 'vowel',
    title: 'Vowel /a/ from voice and vocal tract',
    domain: 'ct',
    category: 'real-world',
    question: 'Why do harmonics 120 Hz apart still sound like "ah"?',
    action:
      'In the spectrum, find the harmonics of 120 Hz and the three humps they rise into: the formants. Listen at 1×, then change F1 and F2 to 270 Hz and 2,290 Hz to hear "ee".',
    model:
      'Source–filter model. A vocal-tract impulse response, three damped resonances at the formants F1 = 730 Hz, F2 = 1,090 Hz and F3 = 2,440 Hz of an adult male /a/ (Peterson and Barney, 1952), repeats every 1/120 s, the glottal period. Each decay rate is π times the formant bandwidth (90, 110 and 170 Hz).',
    listenSpeed: 1,
  },
  {
    id: 'ecg',
    title: 'ECG with powerline hum',
    domain: 'ct',
    category: 'real-world',
    question: 'Which part of this trace comes from the heart, and which from the wall socket?',
    action:
      'Find the heartbeat harmonics 1.2 Hz apart and the sharp line at 50 Hz. Select the hum node and set it to 60 Hz for North American mains, or hide it to see the clean trace.',
    model:
      'Five Gaussian waves (P, Q, R, S and T, in millivolts) make one beat that repeats at 72 beats per minute (RR = 0.833 s). A 0.2 mV, 50 Hz sine models mains interference and 0.04 mV Gaussian noise models the electrode and amplifier.',
    listenSpeed: 1,
  },
  {
    id: 'eeg',
    title: 'EEG alpha and beta rhythms',
    domain: 'ct',
    category: 'real-world',
    question: 'When does the brain rhythm change, and to what frequency?',
    action:
      'Read the spectrogram: a 10 Hz alpha band fades out and a 20 Hz beta band appears. Change the frame length to see the two bands sharpen or blur.',
    model:
      'A 40 µV, 10 Hz alpha packet centred at 2 s (relaxed, eyes closed) and a 15 µV, 20 Hz beta packet centred at 5.5 s (alert), over 6 µV of broadband background noise. The analysis samples 8 s at 256 Hz, a common EEG rate.',
    listenSpeed: 10,
  },
  {
    id: 'fm',
    title: 'Linear and quadratic FM chirps',
    domain: 'ct',
    category: 'real-world',
    question: 'How does the sweep law change the spectrogram ridge?',
    action:
      'The selected quadratic sweep draws a parabola. Select the linear chirp to see a straight ridge, then compare how each sounds at 1×.',
    model:
      'Both sweep from 50 Hz to 650 Hz in 2 s. The linear chirp follows f(t) = 50 + 300t; the quadratic one follows f(t) = 50 + 150t². Radar, sonar and bat calls use sweeps like these.',
    listenSpeed: 1,
  },
  {
    id: 'room',
    title: 'Room impulse response',
    domain: 'ct',
    category: 'real-world',
    question: 'How long does a clap take to die away in this room?',
    action:
      'In the spectrogram the color falls by 60 dB over the reverberation time RT60. Listen at 1×, then change the decay node to −6.9 /s to double RT60 to 1 s.',
    model:
      'A direct-path pulse and four early reflections between 4 and 14 ms, followed by Gaussian noise whose envelope decays as e^(−13.8t), so the level falls 60 dB in RT60 = 0.5 s, like a small lecture room.',
    listenSpeed: 1,
  },
];
