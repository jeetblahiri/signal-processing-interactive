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

async function session() {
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
  return { w, d, errors, button, aria, click, change, lesson, close: () => w.close() };
}

const control = (s, name) =>
  [...s.d.querySelectorAll('.tf-lab .lesson-controls label')]
    .find((l) => l.textContent.trim().startsWith(name))
    ?.querySelector('select, input');
const metric = (s, name) =>
  [...s.d.querySelectorAll('.tf-metrics div')]
    .find((m) => m.querySelector('dt').textContent === name)
    ?.querySelector('dd').textContent;
const verdicts = (s) => [...s.d.querySelectorAll('.tf-verdicts li')].map((l) => l.textContent);

test('the time–frequency lesson trades time for frequency resolution as the window grows', async () => {
  const s = await session();
  try {
    await s.lesson('stft');
    assert.ok(s.d.querySelector('.tf-lab'), 'the workbench renders');
    assert.equal(metric(s, 'Frame duration L/fₛ'), '64 ms');
    assert.equal(metric(s, 'Bin spacing fₛ/L'), '15.6 Hz');
    assert.match(verdicts(s)[0], /merge into one band/);
    assert.match(verdicts(s)[1], /blur into one stripe/);
    await s.change(control(s, 'Window length'), 256);
    assert.equal(metric(s, 'Frame duration L/fₛ'), '256 ms');
    assert.match(verdicts(s)[0], /two lines/);
    await s.change(control(s, 'Window length'), 16);
    assert.match(verdicts(s)[1], /two stripes/);
    const heading = () => s.d.querySelector('.tf-lab .sf-heat figcaption').textContent;
    assert.match(heading(), /16-sample Hann window/);
    await s.change(control(s, 'Window'), 'blackman');
    assert.match(heading(), /Blackman/);
    assert.match(s.d.querySelector('.tf-lab .lesson-note').textContent, /−5[78]\.\d+ dB/);
    assert.deepEqual(s.errors, []);
  } finally {
    s.close();
  }
});

test('overlap, comparison and the truth overlay respond in the workbench', async () => {
  const s = await session();
  try {
    await s.lesson('stft');
    assert.match(metric(s, 'Hop'), /^16 samples · 122 frames$/);
    await s.change(control(s, 'Overlap'), 0.5);
    assert.match(metric(s, 'Hop'), /^32 samples · 62 frames$/);
    assert.equal(s.d.querySelectorAll('.tf-lab .sf-heat').length, 1);
    await s.change(control(s, 'Compare with'), 512);
    const heats = [...s.d.querySelectorAll('.tf-lab .sf-heat figcaption')].map((f) => f.textContent);
    assert.equal(heats.length, 2);
    assert.match(heats[1], /512-sample/);
    assert.equal(s.d.querySelectorAll('.tf-lab .sf-overlay').length, 2);
    // Two tracks (150 and 165 Hz) and two click lines on each heatmap.
    assert.equal(s.d.querySelector('.tf-lab .sf-overlay').querySelectorAll('polyline').length, 2);
    assert.equal(s.d.querySelector('.tf-lab .sf-overlay').querySelectorAll('line').length, 2);
    const truth = control(s, 'Show true frequencies');
    truth.click();
    await new Promise((r) => setTimeout(r, 18));
    assert.equal(s.d.querySelectorAll('.tf-lab .sf-overlay').length, 0);
    await s.change(control(s, 'Test signal'), 'linear');
    assert.match(s.d.querySelector('.tf-about').textContent, /50 Hz to 450 Hz/);
    assert.match(verdicts(s)[0], /sweep moves up to/);
    assert.deepEqual(s.errors, []);
  } finally {
    s.close();
  }
});

test('pointing at the window or spectrogram symbol outlines the matching view', async () => {
  const s = await session();
  try {
    await s.lesson('stft');
    const tag = (id) => s.d.querySelector('.math-sym[data-symbol="' + id + '"]');
    assert.ok(tag('window') && tag('spectrogram'), 'both symbols are live in the theory');
    await s.click(tag('spectrogram'));
    assert.ok(s.d.querySelector('.tf-lab .sf-heat.is-focused'));
    await s.click(tag('spectrogram'));
    await s.click(tag('window'));
    assert.equal(s.d.querySelector('.tf-lab .sf-heat.is-focused'), null);
    assert.ok(s.d.querySelectorAll('.tf-lab figure.is-focused').length >= 2, 'window plots light up');
    assert.deepEqual(s.errors, []);
  } finally {
    s.close();
  }
});
