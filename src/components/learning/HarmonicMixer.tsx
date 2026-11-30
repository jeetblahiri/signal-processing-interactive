'use client';

import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { Volume2, Square } from 'lucide-react';
import type { Experiment } from '../../lib/signal-engine/types.ts';
import {
  activeHarmonics,
  mixerAudioCycle,
  mixerCoefficients,
  mixerExperiment,
  mixerPresets,
  mixerTraces,
  presetHarmonics,
  type MixerHarmonic,
  type MixerPreset,
} from '../../lib/transforms/harmonic-mixer.ts';
import { LessonChart } from './LessonChart';
import './harmonic-mixer.css';

const show = (v: number) => String(Number(v.toPrecision(4)));
const pitchFactor = 110;
type Audition = 'fundamental' | 'mix';

export default function HarmonicMixer({ load }: { load: (exp: Experiment) => void }) {
  const [preset, setPreset] = useState<MixerPreset | 'custom'>('square');
  const [partials, setPartials] = useState(() => presetHarmonics('square'));
  const [fundamental, setFundamental] = useState(1);
  const [selected, setSelected] = useState(3);
  const [solo, setSolo] = useState<number | null>(null);
  const [playing, setPlaying] = useState<Audition | null>(null);
  const [audioError, setAudioError] = useState('');
  const audio = useRef<AudioContext | null>(null);
  const partial = partials[selected - 1];
  const active = useMemo(() => activeHarmonics(partials, solo), [partials, solo]);
  const summed = useMemo(() => mixerCoefficients(active), [active]);
  const selectedPair = useMemo(() => mixerCoefficients([partial]), [partial]);
  const traces = useMemo(
    () => mixerTraces(selectedPair, summed, fundamental),
    [selectedPair, summed, fundamental],
  );
  const inMix = active.some((h) => h.order === selected);
  const frequency = selected * fundamental;
  const degrees = Math.abs(partial.phase);
  const angle = degrees === 90 ? 'π/2' : degrees === 180 ? 'π' : degrees + 'π/180';

  function closeAudio() {
    const context = audio.current;
    audio.current = null;
    if (context && context.state !== 'closed') void context.close().catch(() => {});
  }

  useEffect(() => closeAudio, []);

  function stop() {
    closeAudio();
    setPlaying(null);
    setAudioError('');
  }

  function edit(change: Partial<MixerHarmonic>) {
    stop();
    setPreset('custom');
    setPartials((items) => items.map((h) => (h.order === selected ? { ...h, ...change } : h)));
  }

  function choosePreset(value: MixerPreset) {
    stop();
    setPreset(value);
    setPartials(presetHarmonics(value));
    setSelected(value === 'pure' ? 1 : value === 'pair' ? 2 : 3);
    setSolo(null);
  }

  async function listen(kind: Audition) {
    stop();
    if (typeof window.AudioContext !== 'function') {
      setAudioError('Audio playback is unavailable in this browser.');
      return;
    }
    let context: AudioContext | undefined;
    try {
      context = new AudioContext();
      audio.current = context;
      setPlaying(kind);
      await context.resume();
      if (audio.current !== context) return;
      const cycle = mixerAudioCycle(kind === 'mix' ? active : [partials[0]], partials);
      const buffer = context.createBuffer(1, cycle.length, context.sampleRate);
      buffer.getChannelData(0).set(cycle);
      const source = context.createBufferSource();
      const envelope = context.createGain();
      source.buffer = buffer;
      source.loop = true;
      source.playbackRate.value = (pitchFactor * fundamental * cycle.length) / context.sampleRate;
      const start = context.currentTime;
      const end = start + 1.5;
      envelope.gain.setValueAtTime(0, start);
      envelope.gain.linearRampToValueAtTime(1, start + 0.015);
      envelope.gain.setValueAtTime(1, end - 0.04);
      envelope.gain.linearRampToValueAtTime(0, end);
      source.connect(envelope);
      envelope.connect(context.destination);
      source.onended = () => {
        if (audio.current === context) stop();
      };
      source.start(start);
      source.stop(end);
    } catch {
      if (context && audio.current !== context) return;
      stop();
      setAudioError('Playback could not start. Try the audio control again.');
    }
  }

  return (
    <section className="harmonic-mixer" aria-label="Harmonic mixer">
      <div className="hm-header">
        <div>
          <h3>Harmonic mixer</h3>
          <p>Select a frequency line. Change its phase and watch which features of the wave move.</p>
        </div>
        <div className="hm-selects">
          <label>
            Starting mix
            <select
              aria-label="Mixer preset"
              value={preset}
              onChange={(e) => choosePreset(e.target.value as MixerPreset)}
            >
              {preset === 'custom' && (
                <option value="custom" disabled>
                  Custom mix
                </option>
              )}
              {Object.entries(mixerPresets).map(([id, name]) => (
                <option key={id} value={id}>
                  {name}
                </option>
              ))}
            </select>
          </label>
          <label>
            Fundamental
            <select
              aria-label="Mixer fundamental frequency"
              value={fundamental}
              onChange={(e) => {
                stop();
                setFundamental(Number(e.target.value));
              }}
            >
              {[0.5, 1, 2, 4].map((f) => (
                <option key={f} value={f}>
                  {f} Hz
                </option>
              ))}
            </select>
          </label>
        </div>
      </div>

      <div className="hm-spectrum" role="group" aria-label="One-sided harmonic amplitude spectrum">
        <div className="hm-spectrum-heading">
          <strong>One-sided amplitude spectrum</strong>
          <span>Frequency (Hz)</span>
        </div>
        <div className="hm-bands">
          <div className="hm-axis" aria-hidden="true">
            <span>1.5</span>
            <span>0.75</span>
            <span>0</span>
          </div>
          {partials.map((h) => {
            const enabled = active.some((t) => t.order === h.order);
            const amplitude = enabled ? h.amplitude : 0;
            return (
              <button
                key={h.order}
                type="button"
                className="hm-band"
                aria-label={'Select harmonic ' + h.order}
                aria-pressed={selected === h.order}
                title={
                  'k = ' + h.order + ' · ' + h.order * fundamental + ' Hz · amplitude ' + show(amplitude)
                }
                onClick={() => setSelected(h.order)}
              >
                <span className="hm-track" aria-hidden="true">
                  <span
                    className="hm-line"
                    style={{ '--hm-height': (100 * amplitude) / 1.5 + '%' } as CSSProperties}
                  />
                </span>
                <span className="hm-tick">{show(h.order * fundamental)}</span>
              </button>
            );
          })}
        </div>
      </div>

      <div className="hm-channel">
        <div className="hm-channel-label">
          <strong>Harmonic {selected}</strong>
          <span>{show(frequency)} Hz</span>
        </div>
        <label className="hm-slider">
          <span>
            Amplitude <output>{show(partial.amplitude)}</output>
          </span>
          <input
            aria-label="Harmonic amplitude"
            type="range"
            min="0"
            max="1.5"
            step="0.005"
            value={partial.amplitude}
            onChange={(e) => edit({ amplitude: Number(e.target.value) })}
          />
        </label>
        <label className="hm-slider">
          <span>
            Phase <output>{partial.phase}°</output>
          </span>
          <input
            aria-label="Harmonic phase"
            type="range"
            min="-180"
            max="180"
            step="1"
            value={partial.phase}
            onChange={(e) => edit({ phase: Number(e.target.value) })}
          />
        </label>
        <div className="hm-toggles">
          <button
            type="button"
            aria-label="Mute harmonic"
            aria-pressed={partial.muted}
            onClick={() => {
              if (solo === selected) setSolo(null);
              edit({ muted: !partial.muted });
            }}
          >
            Mute
          </button>
          <button
            type="button"
            aria-label="Solo harmonic"
            aria-pressed={solo === selected}
            onClick={() => {
              stop();
              if (partial.muted) edit({ muted: false });
              setSolo(solo === selected ? null : selected);
            }}
          >
            Solo
          </button>
        </div>
      </div>
      <LessonChart
        title="Harmonic synthesis"
        xLabel="Time (s)"
        series={[
          {
            label: 'Selected component' + (inMix ? '' : ' (excluded)'),
            points: traces.component,
            color: '#69d9c8',
          },
          { label: 'Mixed waveform', points: traces.mix, color: '#b9a3ff' },
        ]}
      />
      <div className="hm-reading">
        <p>
          <strong>Selected component</strong> {show(partial.amplitude)} cos(2π · {show(frequency)}t
          {partial.phase !== 0 && (partial.phase < 0 ? ' − ' : ' + ') + angle})
        </p>
        {inMix ? (
          <p>
            In the two-sided spectrum, the lines at ±{show(frequency)} Hz each have magnitude{' '}
            {show(partial.amplitude / 2)}. Their phases are {partial.phase}° at positive frequency and{' '}
            {partial.phase === 0 ? 0 : -partial.phase}° at negative frequency.
          </p>
        ) : (
          <p>
            The mix has zero magnitude at ±{show(frequency)} Hz. The component trace shows the selected
            amplitude and phase before mixing.
          </p>
        )}
      </div>
      <div className="hm-footer">
        <div className="hm-audio">
          <button
            type="button"
            disabled={partials[0].amplitude === 0}
            aria-pressed={playing === 'fundamental'}
            onClick={() => void listen('fundamental')}
          >
            <Volume2 size={15} /> Hear fundamental
          </button>
          <button
            type="button"
            disabled={!active.length}
            aria-pressed={playing === 'mix'}
            onClick={() => void listen('mix')}
          >
            <Volume2 size={15} /> Hear mix
          </button>
          {playing && (
            <button type="button" onClick={stop}>
              <Square size={13} /> Stop audio
            </button>
          )}
        </div>
        <button
          type="button"
          className="hm-open"
          onClick={() => {
            stop();
            load(mixerExperiment(partials, fundamental, solo));
          }}
        >
          Open mix in Studio
        </button>
      </div>
      <p className="hm-note">
        Audio plays the waveform {pitchFactor}× faster for 1.5 seconds. The {show(fundamental)} Hz
        fundamental sounds at {show(fundamental * pitchFactor)} Hz.
      </p>
      {audioError && <p role="status">{audioError}</p>}
    </section>
  );
}
