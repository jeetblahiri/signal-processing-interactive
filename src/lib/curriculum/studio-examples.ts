import type { Domain } from '../signal-engine/types.ts';
export type ExampleId = 'beats' | 'sweep' | 'echo' | 'leakage' | 'smoothing' | 'ringdown';
export const examples: {
  id: ExampleId;
  title: string;
  domain: Domain;
  question: string;
  action: string;
}[] = [
  {
    id: 'beats',
    title: 'Beating tones',
    domain: 'ct',
    question: 'Why does the amplitude swell and fade?',
    action:
      'Measure the spacing between envelope peaks. Switch to Frequency to find the two contributing tones.',
  },
  {
    id: 'sweep',
    title: 'Track a chirp',
    domain: 'ct',
    question: 'Where does the frequency change happen?',
    action:
      'Move the spectrogram frame through the record. Compare its strongest bin with the upward sweep.',
  },
  {
    id: 'echo',
    title: 'Trace an echo',
    domain: 'dt',
    question: 'Which input sample produced the echo?',
    action:
      'Follow the sum at n = 5 into the gain and delay nodes. Inspect the original sample at n = 1.',
  },
  {
    id: 'leakage',
    title: 'Spectral leakage',
    domain: 'dt',
    question: 'Why does one tone appear in several bins?',
    action:
      'Compare the rectangular and Hann analysis windows around a tone that falls halfway between two DFT bins.',
  },
  {
    id: 'smoothing',
    title: 'Average a noisy sequence',
    domain: 'dt',
    question: 'What goes into one smoothed sample?',
    action:
      'Trace the five weighted input samples at n = 4. Compare the variation in the noisy input with the filtered output.',
  },
  {
    id: 'ringdown',
    title: 'A decaying oscillation',
    domain: 'ct',
    question: 'How fast does a resonance die away?',
    action:
      'Cursors A and B are one cycle apart. Compare their amplitudes, then change the decay rate in the inspector.',
  },
];
