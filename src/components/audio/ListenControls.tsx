'use client';

import { useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from 'react';
import { ArrowRightLeft, Headphones, Square, Volume2 } from 'lucide-react';
import {
  AudioRenderError,
  CT_SPEEDS,
  DT_RATES,
  prepareClips,
  type AudioRecord,
} from '../../lib/audio/render';
import { DEFAULT_VOLUME, sharedPlayer } from '../../lib/audio/player';
import './listen.css';

export type ListenTrack = { key: string; label: string; disabled?: string };

const volumeKey = 'phaseform:audio:volume:v1';
const subscribe = (listener: () => void) => sharedPlayer.subscribe(listener);
const snapshot = () => sharedPlayer.state;

function storedVolume() {
  try {
    const value = Number(globalThis.localStorage?.getItem(volumeKey));
    return globalThis.localStorage?.getItem(volumeKey) !== null && Number.isFinite(value)
      ? Math.min(1, Math.max(0, value))
      : DEFAULT_VOLUME;
  } catch {
    return DEFAULT_VOLUME;
  }
}

/** Playback speed for continuous time, or playback rate for discrete time. */
export function PlaybackChoice({
  domain,
  speed,
  rate,
  onSpeed,
  onRate,
}: {
  domain: 'ct' | 'dt';
  speed: number;
  rate?: number;
  onSpeed: (speed: number) => void;
  onRate?: (rate: number) => void;
}) {
  return domain === 'ct' ? (
    <label>
      Playback speed
      <select
        aria-label="Playback speed"
        value={speed}
        onChange={(e) => onSpeed(Number(e.target.value))}
      >
        {CT_SPEEDS.map((s) => (
          <option key={s} value={s}>
            {s === 1 ? '1× · real time' : s + '× · 1 Hz sounds at ' + s + ' Hz'}
          </option>
        ))}
      </select>
    </label>
  ) : (
    <label>
      Playback rate
      <select aria-label="Playback rate" value={rate} onChange={(e) => onRate?.(Number(e.target.value))}>
        {DT_RATES.map((r) => (
          <option key={r} value={r}>
            {r.toLocaleString('en-US')} samples/s
          </option>
        ))}
      </select>
    </label>
  );
}

/**
 * Play one or two tracks through the shared player. `render` receives the keys
 * of every enabled track and returns their records in that order. All of them
 * share one gain, so relative loudness survives even when one track plays alone.
 */
export default function ListenControls({
  title = 'Listen',
  tracks,
  render,
  note,
  children,
  resetKey,
  className,
}: {
  title?: string;
  tracks: ListenTrack[];
  render: (keys: string[]) => AudioRecord[];
  note: ReactNode;
  children?: ReactNode;
  resetKey?: string;
  className?: string;
}) {
  const owner = useRef(Symbol('listen')).current;
  const state = useSyncExternalStore(subscribe, snapshot, snapshot);
  const [volume, setVolume] = useState(DEFAULT_VOLUME);
  const mine = state.owner === owner;
  const enabled = tracks.filter((t) => !t.disabled);

  useEffect(() => {
    const v = storedVolume();
    setVolume(v);
    sharedPlayer.setVolume(v);
  }, []);
  useEffect(() => {
    const hide = () => {
      if (document.hidden) sharedPlayer.stop(owner);
    };
    document.addEventListener('visibilitychange', hide);
    return () => {
      document.removeEventListener('visibilitychange', hide);
      sharedPlayer.stop(owner);
    };
  }, [owner]);
  // Parameter edits make the clip stale, so stop it.
  useEffect(() => {
    sharedPlayer.stop(owner);
  }, [owner, resetKey]);

  function play(which: string[], label: string) {
    try {
      const keys = enabled.map((t) => t.key);
      const clips = prepareClips(render(keys));
      const chosen = which.map((key) => clips[keys.indexOf(key)]).filter(Boolean);
      if (!chosen.length) throw new AudioRenderError('Choose a signal to play.');
      if (chosen.every((clip) => clip.silent))
        throw new AudioRenderError(
          'This signal is constant over the playback interval, so there is nothing to hear. Speakers cannot reproduce a constant offset.',
        );
      void sharedPlayer.play(chosen, owner, label);
    } catch (error) {
      sharedPlayer.fail(
        owner,
        error instanceof Error ? error.message : 'This signal could not be prepared for playback.',
      );
    }
  }

  function changeVolume(v: number) {
    setVolume(v);
    sharedPlayer.setVolume(v);
    try {
      localStorage.setItem(volumeKey, String(v));
    } catch {
      // Volume still applies for this visit.
    }
  }

  const sequence = enabled.length === 2 ? enabled[0].label + ', then ' + enabled[1].label : null;
  const disabledNotes = tracks.filter((t) => t.disabled);
  return (
    <section className={'listen' + (className ? ' ' + className : '')} aria-label={title}>
      <div className="listen-head">
        <span className="listen-title">
          <Headphones size={15} aria-hidden="true" />
          {title}
        </span>
        {children && <div className="listen-options">{children}</div>}
      </div>
      <div className="listen-actions">
        {tracks.map((t) => (
          <button
            key={t.key}
            type="button"
            disabled={Boolean(t.disabled)}
            title={t.disabled}
            aria-pressed={mine && state.playing === t.label}
            onClick={() => play([t.key], t.label)}
          >
            <Volume2 size={14} aria-hidden="true" />
            Hear {t.label}
          </button>
        ))}
        {sequence && (
          <button
            type="button"
            aria-pressed={mine && state.playing === sequence}
            onClick={() =>
              play(
                enabled.map((t) => t.key),
                sequence,
              )
            }
          >
            <ArrowRightLeft size={14} aria-hidden="true" />
            A/B: {sequence}
          </button>
        )}
        {mine && state.playing && (
          <button type="button" className="listen-stop" onClick={() => sharedPlayer.stop(owner)}>
            <Square size={12} aria-hidden="true" />
            Stop
          </button>
        )}
        <label className="listen-volume">
          Volume
          <input
            type="range"
            aria-label="Playback volume"
            min={0}
            max={1}
            step={0.05}
            value={volume}
            onChange={(e) => changeVolume(e.currentTarget.valueAsNumber)}
          />
        </label>
      </div>
      <p className="listen-note">{note}</p>
      {disabledNotes.map((t) => (
        <p key={t.key} className="listen-note listen-disabled">
          {t.disabled}
        </p>
      ))}
      {mine && state.error && (
        <p className="listen-error" role="status">
          {state.error}
        </p>
      )}
    </section>
  );
}
