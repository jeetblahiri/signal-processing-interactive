import test from 'node:test';
import assert from 'node:assert/strict';
import {
  AUDIO_DURATION,
  AudioRenderError,
  CT_AUDIO_RATE,
  TARGET_PEAK,
  audibleFrequency,
  buzzInput,
  clampVolume,
  describeMapping,
  equationRecords,
  evaluatorRecord,
  fadeGain,
  graphRecord,
  noiseInput,
  playbackCoordinates,
  playbackSpan,
  prepareClips,
  samplingRecords,
  softClip,
  softClipCurve,
  studioMapping,
} from '../src/lib/audio/index.ts';
import { ClipPlayer } from '../src/lib/audio/player.ts';
import { createSource, updateParams } from '../src/lib/workspace/model.ts';
import { defaultSamplingSettings } from '../src/lib/transforms/sampling-lab.ts';
import type { Experiment } from '../src/lib/signal-engine/types.ts';

/** Single-frequency amplitude estimate: 2/N |Σ x[k] e^(−j2πfk/rate)|. */
function toneAmplitude(values: ArrayLike<number>, rate: number, f: number, from = 0) {
  let re = 0,
    im = 0;
  const n = values.length - from;
  for (let k = from; k < values.length; k++) {
    const a = (2 * Math.PI * f * k) / rate;
    re += values[k] * Math.cos(a);
    im -= values[k] * Math.sin(a);
  }
  return (2 * Math.hypot(re, im)) / n;
}

function emptyExperiment(domain: 'ct' | 'dt'): Experiment {
  return {
    version: 1,
    title: 'Audio',
    domain,
    selected: null,
    nodes: [],
    view: { xMin: 0, xMax: 2, yMin: -2, yMax: 2 },
  };
}

test('playback coordinates map audio samples onto signal time and index', () => {
  const ct = playbackCoordinates({ domain: 'ct', speed: 110, start: 0.5 });
  assert.equal(ct.length, AUDIO_DURATION * CT_AUDIO_RATE);
  assert.equal(ct[0], 0.5);
  assert.ok(Math.abs(ct[1] - ct[0] - 110 / CT_AUDIO_RATE) < 1e-15);
  const span = playbackSpan({ domain: 'ct', speed: 110, start: 0 });
  assert.ok(Math.abs(span.to - (110 * (ct.length - 1)) / CT_AUDIO_RATE) < 1e-9);

  const dt = playbackCoordinates({ domain: 'dt', rate: 8000, start: -3 });
  assert.equal(dt.length, 12_000);
  assert.deepEqual([dt[0], dt[1], dt[dt.length - 1]], [-3, -2, 11_996]);

  assert.deepEqual(
    studioMapping('dt', { xMin: -2.5, xMax: 4, yMin: 0, yMax: 1 }, { speed: 110, rate: 8000 }),
    {
      domain: 'dt',
      rate: 8000,
      start: -2,
    },
  );
  assert.throws(() => playbackCoordinates({ domain: 'dt', rate: 8000, start: 0.5 }), AudioRenderError);
  assert.throws(() => playbackCoordinates({ domain: 'ct', speed: 0, start: 0 }), AudioRenderError);
  assert.throws(() => playbackCoordinates({ domain: 'dt', rate: 1000, start: 0 }), AudioRenderError);
  assert.match(describeMapping({ domain: 'ct', speed: 110, start: 0 }), /1 Hz sounds at 110 Hz/);
  assert.match(describeMapping({ domain: 'ct', speed: 1, start: 0 }), /in real time/);
  assert.match(
    describeMapping({ domain: 'dt', rate: 8000, start: 0 }),
    /0\.25 cycles\/sample sounds at 2000 Hz/,
  );
});

test('audible pitch scales CT hertz by the speed and folds DT frequencies modulo one', () => {
  assert.equal(audibleFrequency({ domain: 'ct', speed: 110, start: 0 }, 2), 220);
  assert.equal(audibleFrequency({ domain: 'ct', speed: 55, start: 0 }, -4), 220);
  const dt = { domain: 'dt', rate: 8000, start: 0 } as const;
  assert.equal(audibleFrequency(dt, 0.25), 2000);
  assert.equal(audibleFrequency(dt, 1.25), 2000);
  assert.equal(audibleFrequency(dt, 0.75), 2000);
  assert.equal(audibleFrequency(dt, 0.5), 4000);
});

