import test from 'node:test';
import assert from 'node:assert/strict';
import { buildExample, type ExampleId } from '../src/lib/workspace/examples.ts';
import { compile, validateGraph } from '../src/lib/signal-engine/index.ts';
import {
  amplitudeSpectrum,
  frequencyRecord,
  nearestFrame,
  spectrogram,
  validateFrequencySettings,
} from '../src/lib/transforms/studio-frequency.ts';

const near = (a: number, b: number, tol: number, what = '') =>
  assert.ok(Math.abs(a - b) <= tol, `${what} expected ${b} ± ${tol}, got ${a}`);
const fn = (id: ExampleId) => {
  const exp = buildExample(id);
  return compile(exp.nodes, exp.selected!);
};
/** The example's own record and settings, as the Studio frequency view computes them. */
function analysis(id: ExampleId, node?: string) {
  const exp = buildExample(id),
    settings = exp.instruments!.frequency!;
  assert.ok(validateFrequencySettings(settings), id + ' frequency settings');
  const record = frequencyRecord(exp.nodes, node ?? exp.selected!, exp.view, settings.ctCount);
  return { exp, settings, record };
}
const node = (id: ExampleId, name: RegExp) => buildExample(id).nodes.find((n) => name.test(n.name))!.id;

test('every real-world preset validates and is selected on its final signal', () => {
  for (const id of ['vowel', 'ecg', 'eeg', 'fm', 'room'] as ExampleId[]) {
    const exp = buildExample(id);
    validateGraph(exp.nodes);
    assert.ok(exp.nodes.find((n) => n.id === exp.selected)!.visible, id + ' shows its selected signal');
  }
});

test('the vowel repeats every 1/120 s and its strongest harmonic sits under the first formant', () => {
  const x = fn('vowel');
  for (const t of [0.0013, 0.0047]) near(x(t + 1 / 120), x(t), 1e-9, 'periodic');
  const { record } = analysis('vowel');
  const s = amplitudeSpectrum(record, 'hann', 4);
  const peak = s.peakIndex! * s.binSpacing;
  near(peak, 720, 12, 'harmonic 6 × 120 Hz lies nearest F1 = 730 Hz');
  // F2 lifts the harmonics around 1,090 Hz above the trough between the formants.
  const at = (f: number) => s.amplitudes[Math.round(f / s.binSpacing)];
  assert.ok(at(1080) > at(1440) && at(2400) > at(1920), 'formant humps at F2 and F3');
});

test('the ECG beats at 72 bpm and its spectrum has a sharp 50 Hz hum line', () => {
  const clean = buildExample('ecg');
  const heart = compile(clean.nodes, node('ecg', /^Clean ECG/));
  near(heart(0.34), heart(0.34 + 60 / 72), 1e-9);
  assert.ok(heart(0.34) > 1.1, 'R peak');
  const { record } = analysis('ecg');
  const s = amplitudeSpectrum(record, 'hann', 1);
  const bin = (f: number) => Math.round(f / s.binSpacing);
  near(s.amplitudes[bin(50)], 0.2, 0.03, 'hum amplitude');
  const neighbours = [45, 55].map((f) => s.amplitudes[bin(f)]);
  assert.ok(
    neighbours.every((a) => a < 0.05),
    'the hum is a narrow line',
  );
});

test('the EEG spectrogram shows alpha near 10 Hz early and beta near 20 Hz late', () => {
  const { record, settings } = analysis('eeg');
  near(record.rate, 256, 1e-9, 'a 256 Hz EEG sampling rate');
  const map = spectrogram(record, settings.window, settings.frameLength, settings.overlap);
  const peak = (t: number) => map.frames[nearestFrame(map.frames, t)].peakIndex! * map.binSpacing;
  near(peak(2), 10, 1, 'alpha');
  near(peak(5.5), 20, 1, 'beta');
});

test('the FM pair share endpoints, and the quadratic ridge is a parabola', () => {
  for (const [name, f1] of [
    [/^Linear FM/, 350],
    [/^Quadratic FM/, 200],
  ] as const) {
    const { record, settings } = analysis('fm', node('fm', name));
    const map = spectrogram(record, settings.window, settings.frameLength, settings.overlap);
    const peak = (t: number) => map.frames[nearestFrame(map.frames, t)].peakIndex! * map.binSpacing;
    near(peak(1), f1, 2 * map.binSpacing, String(name) + ' at 1 s');
    near(
      peak(1.9),
      name.source.includes('Linear') ? 620 : 591.5,
      3 * map.binSpacing,
      String(name) + ' late',
    );
  }
});

test('the room response arrives at 1 ms and its tail falls about 60 dB in RT60 = 0.5 s', () => {
  const x = fn('room');
  near(x(0.001), 1, 1e-9, 'direct sound');
  const rms = (a: number, b: number) => {
    let sum = 0,
      n = 0;
    for (let t = a; t < b; t += 1e-4, n++) sum += x(t) ** 2;
    return Math.sqrt(sum / n);
  };
  const drop = 20 * Math.log10(rms(0.4, 0.45) / rms(0.05, 0.1));
  near(drop, -20 * Math.log10(Math.E) * 13.8 * 0.35, 3, 'decay over 0.35 s');
});
