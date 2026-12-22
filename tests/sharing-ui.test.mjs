import test from 'node:test';
import assert from 'node:assert/strict';
import { build } from 'esbuild';
import { JSDOM, VirtualConsole } from 'jsdom';
import { decodeShare, encodeShare } from '../src/lib/workspace/share.ts';
import { createChallenge } from '../src/lib/workspace/challenge.ts';
import { initialExperiment } from '../src/lib/workspace/model.ts';
import { lessons } from '../src/lib/curriculum/lessons.ts';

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
const wait = (ms = 20) => new Promise((r) => setTimeout(r, ms));

async function session(hash = '', { welcome = false } = {}) {
  const errors = [],
    copied = [];
  const vc = new VirtualConsole();
  vc.on('jsdomError', (e) => errors.push(e.message));
  const dom = new JSDOM('<!doctype html><div id="app"></div>', {
    runScripts: 'outside-only',
    pretendToBeVisual: true,
    url: 'https://phaseform.test/' + hash,
    virtualConsole: vc,
  });
  const w = dom.window,
    d = w.document;
  if (!welcome) w.localStorage.setItem('phaseform:welcome:v1', 'dismissed');
  w.ResizeObserver = class {
    observe() {}
    disconnect() {}
  };
  Object.assign(w, {
    structuredClone,
    TextEncoder,
    TextDecoder,
    CompressionStream,
    DecompressionStream,
    Uint8Array,
    scrollTo: () => {},
  });
  Object.defineProperty(w.navigator, 'clipboard', {
    value: { writeText: async (t) => void copied.push(t) },
  });
  w.HTMLElement.prototype.scrollIntoView = () => {};
  w.SVGElement.prototype.setPointerCapture = () => {};
  w.HTMLDialogElement.prototype.showModal = function () {
    this.open = true;
  };
  w.HTMLDialogElement.prototype.close = function () {
    this.open = false;
  };
  w.eval(bundle.outputFiles[0].text);
  for (let i = 0; i < 40 && !d.querySelector('.instrument-bar'); i++) await wait();
  await wait(140);
  const button = (name, root = d) =>
    [...root.querySelectorAll('button')].find((b) => b.textContent.trim() === name);
  const aria = (name, root = d) => root.querySelector('[aria-label="' + name + '"]');
  const click = async (el) => {
    assert.ok(el, 'Expected a rendered control');
    assert.ok(!el.disabled, el.textContent + ' is enabled');
    el.click();
    await wait();
  };
  const change = async (el, v) => {
    assert.ok(el, 'Expected an input');
    Object.getOwnPropertyDescriptor(Object.getPrototypeOf(el), 'value').set.call(el, String(v));
    el.dispatchEvent(new w.Event(el.tagName === 'SELECT' ? 'change' : 'input', { bubbles: true }));
    await wait();
  };
  const key = async (name, init = {}) => {
    const e = new w.KeyboardEvent('keydown', { key: name, bubbles: true, cancelable: true, ...init });
    (d.activeElement ?? d.body).dispatchEvent(e);
    await wait();
  };
  /** Links are packed and unpacked asynchronously, so wait for the outcome itself. */
  const until = async (done) => {
    for (let i = 0; i < 100 && !done(); i++) await wait(5);
    assert.ok(done(), 'timed out');
  };
  const goTo = async (next) => {
    d.querySelector('.toast button')?.click();
    await wait(5);
    w.location.hash = next;
    await until(() => d.querySelector('.toast'));
    await wait();
  };
  const link = async () => {
    await until(() => d.querySelector('.share-error') || button('Copy link')?.disabled === false);
    assert.equal(d.querySelector('.share-error')?.textContent, undefined);
    await click(button('Copy link'));
    return copied.at(-1);
  };
  return { w, d, errors, copied, button, aria, click, change, key, goTo, link, close: () => w.close() };
}
const hashOf = (url) => url.slice(url.indexOf('#'));
const mystery = () =>
  createChallenge(initialExperiment(), {
    target: 's1',
    hidden: ['amplitude', 'frequency'],
    prompt: 'What are A and f?',
  });