test('the soft clipper is linear below the knee, smooth, odd and bounded', () => {
  for (const x of [-0.8, -0.3, 0, 0.25, 0.8]) assert.equal(softClip(x), x);
  let previous = -Infinity;
  for (let x = -20; x <= 20; x += 0.01) {
    const y = softClip(x);
    assert.ok(Math.abs(y) <= 1, 'bounded by full scale');
    assert.ok(y >= previous, 'monotonic');
    assert.ok(Math.abs(softClip(-x) + y) < 1e-15, 'odd');
    previous = y;
  }
  // Slope one on both sides of the knee: no corner.
  const h = 1e-7;
  assert.ok(Math.abs((softClip(0.8 + h) - softClip(0.8)) / h - 1) < 1e-5);
  assert.equal(softClip(Infinity), 1);
  assert.equal(softClip(NaN), 0);
  const curve = softClipCurve(2049);
  assert.equal(curve.length, 2049);
  assert.equal(curve[1024], 0);
  assert.ok(curve[0] > -1 && curve[2048] < 1 && Math.abs(curve[0] + curve[2048]) < 1e-7);
  assert.deepEqual(
    [clampVolume(-1), clampVolume(0.4), clampVolume(3), clampVolume(NaN)],
    [0, 0.4, 1, 0],
  );
});

test('clips share one gain, lose their mean, fade at both ends and reject undefined samples', () => {
  const n = 16_000,
    loud = Float64Array.from({ length: n }, (_, k) => 3 + 2 * Math.sin((2 * Math.PI * 200 * k) / n)),
    quiet = Float64Array.from({ length: n }, (_, k) => Math.sin((2 * Math.PI * 200 * k) / n));
  const [a, b] = prepareClips([
    { label: 'A', values: loud, sampleRate: 16_000 },
    { label: 'B', values: quiet, sampleRate: 16_000 },
  ]);
  const peak = (s: Float32Array) => s.reduce((m, v) => Math.max(m, Math.abs(v)), 0);
  assert.ok(Math.abs(peak(a.samples) - TARGET_PEAK) < 1e-3, 'the louder clip peaks at the target');
  assert.ok(
    Math.abs(peak(b.samples) - TARGET_PEAK / 2) < 1e-3,
    'the quieter clip keeps its relative level',
  );
  assert.equal(a.gain, b.gain);
  const mean = a.samples.reduce((s, v) => s + v, 0) / n;
  assert.ok(Math.abs(mean) < 1e-3, 'offset removed');
  assert.equal(Math.abs(a.samples[0]), 0);
  assert.equal(Math.abs(a.samples[n - 1]), 0);
  assert.ok(Math.abs(fadeGain(80, 1000, 160) - 0.5) < 1e-15);
  assert.equal(fadeGain(500, 1000, 160), 1);

  const [constant] = prepareClips([
    { label: 'C', values: new Float64Array(100).fill(0.7), sampleRate: 8000 },
  ]);
  assert.equal(constant.silent, true);
  assert.ok(constant.samples.every((v) => v === 0));
  assert.throws(
    () => prepareClips([{ label: 'Echo', values: [0, NaN, 1], sampleRate: 8000 }]),
    /Echo has an undefined/,
  );
  assert.throws(() => prepareClips([]), AudioRenderError);
  assert.throws(() => prepareClips([{ label: 'X', values: [0, 1], sampleRate: 100 }]), AudioRenderError);
});

test('a 2 Hz graph sine played at 110× sounds at 220 Hz, and DT sequences keep their index rate', () => {
  let exp = createSource(emptyExperiment('ct'), 'sine', 'ct');
  exp = updateParams(exp, exp.selected!, { frequency: 2, amplitude: 1 });
  const record = graphRecord(exp.nodes, exp.selected!, { domain: 'ct', speed: 110, start: 0 }, 'x');
  assert.equal(record.sampleRate, CT_AUDIO_RATE);
  assert.ok(Math.abs(toneAmplitude(record.values, CT_AUDIO_RATE, 220) - 1) < 1e-3);
  assert.ok(toneAmplitude(record.values, CT_AUDIO_RATE, 110) < 1e-3);

  let seq = createSource(emptyExperiment('dt'), 'cosine', 'dt');
  seq = updateParams(seq, seq.selected!, { frequency: 0.125, amplitude: 1 });
  const dt = graphRecord(seq.nodes, seq.selected!, { domain: 'dt', rate: 8000, start: 0 }, 'x');
  assert.equal(dt.sampleRate, 8000);
  assert.ok(Math.abs(toneAmplitude(dt.values, 8000, 1000) - 1) < 1e-3);
  assert.throws(
    () => graphRecord(seq.nodes, seq.selected!, { domain: 'ct', speed: 110, start: 0 }, 'x'),
    AudioRenderError,
  );
});

