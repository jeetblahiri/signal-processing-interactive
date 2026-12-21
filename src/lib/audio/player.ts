/**
 * A thin Web Audio scheduler for clips prepared by `render.ts`. One shared
 * player serves the whole app, so starting a clip anywhere stops the previous
 * one. The signal path is source → volume → tanh soft clipper → speakers.
 */
import { AudioRenderError, clampVolume, softClipCurve, type PreparedClip } from './render.ts';

export type PlayerState = { playing: string | null; owner: symbol | null; error: string };
type ContextFactory = () => AudioContext | null;

function browserContext(): AudioContext | null {
  const scope = globalThis as typeof globalThis & { webkitAudioContext?: typeof AudioContext };
  const Constructor = scope.AudioContext ?? scope.webkitAudioContext;
  return typeof Constructor === 'function' ? new Constructor() : null;
}

/** Gap between the clips of an A/B sequence, in seconds. */
export const SEQUENCE_GAP = 0.3;
export const DEFAULT_VOLUME = 0.7;

export class ClipPlayer {
  private context: AudioContext | null = null;
  private volumeNode: GainNode | null = null;
  private sources: AudioBufferSourceNode[] = [];
  private listeners = new Set<() => void>();
  private generation = 0;
  private volume = DEFAULT_VOLUME;
  state: PlayerState = { playing: null, owner: null, error: '' };

  private factory: ContextFactory;

  constructor(factory: ContextFactory = browserContext) {
    this.factory = factory;
  }

  subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  getVolume(): number {
    return this.volume;
  }

  setVolume(volume: number): void {
    this.volume = clampVolume(volume);
    if (this.volumeNode && this.context)
      this.volumeNode.gain.setTargetAtTime(this.volume, this.context.currentTime, 0.02);
  }

  private emit(next: Partial<PlayerState>) {
    this.state = { ...this.state, ...next };
    for (const listener of this.listeners) listener();
  }

  private ensureContext(): AudioContext {
    if (this.context && this.context.state !== 'closed') return this.context;
    const context = this.factory();
    if (!context) throw new AudioRenderError('Audio playback is unavailable in this browser.');
    const volume = context.createGain();
    volume.gain.value = this.volume;
    const shaper = context.createWaveShaper();
    shaper.curve = softClipCurve();
    shaper.oversample = '4x';
    volume.connect(shaper);
    shaper.connect(context.destination);
    this.context = context;
    this.volumeNode = volume;
    return context;
  }

  private stopSources() {
    for (const source of this.sources) {
      source.onended = null;
      try {
        source.stop();
      } catch {
        // A source that has not started yet or has already ended cannot stop again.
      }
      source.disconnect();
    }
    this.sources = [];
  }

  /** Play clips one after another. `label` names what is playing; `owner` identifies the control. */
  async play(clips: PreparedClip[], owner: symbol, label: string, gap = SEQUENCE_GAP): Promise<void> {
    this.stop();
    const generation = this.generation;
    try {
      if (!clips.length) throw new AudioRenderError('Choose a signal to play.');
      const context = this.ensureContext();
      this.emit({ playing: label, owner, error: '' });
      await context.resume();
      if (this.generation !== generation) return;
      let when = context.currentTime + 0.03;
      clips.forEach((clip, index) => {
        const buffer = context.createBuffer(1, clip.samples.length, clip.sampleRate);
        buffer.getChannelData(0).set(clip.samples);
        const source = context.createBufferSource();
        source.buffer = buffer;
        source.connect(this.volumeNode!);
        if (index === clips.length - 1)
          source.onended = () => {
            if (this.generation === generation) this.finish();
          };
        source.start(when);
        when += clip.samples.length / clip.sampleRate + gap;
        this.sources.push(source);
      });
    } catch (error) {
      if (this.generation !== generation) return;
      this.stopSources();
      this.emit({
        playing: null,
        owner,
        error:
          error instanceof AudioRenderError
            ? error.message
            : 'Playback could not start. Try the audio control again.',
      });
    }
  }

  private finish() {
    this.sources = [];
    this.emit({ playing: null, owner: null });
  }

  /** Stop playback. With an owner, stop only if that control started the current clip. */
  stop(owner?: symbol): void {
    if (owner && this.state.owner !== owner) return;
    this.generation++;
    this.stopSources();
    if (this.state.playing !== null || this.state.error)
      this.emit({ playing: null, owner: null, error: '' });
  }

  /** Report an error that happened while preparing a clip for this owner. */
  fail(owner: symbol, message: string): void {
    this.stop();
    this.emit({ playing: null, owner, error: message });
  }
}

export const sharedPlayer = new ClipPlayer();
