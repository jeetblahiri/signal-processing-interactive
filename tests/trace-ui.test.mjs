import test from 'node:test';
import assert from 'node:assert/strict';
import { build } from 'esbuild';
import { JSDOM } from 'jsdom';

test('Pinned points, repeated marks, keyboard inspection and manual entry feed the value trace', async () => {
  const source = `
    import React,{useState} from 'react';
    import {createRoot} from 'react-dom/client';
    import StudioTrace from './src/components/studio/StudioTrace.tsx';
    import Waveform from './src/components/visualizations/Waveform.tsx';
    import {initialExperiment,applyUnary} from './src/lib/workspace/model.ts';
    function Screen(){
      const [e,set]=useState(()=>applyUnary(initialExperiment(),'shift',.5));
      const [x,change]=useState(.5),[rev,bump]=useState(0),[nav,setNav]=useState('');
      return <><output id="pins">{rev}</output><output id="nav">{nav}</output><output id="persisted">{x}</output>
        <Waveform experiment={e} onView={v=>set({...e,view:v})} onInspectPoint={v=>{change(v);bump(i=>i+1)}}
          markers={[{label:'A',x:0,color:'#b99aff'},{label:'B',x:0,color:'#ffbd80'},{label:'Hidden',x:100,color:'#fff'}]}/>
        <StudioTrace exp={e} node={e.nodes.at(-1)} coordinate={x} coordinateRevision={rev} onCoordinateChange={change} onInspect={(id,v)=>setNav(id+'@'+v)}/></>
    }
    createRoot(document.querySelector('main')).render(<Screen/>);
  `;
  const built = await build({
    stdin: { contents: source, loader: 'tsx', resolveDir: process.cwd() },
    bundle: true,
    write: false,
    format: 'iife',
    jsx: 'automatic',
    loader: { '.css': 'empty' },
    define: { 'process.env.NODE_ENV': '"production"' },
  });
  const dom = new JSDOM('<main></main>', { runScripts: 'outside-only', pretendToBeVisual: true }),
    w = dom.window,
    d = w.document;
  w.ResizeObserver = class {
    observe() {}
    disconnect() {}
  };
  w.SVGElement.prototype.getBoundingClientRect = () => ({ left: 0, top: 0, width: 640, height: 270 });
  const tick = () => new Promise((resolve) => setTimeout(resolve, 24)),
    svg = () => d.querySelector('.wf-svg'),
    input = () => d.querySelector('.st-top input');
  const ptr = async (type) => {
    svg().dispatchEvent(new w.MouseEvent(type, { clientX: 333, clientY: 80, bubbles: true, button: 0 }));
    await tick();
  };
  const edit = async (value) => {
    Object.getOwnPropertyDescriptor(w.HTMLInputElement.prototype, 'value').set.call(input(), value);
    input().dispatchEvent(new w.Event('input', { bubbles: true }));
    await tick();
  };
  try {
    w.eval(built.outputFiles[0].text);
    await tick();
    await tick();
    assert.equal(input().value, '0.5');
    assert.equal(d.querySelectorAll('[data-marker]').length, 2);
    assert.notEqual(
      d.querySelector('[data-marker="A"] text').getAttribute('y'),
      d.querySelector('[data-marker="B"] text').getAttribute('y'),
    );
    await ptr('pointermove');
    assert.equal(d.querySelector('#pins').textContent, '0');
    await ptr('pointerdown');
    assert.equal(input().value, '0');
    assert.equal(d.querySelector('#pins').textContent, '1');
    await edit('0.75');
    assert.match(d.querySelector('.st-result').textContent, /0\.75/);
    input().dispatchEvent(new w.KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    await tick();
    assert.equal(d.querySelector('#persisted').textContent, '0.75');
    await ptr('pointerdown');
    assert.equal(input().value, '0');
    assert.equal(d.querySelector('#pins').textContent, '2');
    await edit('');
    assert.ok(d.querySelector('.st-error'));
    await ptr('pointerdown');
    assert.equal(input().value, '0');
    svg().dispatchEvent(new w.KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
    await tick();
    assert.equal(input().value, '0.03');
    d.querySelector('.st-inputs button').click();
    await tick();
    assert.match(d.querySelector('#nav').textContent, /s1@-0.47/);
    await edit('1000000000001');
    assert.match(d.querySelector('.st-error').textContent, /±10/);
  } finally {
    dom.window.close();
  }
});
