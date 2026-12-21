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

const press = async (s, target, key, init = {}) => {
  target.dispatchEvent(
    new s.w.KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...init }),
  );
  await new Promise((r) => setTimeout(r, 18));
};
const type = async (s, input, text) => {
  Object.getOwnPropertyDescriptor(s.w.HTMLInputElement.prototype, 'value').set.call(input, text);
  input.dispatchEvent(new s.w.Event('input', { bubbles: true }));
  await new Promise((r) => setTimeout(r, 18));
};
const palette = (s) => s.d.querySelector('dialog.palette');
const box = (s) => s.d.querySelector('dialog.palette [role="combobox"]');
const options = (s) => [...s.d.querySelectorAll('dialog.palette [role="option"]')];

test('Ctrl+K opens the knowledge search, which suggests actions and toggles closed', async () => {
  const s = await session();
  try {
    assert.equal(palette(s), null);
    await press(s, s.d.body, 'k', { ctrlKey: true });
    assert.ok(palette(s)?.open, 'the palette opens');
    assert.equal(box(s).getAttribute('aria-controls'), 'palette-results');
    assert.ok(
      options(s).some((o) => /Open the Learning lab/.test(o.textContent)),
      'suggestions',
    );
    assert.ok(options(s).some((o) => /Room impulse response/.test(o.textContent)));
    await press(s, s.d.body, 'k', { metaKey: true });
    assert.equal(palette(s), null, 'the shortcut closes it again');
    await s.click(s.aria('Search lessons, terms, signals and examples'));
    assert.ok(palette(s)?.open, 'the header button opens it');
    palette(s).dispatchEvent(new s.w.Event('cancel', { cancelable: true }));
    await new Promise((r) => setTimeout(r, 18));
    assert.equal(palette(s), null, 'Escape closes it');
    assert.deepEqual(s.errors, []);
  } finally {
    s.close();
  }
});

test('typing filters with an inline definition, and Enter opens the lesson section', async () => {
  const s = await session();
  try {
    await press(s, s.d.body, 'k', { ctrlKey: true });
    await type(s, box(s), 'spectogram');
    const first = options(s)[0];
    assert.match(first.textContent, /Glossary.*Spectrogram/);
    assert.equal(first.getAttribute('aria-selected'), 'true');
    assert.equal(box(s).getAttribute('aria-activedescendant'), first.id);
    const detail = () => s.d.querySelector('.palette-detail').textContent;
    assert.match(detail(), /picture of a signal’s spectrum over time/);
    await type(s, box(s), 'window');
    assert.ok(options(s).length > 3);
    await press(s, box(s), 'ArrowDown');
    assert.equal(options(s)[1].getAttribute('aria-selected'), 'true');
    assert.equal(box(s).getAttribute('aria-activedescendant'), options(s)[1].id);
    await press(s, box(s), 'ArrowUp');
    await press(s, box(s), 'ArrowUp');
    assert.equal(options(s).at(-1).getAttribute('aria-selected'), 'true', 'ArrowUp wraps to the end');
    await type(s, box(s), 'spectrogram');
    await press(s, box(s), 'Enter');
    assert.equal(palette(s), null);
    assert.match(s.d.body.textContent, /Time–frequency analysis/);
    assert.equal(s.aria('Choose a lesson').value, 'stft');
    await press(s, s.d.body, 'k', { ctrlKey: true });
    await type(s, box(s), 'zzzz qqqq');
    assert.equal(options(s).length, 0);
    assert.match(s.d.querySelector('.palette-empty').textContent, /Nothing matches/);
    assert.deepEqual(s.errors, []);
  } finally {
    s.close();
  }
});

test('choosing an example loads the preset, and choosing a signal adds it to the Studio', async () => {
  const s = await session();
  try {
    await press(s, s.d.body, 'k', { ctrlKey: true });
    await type(s, box(s), 'ecg');
    await s.click(options(s)[0]);
    assert.equal(palette(s), null);
    assert.match(s.d.querySelector('.example-guide').textContent, /wall socket/);
    assert.match(s.d.body.textContent, /Recorded ECG/);
    await press(s, s.d.body, 'k', { ctrlKey: true });
    await type(s, box(s), 'quadratic chirp');
    assert.match(s.d.querySelector('.palette-detail').textContent, /Add it to the Studio/);
    await press(s, box(s), 'Enter');
    assert.match(s.d.querySelector('.toast').textContent, /Quadratic chirp added/);
    assert.equal(s.d.querySelector('.inspected strong').textContent, 'Quadratic chirp');
    assert.match(s.d.querySelector('.inspected small').textContent, /Continuous/);
    assert.deepEqual(s.errors, []);
  } finally {
    s.close();
  }
});
