import test from 'node:test';
import assert from 'node:assert/strict';
import { build } from 'esbuild';
import { JSDOM, VirtualConsole } from 'jsdom';

const bundle = await build({
  entryPoints: ['scripts/standalone.tsx'],
  bundle: true,
  minify: true,
  format: 'iife',
  write: false,
  loader: { '.css': 'empty' },
  jsx: 'automatic',
  define: { 'process.env.NODE_ENV': '"production"' },
});
const tick = () => new Promise((r) => setTimeout(r, 18));

/** A recording stand-in for the Web Audio API. */
function installAudio(w) {
  const log = { contexts: 0, buffers: [], sources: [] };
  const node = () => ({ connect() {}, disconnect() {} });
  w.AudioContext = class {
    constructor() {
      log.contexts++;
      this.currentTime = 0;
      this.state = 'running';
      this.destination = {};
    }
    async resume() {}
    createGain() {
      return {
        ...node(),
        gain: {
          value: 1,
          setTargetAtTime(v) {
            this.value = v;
          },
        },
      };
    }
    createWaveShaper() {
      return { ...node(), curve: null, oversample: 'none' };
    }
    createBuffer(channels, length, sampleRate) {
      const data = new Float32Array(length);
      const buffer = { channels, length, sampleRate, data, getChannelData: () => data };
      log.buffers.push(buffer);
      return buffer;
    }
    createBufferSource() {
      const source = {
        ...node(),
        buffer: null,
        onended: null,
        stopped: false,
        start() {},
        stop() {
          source.stopped = true;
        },
      };
      log.sources.push(source);
      return source;
    }
  };
  return log;
}

async function session({ audio = true } = {}) {
  const errors = [];
  const vc = new VirtualConsole();
  vc.on('jsdomError', (e) => errors.push(e.message));
  const dom = new JSDOM('<!doctype html><div id="app"></div>', {
    runScripts: 'outside-only',
    pretendToBeVisual: true,
    url: 'https://phaseform.test',
    virtualConsole: vc,
  });
  const w = dom.window,
    d = w.document;
  w.localStorage.setItem('phaseform:welcome:v1', 'dismissed');
  const log = audio ? installAudio(w) : null;
  w.ResizeObserver = class {
    observe() {}
    disconnect() {}
  };
  w.structuredClone = structuredClone;
  w.TextEncoder = TextEncoder;
  w.TextDecoder = TextDecoder;
  w.HTMLElement.prototype.scrollIntoView = () => {};
  w.SVGElement.prototype.setPointerCapture = () => {};
  w.HTMLDialogElement.prototype.showModal = function () {
    this.open = true;
  };
  w.HTMLDialogElement.prototype.close = function () {
    this.open = false;
  };
  w.eval(bundle.outputFiles[0].text);
  for (let i = 0; i < 40 && !d.querySelector('.instrument-bar'); i++) await tick();
  await new Promise((r) => setTimeout(r, 120));
  const button = (name, root = d) =>
    [...root.querySelectorAll('button')].find((b) => b.textContent.trim() === name);
  const aria = (name, root = d) => root.querySelector('[aria-label="' + name + '"]');
  const click = async (el) => {
    assert.ok(el, 'Expected a rendered control');
    el.click();
    await tick();
  };
  const change = async (el, v) => {
    assert.ok(el, 'Expected an input');
    Object.getOwnPropertyDescriptor(Object.getPrototypeOf(el), 'value').set.call(el, String(v));
    el.dispatchEvent(new w.Event(el.tagName === 'SELECT' ? 'change' : 'input', { bubbles: true }));
    await tick();
  };
  const lesson = async (id) => {
    await click(button('Learning lab'));
    await change(aria('Choose a lesson'), id);
  };
  return { w, d, log, errors, button, aria, click, change, lesson, close: () => w.close() };
}

const peak = (data) => data.reduce((m, v) => Math.max(m, Math.abs(v)), 0);
const hearButtons = (root) => [...root.querySelectorAll('.listen-actions button')];

