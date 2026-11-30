import test from 'node:test';
import assert from 'node:assert/strict';
import { build } from 'esbuild';
import { JSDOM } from 'jsdom';

test('Monitor cursor sweep advances, pauses, steps by integer and stops when axes change', async () => {
  const source = `
    import React,{useState} from 'react';
    import {createRoot} from 'react-dom/client';
    import Waveform from './src/components/visualizations/Waveform.tsx';
    import {initialExperiment,createSource} from './src/lib/workspace/model.ts';
    function Screen(){
      const [exp,set]=useState(initialExperiment);
      return <><button id="dt" onClick={()=>set(createSource(exp,'sequence','dt'))}>DT</button>
        <output>{JSON.stringify(exp.view)}</output><Waveform experiment={exp} onView={view=>set({...exp,view})}/></>
    }
    createRoot(document.querySelector('main')).render(<Screen/>);
  `;
  const bundle = await build({
    stdin: { contents: source, loader: 'tsx', resolveDir: process.cwd() },
    bundle: true,
    write: false,
    format: 'iife',
    jsx: 'automatic',
    loader: { '.css': 'empty' },
    define: { 'process.env.NODE_ENV': '"production"' },
  });
  const dom = new JSDOM('<main></main>', { runScripts: 'outside-only', pretendToBeVisual: true });
  const win = dom.window,
    doc = win.document;
  win.ResizeObserver = class {
    observe() {}
    disconnect() {}
  };
  const tick = (ms = 25) => new Promise((resolve) => setTimeout(resolve, ms));
  const control = (label) => doc.querySelector('[aria-label="' + label + '"]');
  const click = async (label) => {
    const b = control(label);
    assert.ok(b, label);
    b.click();
    await tick();
  };
  const read = () => doc.querySelector('.wf-tooltip strong')?.textContent;
  const view = () => JSON.parse(doc.querySelector('output').textContent);
  try {
    win.eval(bundle.outputFiles[0].text);
    await tick();
    await click('Play cursor sweep');
    const first = read();
    await tick(100);
    assert.notEqual(read(), first);
    await click('Pause cursor sweep');
    const paused = read();
    await tick(105);
    assert.equal(read(), paused);
    await click('Play cursor sweep');
    doc.querySelector('#dt').click();
    await tick();
    assert.ok(control('Play cursor sweep'));
    assert.equal(read(), undefined);
    await click('Expand waveform monitor');
    await click('Step cursor forward');
    assert.equal(read(), 'n = −12');
    await click('Step cursor forward');
    assert.equal(read(), 'n = −11');
    await click('Step cursor backward');
    assert.equal(read(), 'n = −12');
    await click('Play cursor sweep');
    await tick(210);
    assert.match(read(), /n = −\d+$/);
    const original = view();
    await click('Fit amplitude to traces');
    assert.equal(view().xMin, original.xMin);
    assert.equal(view().xMax, original.xMax);
    assert.ok(view().yMax >= 1 && view().yMax < 1.5);
    assert.ok(control('Play cursor sweep'));
    await tick(210);
    assert.equal(read(), undefined);
  } finally {
    dom.window.close();
  }
});
