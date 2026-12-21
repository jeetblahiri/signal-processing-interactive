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

const frame = () => new Promise((r) => setTimeout(r, 30));
async function point(s, tag, index = 0) {
  const el = [...s.d.querySelectorAll('[data-symbol="' + tag + '"]')][index];
  assert.ok(el, 'Expected a tagged symbol ' + tag);
  el.dispatchEvent(new s.w.MouseEvent('pointerover', { bubbles: true, relatedTarget: s.d.body }));
  await frame();
  return el;
}
async function away(s, el) {
  el.dispatchEvent(new s.w.MouseEvent('pointerout', { bubbles: true, relatedTarget: s.d.body }));
  await frame();
}

test('pointing at A, T and φ in the fundamentals theory marks them on the waveform', async () => {
  const s = await session({ audio: false });
  try {
    await s.lesson('fundamentals');
    assert.match(s.d.querySelector('.symbol-hint').textContent, /linked to the experiment below/);
    const eq = s.d.querySelector('.equation-card .eq');
    assert.equal(eq.getAttribute('aria-label'), 'x(t) = A sin(2πft + φ)', 'labels drop the tag syntax');
    assert.ok(!s.d.body.textContent.includes('[['), 'no raw tag syntax is shown');
    let el = await point(s, 'period');
    assert.equal(el.classList.contains('is-active'), true);
    assert.ok(s.d.querySelector('.wf-highlight rect'), 'one period is shaded');
    assert.match(s.d.querySelector('.wf-highlight-label').textContent, /One period T = 1\/f = 1 s/);
    await away(s, el);
    assert.equal(s.d.querySelector('.wf-highlight'), null, 'the highlight follows the pointer');
    el = await point(s, 'amplitude');
    assert.equal(s.d.querySelectorAll('.wf-highlight line').length, 2, '+A and −A levels');
    await away(s, el);
    el = await point(s, 'phase');
    el.click();
    await frame();
    await away(s, el);
    assert.equal(el.getAttribute('aria-pressed'), 'true');
    assert.match(
      s.d.querySelector('.wf-highlight-label').textContent,
      /cycle starts at t = 0/,
      'pinned',
    );
    el.click();
    await frame();
    assert.equal(s.d.querySelector('.wf-highlight'), null, 'a second click unpins');
    assert.deepEqual(s.errors, []);
  } finally {
    s.close();
  }
});

test('pole, zero, probe and boundary symbols light up the s-plane and response charts', async () => {
  const s = await session({ audio: false });
  try {
    await s.lesson('poles');
    const poles = s.d.querySelectorAll('.pole-plane .pp-root.is-pole').length;
    let el = await point(s, 'pole');
    assert.equal(s.d.querySelectorAll('.pole-plane .pp-root.is-pole .pp-halo').length, poles);
    assert.match(s.d.querySelector('.pp-focus-label').textContent, /Poles/);
    await away(s, el);
    el = await point(s, 'boundary');
    assert.ok(s.d.querySelector('.pole-plane svg').classList.contains('focus-boundary'));
    await away(s, el);
    el = await point(s, 'probe');
    assert.ok(s.d.querySelector('.pp-probe .pp-halo'), 'the jω probe is ringed');
    await away(s, el);
    el = await point(s, 'gain');
    const focused = [...s.d.querySelectorAll('.lesson-chart.is-focused figcaption')].map(
      (f) => f.textContent,
    );
    assert.equal(focused.length, 1);
    assert.match(focused[0], /^Magnitude response/);
    await away(s, el);
    assert.deepEqual(s.errors, []);
  } finally {
    s.close();
  }
});

test('convolution symbols pick out the input, the kernel, the product and the output', async () => {
  const s = await session({ audio: false });
  try {
    await s.lesson('convolution-dt');
    let el = await point(s, 'kernel');
    const inputs = s.d.querySelector('.cv-scope .cv-plot');
    assert.equal(inputs.querySelectorAll('.cv-trace-focus').length, 1);
    assert.equal(inputs.querySelectorAll('.cv-trace-dim').length, 1);
    await away(s, el);
    el = await point(s, 'product');
    const focused = s.d.querySelector('.cv-plot.is-focused');
    assert.match(focused.querySelector('figcaption').textContent, /Pointwise product/);
    await away(s, el);
    el = await point(s, 'output');
    assert.match(s.d.querySelector('.cv-plot.is-focused figcaption').textContent, /Accumulating output/);
    assert.deepEqual(s.errors, []);
  } finally {
    s.close();
  }
});

test('the equations lab rings its pole and outlines the impulse response', async () => {
  const s = await session({ audio: false });
  try {
    await s.lesson('equations');
    let el = await point(s, 'pole');
    assert.ok(s.d.querySelector('.equation-plane .pp-halo'));
    await away(s, el);
    el = await point(s, 'impulse');
    assert.match(
      s.d.querySelector('.lesson-chart.is-focused figcaption').textContent,
      /impulse response/,
    );
    assert.deepEqual(s.errors, []);
  } finally {
    s.close();
  }
});