test('Studio Listen plays the selected signal, compares two signals and persists the volume', async () => {
  const s = await session();
  try {
    await s.click(s.button('Listen'));
    const panel = s.d.querySelector('.studio-listen');
    assert.ok(panel, 'Listen panel opens');
    assert.match(panel.querySelector('.listen-note').textContent, /1 Hz sounds at 110 Hz/);
    const hear = hearButtons(panel).find((b) => b.textContent.startsWith('Hear'));
    await s.click(hear);
    assert.equal(s.log.contexts, 1);
    const [clip] = s.log.buffers;
    assert.equal(clip.sampleRate, 16000);
    assert.equal(clip.length, 24000);
    assert.ok(peak(clip.data) > 0.2 && peak(clip.data) <= 0.5 + 1e-6, 'normalized below full scale');
    assert.equal(hear.getAttribute('aria-pressed'), 'true');
    await s.click(s.button('Stop', panel));
    assert.equal(s.log.sources[0].stopped, true);
    assert.equal(hear.getAttribute('aria-pressed'), 'false');

    const other = s.aria('Compare with', panel).querySelectorAll('option')[1];
    await s.change(s.aria('Compare with', panel), other.value);
    const ab = hearButtons(panel).find((b) => b.textContent.startsWith('A/B'));
    assert.ok(ab, 'A/B control appears with a second signal');
    await s.click(ab);
    assert.equal(s.log.buffers.length, 3, 'A then B queues two clips');
    await s.change(s.aria('Playback volume', panel), 0.35);
    assert.equal(s.w.localStorage.getItem('phaseform:audio:volume:v1'), '0.35');
    assert.deepEqual(s.errors, []);
  } finally {
    s.close();
  }
});

test('the mixer plays its fundamental and mix at 110× through the shared player', async () => {
  const s = await session();
  try {
    await s.lesson('series');
    const mixer = s.aria('Harmonic mixer');
    await s.click(s.button('Hear fundamental', mixer));
    await s.click(s.button('Hear mix', mixer));
    assert.equal(s.log.buffers.length, 2);
    const [fundamental, mix] = s.log.buffers;
    assert.equal(fundamental.sampleRate, 16000);
    // Both share one gain: the 4/π fundamental peaks above the square partial sum.
    assert.ok(Math.abs(peak(fundamental.data) - 0.5) < 0.01);
    assert.ok(peak(mix.data) < peak(fundamental.data));
    assert.ok(s.button('A/B: fundamental, then mix', mixer));
    assert.match(mixer.textContent, /the ear mostly hears/);
    assert.deepEqual(s.errors, []);
  } finally {
    s.close();
  }
});

test('the equations lab plays input and output and refuses an unstable output', async () => {
  const s = await session();
  try {
    await s.lesson('equations');
    const panel = s.aria('Listen to the filter');
    assert.ok(panel);
    await s.click(s.button('Hear output', panel));
    assert.equal(s.log.buffers.length, 1);
    assert.equal(s.log.buffers[0].sampleRate, 16000);
    const time = [...s.d.querySelectorAll('.lesson-controls select')].find((el) =>
      [...el.options].some((o) => o.value === 'dt'),
    );
    await s.change(time, 'dt');
    const dtPanel = s.aria('Listen to the filter');
    await s.click(s.button('Hear output', dtPanel));
    assert.equal(s.log.buffers[1].sampleRate, 8000);
    await s.change(s.aria('Pole a'), 1.1);
    assert.equal(s.button('Hear output', s.aria('Listen to the filter')).disabled, true);
    assert.match(s.aria('Listen to the filter').textContent, /not BIBO stable/);
    assert.deepEqual(s.errors, []);
  } finally {
    s.close();
  }
});

test('the sampling lab hides playback until the prediction is checked, then plays the alias', async () => {
  const s = await session();
  try {
    await s.lesson('sampling');
    const bench = s.aria('Sampling workbench');
    assert.equal(s.aria('Listen to the aliasing', bench), null, 'no spoiler in Predict mode');
    await s.click(s.button('Explore', bench));
    const panel = s.aria('Listen to the aliasing');
    assert.ok(panel);
    assert.match(panel.textContent, /7 Hz input sounds at 770 Hz, and its 1 Hz alias at 110 Hz/);
    await s.click(s.button('Hear reconstruction', panel));
    assert.equal(s.log.buffers.length, 1);
    assert.deepEqual(s.errors, []);
  } finally {
    s.close();
  }
});

test('a browser without Web Audio shows a clear message', async () => {
  const s = await session({ audio: false });
  try {
    await s.click(s.button('Listen'));
    const panel = s.d.querySelector('.studio-listen');
    await s.click(hearButtons(panel)[0]);
    assert.match(panel.querySelector('.listen-error').textContent, /unavailable in this browser/);
    assert.deepEqual(s.errors, []);
  } finally {
    s.close();
  }
});
