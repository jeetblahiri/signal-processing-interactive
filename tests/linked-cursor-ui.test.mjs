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

/** A recording stand-in for the Web Audio API (unused here, kept for parity with audio tests). */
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
  // jsdom has no layout: give every element a plot-sized box so pointer maths works.
  w.Element.prototype.getBoundingClientRect = () => ({
    x: 0,
    y: 0,
    left: 0,
    top: 0,
    width: 760,
    height: 218,
    right: 760,
    bottom: 218,
  });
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

const frame = () => new Promise((r) => setTimeout(r, 60));
async function hover(s, el, clientX, clientY = 100) {
  assert.ok(el, 'Expected a plot');
  el.dispatchEvent(new s.w.MouseEvent('pointermove', { clientX, clientY, bubbles: true }));
  await frame();
}
async function leave(s, el) {
  el.dispatchEvent(new s.w.MouseEvent('pointerout', { bubbles: true, relatedTarget: s.d.body }));
  el.dispatchEvent(new s.w.MouseEvent('pointerleave', { bubbles: false }));
  await frame();
}

test('hovering one rational response chart shows the same ω on magnitude, phase and delay', async () => {
  const s = await session({ audio: false });
  try {
    await s.lesson('poles');
    const charts = [...s.d.querySelectorAll('.rational-responses .lesson-chart')];
    assert.equal(charts.length, 3);
    await hover(s, charts[1].querySelector('svg'), 400);
    const inspect = charts.map((c) => c.querySelector('.lc-inspect'));
    assert.ok(inspect.every(Boolean), 'every chart reads out the hovered frequency');
    assert.equal(inspect[1].classList.contains('is-linked'), false, 'the hovered chart owns the cursor');
    assert.ok(inspect[0].classList.contains('is-linked') && inspect[2].classList.contains('is-linked'));
    const omega = (el) => Number(el.textContent.match(/\(([-\d.]+),/)[1]);
    assert.ok(Math.abs(omega(inspect[0]) - omega(inspect[2])) < 0.05, 'same ω in both linked charts');
    await leave(s, charts[1].querySelector('svg'));
    assert.equal(s.d.querySelector('.rational-responses .lc-inspect'), null);
    assert.deepEqual(s.errors, []);
  } finally {
    s.close();
  }
});

test('Compare links its two waveforms at the same time coordinate', async () => {
  const s = await session({ audio: false });
  try {
    await s.click(s.aria('Compare side by side'));
    const plots = [...s.d.querySelectorAll('.comparison svg[role="group"]')];
    assert.equal(plots.length, 2);
    await hover(s, plots[0], 300);
    const tips = [...s.d.querySelectorAll('.comparison .wf-tooltip strong')].map((t) => t.textContent);
    assert.equal(tips.length, 2, 'both monitors show a readout');
    assert.equal(tips[0], tips[1], 'at the same time');
    assert.deepEqual(s.errors, []);
  } finally {
    s.close();
  }
});

test('the spectrogram links its record strip, heatmap and frame spectrum', async () => {
  const s = await session({ audio: false });
  try {
    await s.click(s.button('Frequency'));
    await s.click(s.button('Spectrogram'));
    const strip = s.d.querySelector('.studio-frequency .lesson-chart');
    assert.match(strip.querySelector('figcaption').textContent, /Analysed record/);
    assert.ok(strip.querySelector('.lc-band'), 'the selected frame is shaded on the record');
    await hover(s, s.d.querySelector('.sf-raster'), 380, 60);
    assert.equal(s.d.querySelectorAll('.sf-raster .sf-hover').length, 2, 'heatmap crosshair');
    const linked = [...s.d.querySelectorAll('.studio-frequency .lc-inspect.is-linked')];
    assert.equal(linked.length, 2, 'record strip and frame spectrum both read out');
    assert.deepEqual(s.errors, []);
  } finally {
    s.close();
  }
});

test('the convolution input and product panels share a τ crosshair', async () => {
  const s = await session({ audio: false });
  try {
    await s.lesson('convolution-dt');
    const plots = [...s.d.querySelectorAll('.cv-scope .cv-plot')];
    assert.ok(plots.length >= 2);
    await hover(s, plots[0].querySelector('svg'), 400);
    assert.ok(plots[1].querySelector('.cv-hover'), 'product panel shows the crosshair');
    assert.match(plots[1].querySelector('.cv-axis span').textContent, /k = -?\d+ · Product = /);
    assert.match(plots[0].querySelector('.cv-axis span').textContent, /k = /);
    assert.deepEqual(s.errors, []);
  } finally {
    s.close();
  }
});
