'use client';

import { useMemo, useState, type CSSProperties } from 'react';
import type { Experiment } from '../../lib/signal-engine/types.ts';
import {
  activeHarmonics,
  mixerAudioRecords,
  mixerCoefficients,
  mixerExperiment,
  mixerPresets,
  mixerTraces,
  presetHarmonics,
  type MixerHarmonic,
  type MixerPreset,
} from '../../lib/transforms/harmonic-mixer.ts';
import { useLabSetting } from './LabScope';
import { LessonChart } from './LessonChart';
import ListenControls from '../audio/ListenControls';
import './harmonic-mixer.css';

const show = (v: number) => String(Number(v.toPrecision(4)));
const pitchFactor = 110;

export default function HarmonicMixer({ load }: { load: (exp: Experiment) => void }) {
  const [preset, setPreset] = useLabSetting<MixerPreset | 'custom'>('preset', 'square');
  const [partials, setPartials] = useLabSetting('partials', () => presetHarmonics('square'));
  const [fundamental, setFundamental] = useLabSetting('fundamental', 1);
  const [selected, setSelected] = useLabSetting('harmonic', 3);
  const [solo, setSolo] = useState<number | null>(null);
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

  function edit(change: Partial<MixerHarmonic>) {
    setPreset('custom');
    setPartials((items) => items.map((h) => (h.order === selected ? { ...h, ...change } : h)));
  }

  function choosePreset(value: MixerPreset) {
    setPreset(value);
    setPartials(presetHarmonics(value));
    setSelected(value === 'pure' ? 1 : value === 'pair' ? 2 : 3);
    setSolo(null);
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
              onChange={(e) => setFundamental(Number(e.target.value))}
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
      <ListenControls
        className="hm-listen"
        tracks={[
          {
            key: 'fundamental',
            label: 'fundamental',
            disabled: partials[0].amplitude === 0 ? 'The fundamental has zero amplitude.' : undefined,
          },
          {
            key: 'mix',
            label: 'mix',
            disabled: active.length ? undefined : 'Every harmonic is muted or silent.',
          },
        ]}
        resetKey={JSON.stringify([partials, fundamental, solo])}
        render={(keys) =>
          mixerAudioRecords(
            partials,
            active,
            fundamental,
            keys as ('fundamental' | 'mix')[],
            pitchFactor,
          )
        }
        note={
          <>
            Audio plays the waveform {pitchFactor}× faster for 1.5 seconds. The {show(fundamental)} Hz
            fundamental sounds at {show(fundamental * pitchFactor)} Hz. Change a harmonic&apos;s phase
            and listen again: the shape changes, but the sound barely does, because the ear mostly hears
            the magnitude of each steady harmonic.
          </>
        }
      />
      <div className="hm-footer">
        <button
          type="button"
          className="hm-open"
          onClick={() => load(mixerExperiment(partials, fundamental, solo))}
        >
          Open mix in Studio
        </button>
      </div>
    </section>
  );
}