test('a workspace link reopens the same signals, and Undo returns to the own workspace', async () => {
  const s = await session();
  try {
    await s.change(s.aria('Frequency value'), '2.25');
    await s.click(s.button('Share'));
    const url = await s.link();
    assert.match(url, /^https:\/\/phaseform\.test\/#share=1z\./);
    const shared = await decodeShare(hashOf(url));
    assert.equal(shared.experiment.nodes[0].expression.params.frequency, 2.25);
    const other = await session(hashOf(url), { welcome: true });
    try {
      assert.equal(other.aria('Frequency value').value, '2.25');
      assert.equal(other.w.location.hash, '', 'the link leaves the address bar');
      assert.equal(other.d.querySelector('.welcome'), null, 'the link content comes first');
      await other.click(other.aria('Undo'));
      assert.equal(other.aria('Frequency value').value, '1');
      assert.deepEqual(other.errors, []);
    } finally {
      other.close();
    }
    await s.goTo('#share=1z.broken');
    assert.match(s.d.querySelector('[role="alert"]').textContent, /incomplete or damaged/);
    assert.equal(s.aria('Frequency value').value, '2.25', 'a bad link changes nothing');
    assert.deepEqual(s.errors, []);
  } finally {
    s.close();
  }
});

test('the share dialog makes a challenge whose link hides the chosen values', async () => {
  const s = await session();
  try {
    await s.click(s.button('Share'));
    const dialog = s.aria('Share this workspace');
    assert.match(dialog.textContent, /predict the frequency/);
    await s.click(s.button('Create challenge link', dialog));
    assert.match(s.aria('Challenge link').textContent, /not encrypted/);
    const { experiment } = await decodeShare(hashOf(await s.link()));
    assert.deepEqual(experiment.instruments.challenge.hidden, ['frequency']);
    await s.click(s.button('Try it here'));
    assert.ok(s.aria('Challenge'));
  } finally {
    s.close();
  }
});

test('an open challenge shows its values nowhere, then grades the prediction', async () => {
  const s = await session(await encodeShare({ kind: 'studio', experiment: mystery() }));
  try {
    const panel = s.aria('Challenge');
    assert.match(panel.textContent, /What are A and f\?/);
    assert.equal(s.aria('Frequency value'), null);
    assert.equal(s.d.querySelector('.notebook'), null);
    assert.equal(s.d.querySelector('.rack-equation'), null);
    assert.match(s.d.querySelector('.locked-params').textContent, /AmplitudeHiddenFrequencyHidden/);
    for (const name of ['Chain', 'Convolution', 'Sampling', 'Trace', 'Code & Math', 'Compare'])
      assert.ok(s.button(name).disabled, name + ' is locked');
    await s.click(s.button('Export'));
    assert.ok(s.button('Experiment JSON').disabled);
    await s.click(s.aria('Close export menu'));
    await s.click(s.aria('Options for Mystery signal'));
    assert.ok(s.button('Remove').disabled);
    await s.click(s.aria('Close signal options'));

    // A lesson's Studio inputs must not offer the mystery signal either.
    await s.click(s.button('Learning lab'));
    await s.change(s.aria('Choose a lesson'), 'convolution-ct');
    assert.doesNotMatch(s.d.querySelector('.lesson-stage').textContent, /Mystery signal/);
    await s.click(s.button('Return to Studio'));

    assert.ok(s.button('Submit prediction').disabled);
    await s.change(s.aria('Predicted amplitude'), '-1');
    await s.change(s.aria('Predicted frequency'), '1.02');
    await s.click(s.button('Submit prediction'));
    const result = s.aria('Challenge result');
    assert.match(result.textContent, /1 of 2 values/);
    assert.equal(s.aria('Frequency value').value, '1');
    assert.match(s.d.querySelector('.rack-name').textContent, /Carrier/);
    await s.click(s.button('Overlay my prediction'));
    assert.ok(s.aria('Inspect My prediction'));
    await s.click(s.button('Finish and keep the workspace'));
    assert.equal(s.aria('Challenge result'), null);
    assert.deepEqual(s.errors, []);
  } finally {
    s.close();
  }
});

test('showing the answer takes a second click', async () => {
  const s = await session(await encodeShare({ kind: 'studio', experiment: mystery() }));
  try {
    await s.click(s.button('Show the answer'));
    assert.ok(s.aria('Challenge'), 'still open');
    await s.click(s.button('Yes, end the challenge and show it'));
    assert.match(s.aria('Challenge result').textContent, /Here are the hidden values/);
    assert.equal(s.button('Overlay my prediction'), undefined);
  } finally {
    s.close();
  }
});

test('a lab link restores its controls once, for its own lesson', async () => {
  const s = await session();
  try {
    await s.click(s.button('Learning lab'));
    await s.change(s.aria('Choose a lesson'), 'equations');
    await s.change(s.aria('Time constant τ (s)'), '0.4');
    await s.click(s.button('Share this lab'));
    const url = await s.link();
    const other = await session(hashOf(url));
    try {
      assert.equal(other.aria('Choose a lesson').value, 'equations');
      assert.equal(other.aria('Time constant τ (s)').value, '0.4');
      await other.change(other.aria('Choose a lesson'), 'systems');
      await other.change(other.aria('Choose a lesson'), 'equations');
      assert.equal(other.aria('Time constant τ (s)').value, '1', 'later visits use the defaults');
      await other.goTo(hashOf(url));
      assert.equal(other.aria('Time constant τ (s)').value, '0.4', 'a second link applies again');
      assert.deepEqual(other.errors, []);
    } finally {
      other.close();
    }
  } finally {
    s.close();
  }
});

test('every lab can be shared and reopened', async () => {
  const s = await session();
  try {
    await s.click(s.button('Learning lab'));
    for (const { id } of lessons) {
      await s.change(s.aria('Choose a lesson'), id);
      await s.click(s.button('Share this lab'));
      const shared = await decodeShare(hashOf(await s.link()));
      assert.equal(shared.lesson, id);
      assert.ok(Object.keys(shared.settings).length, id);
      await s.click(s.aria('Close dialog'));
      await s.goTo(hashOf(s.copied.at(-1)));
      assert.equal(s.aria('Choose a lesson').value, id);
      assert.ok(s.d.querySelector('.lesson-stage').textContent.length > 50, id);
    }
    assert.deepEqual(s.errors, []);
  } finally {
    s.close();
  }
});

test('Code & Math follows the selected signal and copies the whole program', async () => {
  const s = await session();
  try {
    await s.click(s.button('Code & Math'));
    const code = () => s.d.querySelector('.code-math-listing').textContent;
    assert.match(code(), /np\.sin\(2 \* np\.pi \* 1 \* t\)/);
    await s.click(s.button('LaTeX'));
    assert.match(code(), /\\sin\\left/);
    await s.click(s.button('MATLAB'));
    await s.click(s.button('Copy'));
    assert.equal(s.copied.at(-1).trimEnd(), code());
    await s.click(s.aria('Inspect Reference'));
    assert.match(code(), /cos\(2 \* np\.pi|cos\(2 \* pi/, 'the tab stays open for the next signal');
    await s.click(s.button('Learning lab'));
    await s.change(s.aria('Choose a lesson'), 'equations');
    const panel = s.d.querySelector('.lab-code');
    panel.open = true;
    panel.dispatchEvent(new s.w.Event('toggle'));
    await wait();
    assert.match(panel.querySelector('.code-math-listing').textContent, /signal\.lsim/);
    assert.deepEqual(s.errors, []);
  } finally {
    s.close();
  }
});

test('presentation mode steps signals and views, ignores typing, and ends with Escape', async () => {
  const s = await session();
  try {
    const root = s.d.documentElement;
    await s.key('π', { altKey: true, code: 'KeyP' });
    assert.equal(root.dataset.presenting, 'true');
    const caption = () => s.d.querySelector('.presentation-caption').textContent;
    assert.match(caption(), /Carrier/);
    await s.key('ArrowRight');
    assert.match(caption(), /Reference/);
    await s.key('ArrowDown');
    assert.match(s.d.querySelector('.presentation-title').textContent, /Frequency · Signal 2 of 2/);
    s.aria('Frequency value').focus();
    await s.key('ArrowLeft');
    assert.match(caption(), /Reference/, 'a focused field keeps its arrow keys');
    await s.key('PageUp');
    assert.match(caption(), /Carrier/, 'a clicker still works');
    s.d.activeElement.blur();
    await s.key('Escape');
    assert.equal(root.dataset.presenting, undefined);
    assert.equal(s.d.querySelector('.presentation-bar'), null);
    assert.deepEqual(s.errors, []);
  } finally {
    s.close();
  }
});

test('a lesson presents as slides and keeps the lab state across them', async () => {
  const s = await session();
  try {
    await s.click(s.button('Learning lab'));
    await s.change(s.aria('Choose a lesson'), 'equations');
    await s.change(s.aria('Time constant τ (s)'), '0.4');
    await s.click(s.button('Present'));
    assert.match(s.d.querySelector('.slide-title').textContent, /Differential and difference/);
    assert.equal(s.d.querySelector('#lesson-theory'), null);
    const lab = s.d.querySelector('#lesson-experiment');
    assert.ok(lab.hidden);
    for (let i = 0; i < 6; i++) await s.key('ArrowRight');
    assert.ok(!lab.hidden, 'the experiment slide is the live lab');
    assert.equal(s.aria('Time constant τ (s)').value, '0.4');
    await s.key('ArrowRight');
    await s.key('ArrowRight');
    assert.ok(s.d.querySelector('.slide-question'));
    await s.key('ArrowDown');
    assert.match(s.d.querySelector('.presentation-title').textContent, /Fourier series.*slide 1 of/i);
    await s.key('Escape');
    assert.ok(s.d.querySelector('#lesson-theory'));
    assert.deepEqual(s.errors, []);
  } finally {
    s.close();
  }
});

test('Learn the math reaches the exact concept, and Experiment in Studio comes back', async () => {
  const s = await session();
  try {
    await s.click(s.button('Frequency'));
    await s.click(s.aria('Learn the math: Bins, in DFT, FFT, and spectral leakage'));
    await wait(60);
    assert.equal(s.d.querySelector('.concept.is-linked h4').textContent, 'Bins');
    await s.click(s.button('Experiment in Studio'));
    assert.match(s.d.querySelector('.example-guide').textContent, /completes 8 cycles in 64 samples/);
    await s.click(s.button('Back to the lesson'));
    assert.equal(s.aria('Choose a lesson').value, 'dft');
    assert.deepEqual(s.errors, []);
  } finally {
    s.close();
  }
});
