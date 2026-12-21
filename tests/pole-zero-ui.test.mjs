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

const key = async (s, el, k, shiftKey = false) => {
  assert.ok(el, 'Expected a focusable root');
  el.dispatchEvent(new s.w.KeyboardEvent('keydown', { key: k, shiftKey, bubbles: true }));
  await tick();
};

test('the poles lesson shows magnitude, phase and group delay, and keyboard nudges move a conjugate pair', async () => {
  const s = await session({ audio: false });
  try {
    await s.lesson('poles');
    const titles = [...s.d.querySelectorAll('.rational-responses figcaption')].map((f) => f.textContent);
    assert.deepEqual(titles, ['Magnitude response', 'Phase response', 'Group delay']);
    assert.match(s.d.querySelector('.pp-status').textContent, /BIBO stable/);
    assert.ok(s.d.querySelector('.pp-probe'), 'probe point on the plane');
    assert.ok(s.d.querySelectorAll('.pp-vector').length >= 2, 'vectors from the poles to the probe');
    assert.ok(s.d.querySelector('.pp-pair'), 'conjugate link');
    const pole = () => s.d.querySelector('.pp-root[aria-label^="Pole at"]');
    const before = pole().getAttribute('aria-label');
    assert.match(before, /−0\.45 \+ 1\.4j/);
    await key(s, pole(), 'ArrowUp');
    // The mirror pole follows: both labels share the new imaginary magnitude.
    const labels = [...s.d.querySelectorAll('.pp-root')].map((g) => g.getAttribute('aria-label'));
    assert.ok(labels.some((l) => /−0\.45 \+ 1\.45j/.test(l)));
    assert.ok(labels.some((l) => /−0\.45 − 1\.45j/.test(l)));
    assert.ok(
      [...s.d.querySelectorAll('.lesson-readout')].some((p) => /group delay/.test(p.textContent)),
    );
    // Push the pair into the right half-plane: the causal ROC loses the jω-axis.
    for (let i = 0; i < 4; i++) await key(s, pole(), 'ArrowRight', true);
    assert.match(s.d.querySelector('.pp-status').textContent, /BIBO unstable/);
    assert.equal(s.d.querySelector('.rational-responses'), null);
    assert.deepEqual(s.errors, []);
  } finally {
    s.close();
  }
});

test('the equations lab drags its poles on a plane that tracks stability', async () => {
  const s = await session({ audio: false });
  try {
    await s.lesson('equations');
    const pole = () => s.d.querySelector('.equation-plane .pp-root');
    assert.match(pole().getAttribute('aria-label'), /Pole at −1\./);
    await key(s, pole(), 'ArrowLeft', true);
    // −1 − 1.25 = −2.25 gives τ = 1/2.25 ≈ 0.44 s.
    assert.match(s.d.body.textContent, /Time constant τ \(s\) · 0\.44/);
    const time = [...s.d.querySelectorAll('.lesson-controls select')].find((el) =>
      [...el.options].some((o) => o.value === 'dt'),
    );
    await s.change(time, 'dt');
    assert.match(s.d.querySelector('.equation-plane .pp-status').textContent, /BIBO stable/);
    for (let i = 0; i < 2; i++) await key(s, pole(), 'ArrowRight', true);
    assert.match(s.d.body.textContent, /Pole a · 1\.2/);
    assert.match(s.d.querySelector('.equation-plane .pp-status').textContent, /BIBO unstable/);
    assert.deepEqual(s.errors, []);
  } finally {
    s.close();
  }
});