test('the sampling lab is heard with its alias: a 7 Hz tone at 8 samples/s rebuilds as 1 Hz', () => {
  const speed = 110;
  const sinc = samplingRecords([], { ...defaultSamplingSettings, method: 'sinc', radius: 32 }, speed);
  assert.ok(Math.abs(toneAmplitude(sinc.input.values, CT_AUDIO_RATE, 770) - 1) < 1e-3);
  assert.ok(toneAmplitude(sinc.input.values, CT_AUDIO_RATE, 110) < 1e-3);
  assert.ok(Math.abs(toneAmplitude(sinc.reconstruction.values, CT_AUDIO_RATE, 110) - 1) < 0.03);
  assert.ok(toneAmplitude(sinc.reconstruction.values, CT_AUDIO_RATE, 770) < 0.03);

  // A zero-order hold has the sinc(f/fs) droop and leaves an image at fs − f.
  const hold = samplingRecords([], { ...defaultSamplingSettings, method: 'hold' }, speed);
  const droop = (f: number) => Math.abs(Math.sin((Math.PI * f) / 880) / ((Math.PI * f) / 880));
  assert.ok(Math.abs(toneAmplitude(hold.reconstruction.values, CT_AUDIO_RATE, 110) - droop(110)) < 0.01);
  assert.ok(Math.abs(toneAmplitude(hold.reconstruction.values, CT_AUDIO_RATE, 770) - droop(770)) < 0.01);

  // Sampling above Nyquist rebuilds the original pitch.
  const safe = samplingRecords(
    [],
    { ...defaultSamplingSettings, rate: 16, method: 'sinc', radius: 32 },
    speed,
  );
  assert.ok(Math.abs(toneAmplitude(safe.reconstruction.values, CT_AUDIO_RATE, 770) - 1) < 0.03);
});

test('equation audio uses the lab solvers, carries recurrence state across blocks and refuses unstable systems', () => {
  const choice = { speed: 110, rate: 8000 };
  const x = noiseInput({ domain: 'dt', rate: 8000, start: 0 });
  const first = equationRecords({ domain: 'dt', order: 1, a: 0.9, b: 0 }, x, choice);
  const y = first.output.values,
    u = first.input.values;
  for (const n of [1, 4095, 4096, 4097, 8192, 11_999])
    assert.ok(Math.abs(y[n] - (u[n] + 0.9 * y[n - 1])) < 1e-12, 'first-order recurrence at n = ' + n);
  const second = equationRecords({ domain: 'dt', order: 2, a: 0.5, b: -0.4 }, x, choice);
  const w = second.output.values;
  for (const n of [4096, 4097, 8193])
    assert.ok(
      Math.abs(w[n] - (u[n] + 0.1 * w[n - 1] + 0.2 * w[n - 2])) < 1e-12,
      'second order at n = ' + n,
    );

  // A first-order low-pass with τ = 0.5 s attenuates the 1 Hz buzz fundamental by 1/√(1 + (πτ·2)²).
  const ctMapping = { domain: 'ct', speed: 110, start: 0 } as const;
  const buzz = buzzInput(ctMapping);
  const lowpass = equationRecords({ domain: 'ct', model: { order: 1, tau: 0.5 } }, buzz, choice);
  const skip = 4000;
  const gain =
    toneAmplitude(lowpass.output.values, CT_AUDIO_RATE, 110, skip) /
    toneAmplitude(lowpass.input.values, CT_AUDIO_RATE, 110, skip);
  assert.ok(Math.abs(gain - 1 / Math.hypot(1, 2 * Math.PI * 0.5)) < 0.01);
  assert.ok(
    Math.abs(toneAmplitude(lowpass.input.values, CT_AUDIO_RATE, 110, skip) - 2 / Math.PI) < 0.01,
  );

  assert.throws(
    () => equationRecords({ domain: 'dt', order: 1, a: 1.1, b: 0 }, x, choice),
    /not BIBO stable/,
  );
  assert.throws(
    () => equationRecords({ domain: 'ct', model: { order: 2, omega: 3, zeta: 0 } }, buzz, choice),
    /not BIBO stable/,
  );
});

