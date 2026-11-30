import assert from 'node:assert/strict';
import test from 'node:test';
import { build } from 'esbuild';
import { JSDOM } from 'jsdom';

const script = `
import {createRoot} from 'react-dom/client';
import SystemsLab from './src/components/learning/SystemsLab';
import {initialExperiment} from './src/lib/workspace/model';
const root=createRoot(document.querySelector('main'));
window.showLesson = (id)=>root.render(<SystemsLab key={id} lesson={id} experiment={initialExperiment()} load={(exp)=>{window.opened=exp}}/>);
`;
const bundle = await build({
  stdin: { contents: script, loader: 'tsx', resolveDir: process.cwd() },
  bundle: true,
  write: false,
  format: 'iife',
  jsx: 'automatic',
  loader: { '.css': 'empty' },
  define: { 'process.env.NODE_ENV': '"production"' },
});
const tick = () => new Promise((r) => setTimeout(r, 30));

test('DT prediction hides the identity output curves until Explore, and a changed CT interval survives the Studio handoff', async () => {
  const dom = new JSDOM('<main></main>', {
      runScripts: 'outside-only',
      pretendToBeVisual: true,
      url: 'http://localhost',
    }),
    w = dom.window,
    d = w.document;
  try {
    w.structuredClone = structuredClone;
    w.ResizeObserver = class {
      observe() {}
      disconnect() {}
    };
    w.eval(bundle.outputFiles[0].text);
    const click = async (label) => {
      const btn = [...d.querySelectorAll('button')].find((b) => b.textContent.trim() === label);
      assert.ok(btn, label);
      btn.click();
      await tick();
    };
    w.showLesson('convolution-dt');
    await tick();
    await tick();
    assert.ok(d.querySelector('[aria-label="Predicted output"]'));
    assert.equal(d.querySelector('[aria-label="Convolution calculation"]'), null);
    assert.doesNotMatch(d.body.textContent, /Two computational paths|Largest sample difference =/);
    await click('Explore');
    assert.match(d.body.textContent, /Two computational paths/);
    assert.match(d.body.textContent, /Largest sample difference =/);
    await click('Predict');
    assert.doesNotMatch(d.body.textContent, /Two computational paths|Largest sample difference =/);
    await click('Open this convolution in Studio');
    assert.equal(w.opened.instruments.convolutionMode, 'predict');
    assert.equal(w.opened.instruments.convolutionPosition, 0);
    w.showLesson('convolution-ct');
    await tick();
    const interval = [...d.querySelectorAll('label')]
      .find((l) => l.firstChild.textContent.trim() === 'Integration interval')
      .querySelector('select');
    interval.value = '4';
    interval.dispatchEvent(new w.Event('change', { bubbles: true }));
    await tick();
    await click('Explore');
    await click('Flip at zero');
    await click('Open this convolution in Studio');
    const output = w.opened.nodes.find((n) => n.id === w.opened.selected);
    assert.equal(output.expression.window.min, -4);
    assert.equal(output.expression.window.max, 4);
    assert.equal(w.opened.instruments.convolutionMode, 'explore');
    assert.equal(w.opened.instruments.convolutionOrientation, 'flipped');
    assert.equal(w.opened.instruments.convolutionPosition, 0.5);
  } finally {
    w.close();
  }
});
