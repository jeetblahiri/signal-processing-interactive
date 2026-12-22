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
async function session(storage = {}, layout = false) {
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
  for (const [k, v] of Object.entries(storage)) w.localStorage.setItem(k, v);
  if (layout)
    // jsdom has no layout engine; give elements a size so the tour can find its targets.
    w.Element.prototype.getBoundingClientRect = () => ({
      x: 100, y: 100, top: 100, left: 100, width: 300, height: 120, right: 400, bottom: 220,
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
  // Wait for the mount effects that read browser storage.
  for (let i = 0; i < 40 && !d.querySelector('.instrument-bar'); i++) await tick();
  await new Promise((r) => setTimeout(r, 150));
  const button = (name, root = d) =>
    [...root.querySelectorAll('button')].find((b) => b.textContent.trim() === name);
  const aria = (name) => d.querySelector('[aria-label="' + name + '"]');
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
  return { w, d, errors, button, aria, click, change, close: () => w.close() };
}

test('a first visit shows the welcome card, whose choices start the course or the tour and persist', async () => {
  const s = await session({}, true);
  try {
    assert.ok(s.aria('Welcome to Phaseform'), 'Welcome card on first visit');
    await s.click(s.button('Take the Studio tour'));
    assert.equal(s.aria('Welcome to Phaseform'), null);
    assert.ok(s.d.querySelector('.tour-card'), 'Tour opens');
    assert.match(s.d.querySelector('.tour-card h3').textContent, /Signal library/);
    await s.click(s.button('Next'));
    // Every element has a size under the stubbed layout, so the phone-only stop appears too.
    assert.match(s.d.querySelector('.tour-card h3').textContent, /Rack, library and inspector/);
    await s.click(s.button('Next'));
    assert.match(s.d.querySelector('.tour-card h3').textContent, /Monitors and tools/);
    await s.click(s.button('Back'));
    assert.match(s.d.querySelector('.tour-card h3').textContent, /Rack, library and inspector/);
    await s.click(s.button('Skip tour'));
    assert.equal(s.d.querySelector('.tour-card'), null);
    assert.equal(s.w.localStorage.getItem('phaseform:welcome:v1'), 'dismissed');
    assert.deepEqual(s.errors, []);
  } finally {
    s.close();
  }
  const again = await session({ 'phaseform:welcome:v1': 'dismissed' });
  try {
    assert.equal(again.aria('Welcome to Phaseform'), null, 'Dismissal persists');
  } finally {
    again.close();
  }
});

test('Start the guided course opens lesson one with its primer, guided steps and section navigation', async () => {
  const s = await session();
  try {
    await s.click(s.button('Start the guided course'));
    assert.equal(s.d.querySelector('.lesson-heading h2').textContent, 'Amplitude, phase, and frequency');
    assert.match(s.d.querySelector('.big-idea').textContent, /circle/);
    assert.ok(s.d.querySelectorAll('.equation-card').length >= 2);
    assert.equal(s.d.querySelectorAll('.lesson-sections button').length, 5);
    const steps = s.d.querySelectorAll('.guided-steps input[type="checkbox"]');
    assert.equal(steps.length, 4);
    await s.click(steps[0]);
    assert.match(s.d.querySelector('.step-count').textContent, /1 \/ 4/);
    assert.deepEqual(JSON.parse(s.w.localStorage.getItem('phaseform:course:steps:v1')).fundamentals, [0]);
    await s.click(s.button('Hide theory'));
    assert.equal(s.d.querySelector('.theory-body'), null);
    assert.equal(s.w.localStorage.getItem('phaseform:course:theory-open:v1'), 'false');
    await s.click(s.aria('Next lesson'));
    assert.equal(s.d.querySelector('.lesson-heading h2').textContent, 'Continuous and discrete time');
    assert.deepEqual(s.errors, []);
  } finally {
    s.close();
  }
});

test('a wrong answer gets a targeted hint, the right one the rationale, and Think deeper explains each option', async () => {
  const s = await session({ 'phaseform:welcome:v1': 'dismissed' });
  try {
    await s.click(s.button('Learning lab'));
    await s.change(s.aria('Choose a lesson'), 'fundamentals');
    await s.click(s.button('4'));
    const feedback = () => s.d.querySelector('#lesson-check > .feedback').textContent;
    assert.match(feedback(), /^Not quite\. Four is the number of cycles/);
    assert.doesNotMatch(feedback(), /T = 1\/4 s/);
    await s.click(s.button('0.25'));
    assert.match(feedback(), /^Correct\. The fundamental period is 1\/f/);
    const deeper = s.d.querySelectorAll('.deeper-q');
    assert.equal(deeper.length, 2);
    await s.click(s.button('2', deeper[0]));
    assert.match(deeper[0].querySelector('.feedback').textContent, /^Not quite\./);
    await s.click(deeper[0].querySelectorAll('button')[1]);
    assert.match(deeper[0].querySelector('.feedback').textContent, /^Correct\. RMS/);
    assert.deepEqual(s.errors, []);
  } finally {
    s.close();
  }
});

test('the Studio Theory button opens the lesson for the active monitor, and the glossary links to lessons', async () => {
  const s = await session({ 'phaseform:welcome:v1': 'dismissed' });
  try {
    await s.click(s.button('Frequency'));
    await s.click(s.aria('Learn the math: Bins, in DFT, FFT, and spectral leakage'));
    assert.equal(s.d.querySelector('.lesson-heading h2').textContent, 'DFT, FFT, and spectral leakage');
    await s.click(s.button('Glossary'));
    await s.change(s.aria('Search the glossary'), 'nyquist');
    const terms = [...s.d.querySelectorAll('.glossary-list dt')].map((dt) => dt.textContent);
    assert.ok(terms.includes('Nyquist rate'));
    await s.click(s.button('Lesson: Sampling and reconstruction'));
    assert.equal(s.d.querySelector('.lesson-heading h2').textContent, 'Sampling and reconstruction');
    assert.equal(s.d.querySelector('.glossary-list'), null, 'Glossary closes after choosing a lesson');
    await s.click(s.button('Return to Studio'));
    assert.ok(s.d.querySelector('.course-chip') === null, 'No course chip before any lesson activity');
    assert.deepEqual(s.errors, []);
  } finally {
    s.close();
  }
});

test('the hero shows course progress once a lesson has been explored', async () => {
  const progress = {
    active: 'representations',
    records: { fundamentals: { explored: true, attempts: 1, correct: true, completed: true } },
  };
  const s = await session({
    'phaseform:welcome:v1': 'dismissed',
    'phaseform:course:v1': JSON.stringify(progress),
  });
  try {
    const chip = s.d.querySelector('.course-chip');
    assert.ok(chip, 'Course chip visible');
    assert.match(chip.textContent, /1\/20/);
    assert.match(chip.textContent, /Continue: Continuous and discrete time/);
    await s.click(chip);
    assert.equal(s.d.querySelector('.lesson-heading h2').textContent, 'Continuous and discrete time');
    assert.deepEqual(s.errors, []);
  } finally {
    s.close();
  }
});