test('the buzz is band-limited below the audio Nyquist rate and noise is reproducible', () => {
  const mapping = { domain: 'ct', speed: 110, start: 0 } as const;
  const record = evaluatorRecord('buzz', buzzInput(mapping), mapping);
  // Harmonic 65 (7,150 Hz) is the last one below 45% of 16 kHz.
  assert.ok(toneAmplitude(record.values, CT_AUDIO_RATE, 65 * 110) > 0.005);
  assert.ok(toneAmplitude(record.values, CT_AUDIO_RATE, 66 * 110) < 1e-6);
  const a = evaluatorRecord('n', noiseInput(mapping), mapping),
    b = evaluatorRecord('n', noiseInput(mapping), mapping);
  assert.deepEqual(Array.from(a.values).slice(0, 50), Array.from(b.values).slice(0, 50));
  assert.ok(Array.from(a.values).every((v) => Math.abs(v) <= 1));
});

type FakeSource = {
  buffer: { length: number; sampleRate: number; data: Float32Array } | null;
  started?: number;
  stopped: boolean;
  onended: (() => void) | null;
  connect(node: unknown): void;
  disconnect(): void;
  start(when: number): void;
  stop(): void;
};

function fakeContext() {
  const log = {
    sources: [] as FakeSource[],
    gains: [] as { value: number }[],
    curve: null as Float32Array | null,
  };
  const context = {
    currentTime: 1,
    state: 'running',
    destination: {},
    resume: async () => {},
    createGain() {
      const gain = {
        value: 1,
        setTargetAtTime(v: number) {
          gain.value = v;
        },
      };
      log.gains.push(gain);
      return { gain, connect() {}, disconnect() {} };
    },
    createWaveShaper() {
      const node = {
        oversample: 'none',
        set curve(c: Float32Array) {
          log.curve = c;
        },
        connect() {},
        disconnect() {},
      };
      return node;
    },
    createBuffer(_channels: number, length: number, sampleRate: number) {
      const data = new Float32Array(length);
      return { length, sampleRate, data, getChannelData: () => data };
    },
    createBufferSource() {
      const source: FakeSource = {
        buffer: null,
        stopped: false,
        onended: null,
        connect() {},
        disconnect() {},
        start(when) {
          source.started = when;
        },
        stop() {
          source.stopped = true;
        },
      };
      log.sources.push(source);
      return source;
    },
  };
  return { context: context as unknown as AudioContext, log };
}

test('the shared player schedules A then B, routes through the soft clipper and honours stop', async () => {
  const { context, log } = fakeContext();
  const player = new ClipPlayer(() => context);
  const owner = Symbol('controls');
  const clips = prepareClips([
    {
      label: 'A',
      values: Float64Array.from({ length: 8000 }, (_, k) => Math.sin(k / 9)),
      sampleRate: 8000,
    },
    {
      label: 'B',
      values: Float64Array.from({ length: 8000 }, (_, k) => Math.sin(k / 3)),
      sampleRate: 8000,
    },
  ]);
  let changes = 0;
  const unsubscribe = player.subscribe(() => changes++);
  await player.play(clips, owner, 'A then B');
  assert.equal(player.state.playing, 'A then B');
  assert.equal(log.sources.length, 2);
  assert.ok(log.curve && log.curve.length === 2049, 'soft-clip curve installed');
  const [a, b] = log.sources;
  assert.ok(Math.abs(b.started! - a.started! - (1 + 0.3)) < 1e-9, 'B starts after A plus the gap');
  assert.equal(a.buffer!.sampleRate, 8000);
  player.setVolume(4);
  assert.equal(player.getVolume(), 1);
  assert.equal(log.gains[0].value, 1);

  player.stop(Symbol('other control'));
  assert.equal(player.state.playing, 'A then B', 'another control cannot stop this clip');
  b.onended?.();
  assert.equal(player.state.playing, null, 'the last clip ending finishes playback');

  await player.play(clips.slice(0, 1), owner, 'A');
  const pending = log.sources[2];
  player.stop(owner);
  assert.equal(pending.stopped, true);
  assert.equal(pending.onended, null);
  assert.equal(player.state.playing, null);
  assert.ok(changes >= 4);
  unsubscribe();

  const silent = new ClipPlayer(() => null);
  await silent.play(clips, owner, 'A');
  assert.equal(silent.state.error, 'Audio playback is unavailable in this browser.');
  assert.equal(silent.state.owner, owner);
});
