import test from 'node:test';
import assert from 'node:assert/strict';
import { build } from 'esbuild';
import { JSDOM, VirtualConsole } from 'jsdom';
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
const tick = () => new Promise((r) => setTimeout(r, 18));
async function session() {
  const errors = [],
    files = [],
    blobs = [];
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
  w.URL.createObjectURL = (b) => {
    blobs.push(b);
    return 'blob:studio-test';
  };
  w.URL.revokeObjectURL = () => {};
  w.HTMLAnchorElement.prototype.click = function () {
    files.push(this.download);
  };
  w.eval(bundle.outputFiles[0].text);
  await tick();
  const click = async (el) => {
    assert.ok(el, 'Expected a rendered control');
    el.click();
    await tick();
  };
  const button = (name, root = d) =>
    [...root.querySelectorAll('button')].find((b) => b.textContent.trim() === name);
  const aria = (name) => d.querySelector('[aria-label="' + name + '"]');
  const change = async (el, v) => {
    assert.ok(el, 'Expected an input');
    Object.getOwnPropertyDescriptor(Object.getPrototypeOf(el), 'value').set.call(el, String(v));
    el.dispatchEvent(new w.Event(el.tagName === 'SELECT' ? 'change' : 'input', { bubbles: true }));
    await tick();
  };
  return {
    dom,
    w,
    d,
    errors,
    click,
    button,
    aria,
    change,
    files,
    blobs,
    close: () => dom.window.close(),
  };
}
test('student workflow through React including file export, graph comparison, save, restore and manual sequence', async () => {
  const s = await session(),
    { d, w, click, button, aria, change } = s;
  try {
    await click(aria('Add Sine signal'));
    await change(aria('Amplitude value'), 1.5);
    await change(aria('Frequency value'), 2);
    const apply = async (kind, v) => {
      await click(button('Operations'));
      await change(aria('Operation'), kind);
      if (kind === 'add') await change(aria('Second signal'), 's2');
      else if (v !== undefined) await change(aria('Operation value'), v);
      await click(button('Apply operation'));
    };
    await apply('add');
    await apply('shift', 0.25);
    await apply('reverse');
    assert.equal(d.querySelectorAll('.rack-row').length, 6);
    await click(button('Operation graph'));
    assert.equal(d.querySelectorAll('.graph-list li').length, 6);
    await click(aria('Compare side by side'));
    assert.equal(d.querySelectorAll('dialog .wf-panel').length, 2);
    await click(aria('Close dialog'));
    await click(aria('Undo'));
    assert.equal(d.querySelectorAll('.rack-row').length, 5);
    await click(aria('Redo'));
    await click(button('Save experiment'));
    await click(d.querySelector('dialog .primary'));
    await click(button('Experiments'));
    await click(button('Open'));
    await click(button('Equations'));
    assert.match(d.querySelector('.eq-grid').textContent, /1.5/);
    await click(button('Export'));
    await click(button('Experiment JSON'));
    await click(button('Export'));
    await click(button('Waveform CSV'));
    assert.equal(s.files[0], 'Harmonic study.json');
    assert.equal(s.files[1], 'Harmonic study.csv');
    const read = (blob) =>
      new Promise((resolve) => {
        const r = new w.FileReader();
        r.onload = () => resolve(r.result);
        r.readAsText(blob);
      });
    const json = await read(s.blobs[0]),
      csv = await read(s.blobs[1]);
    assert.equal(JSON.parse(json).nodes.length, 6);
    assert.equal(csv.trim().split('\r\n').length, 1026);
    await click(button('More generators'));
    await click(aria('Add Sequence signal'));
    await click(button('Edit sample values'));
    await change(aria('Sample values'), '1, -2, 3, 0, 1');
    await click(button('Apply changes'));
    assert.equal(d.querySelectorAll('.rack-row').length, 1);
    assert.ok(d.querySelector('[aria-label*="discrete-time stem plot"]'));
    const upload = aria('Import experiment file');
    Object.defineProperty(upload, 'files', { value: [{ size: json.length, text: async () => json }] });
    upload.dispatchEvent(new w.Event('change', { bubbles: true }));
    await tick();
    assert.equal(d.querySelectorAll('.rack-row').length, 6);
    await click(aria('Inspect Carrier'));
    await click(button('Operations'));
    await click(button('Even / odd decomposition'));
    assert.equal(d.querySelectorAll('.rack-row').length, 8);
    assert.deepEqual(s.errors, []);
  } finally {
    s.close();
  }
});
test('all course labs render their numerical experiments, and progress survives leaving the course', async () => {
  const s = await session(),
    { d, click, button, aria, change } = s;
  try {
    await click(button('Learning lab'));
    for (const lesson of lessons) {
      await change(aria('Choose a lesson'), lesson.id);
      assert.equal(d.querySelector('.lesson-heading h2').textContent, lesson.title);
      assert.ok(d.querySelector('.lesson-stage svg'), 'Missing a figure for ' + lesson.id);
      assert.ok(
        d.querySelectorAll('.lesson-stage input,.lesson-stage select,.lesson-stage textarea').length > 0,
        'Missing controls for ' + lesson.id,
      );
    }
    await change(aria('Choose a lesson'), 'fundamentals');
    await change(d.querySelector('.lesson-stage input[aria-label="Amplitude"]'), '1.4');
    await click(button('0.25'));
    await click(button('Mark complete'));
    assert.match(d.querySelector('.completion').textContent, /completed/);
    await click(button('Open this experiment in Studio'));
    assert.ok(d.querySelector('.experiment-name').textContent.includes('Reading a sinusoid'));
    assert.equal(aria('Amplitude value').value, '1.4');
    await click(button('Learning lab'));
    assert.match(d.querySelector('.course-progress').textContent, /1 \/ 20/);
    assert.deepEqual(s.errors, []);
  } finally {
    s.close();
  }
});
