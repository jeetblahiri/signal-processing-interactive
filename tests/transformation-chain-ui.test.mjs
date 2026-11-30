import test from 'node:test';
import assert from 'node:assert/strict';
import { build } from 'esbuild';
import { JSDOM } from 'jsdom';
import { chainProbe, chainStages } from '../src/lib/signal-engine/chain.ts';
import { chainChoices } from '../src/lib/signal-engine/chain-choices.ts';
import { initialExperiment, applyBinary, applyUnary, createSource } from '../src/lib/workspace/model.ts';

const e = initialExperiment(),
  a = applyUnary(e, 'shift', 0.25),
  example = applyBinary(a, 'add', e.nodes[1].id);
example.nodes = example.nodes.map((n) => ({ ...n, color: '#aa92ff' }));
const stages = chainStages(example.nodes, example.selected);
const script = `
  import React,{useState} from 'react';
  import {createRoot} from 'react-dom/client';
  import TransformationChain from './src/components/visualizations/TransformationChain.tsx';
  import {updateParams} from './src/lib/workspace/model.ts';
  function Harness(){
    const [exp,save]=useState(window.fixture),[stage,setStage]=useState(undefined),[mode,setMode]=useState('predict');
    return <><button id="amplitude" onClick={()=>save(updateParams(exp,exp.nodes[0].id,{amplitude:2}))}>Change amplitude</button>
      <button id="retitle" onClick={()=>save({...exp,title:'Second experiment'})}>Change record</button>
      <button id="invalid" onClick={()=>setStage('old-id')}>Stale stage</button>
      <output>{mode}</output><TransformationChain exp={exp} targetId={exp.selected??''} initialMode="predict"
       mode={window.control?mode:undefined} onModeChange={window.control?setMode:undefined}
       stageId={window.control?stage:undefined} onStageChange={window.control?setStage:undefined}
       onView={view=>save({...exp,view})}/></>
  }
  createRoot(document.querySelector('main')).render(<Harness/>);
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
const wait = () => new Promise((r) => setTimeout(r, 23));
async function mount(fixture, control = true) {
  const dom = new JSDOM('<main></main>', { runScripts: 'outside-only', pretendToBeVisual: true }),
    w = dom.window,
    d = w.document;
  w.structuredClone = structuredClone;
  w.fixture = structuredClone(fixture);
  w.control = control;
  w.ResizeObserver = class {
    observe() {}
    disconnect() {}
  };
  w.eval(bundle.outputFiles[0].text);
  await wait();
  await wait();
  const aria = (a) => d.querySelector('[aria-label="' + a + '"]');
  const click = async (label) => {
    const el =
      aria(label) ?? Array.from(d.querySelectorAll('button')).find((el) => el.textContent === label);
    assert.ok(el, label);
    el.click();
    await wait();
  };
  const select = async (active) => {
    const el = aria('Choose chain stage');
    el.value = active;
    el.dispatchEvent(new w.Event('change', { bubbles: true }));
    await wait();
  };
  const input = async (value) => {
    const el = aria('Predicted value');
    assert.ok(el);
    Object.getOwnPropertyDescriptor(w.HTMLInputElement.prototype, 'value').set.call(el, value);
    el.dispatchEvent(new w.Event('input', { bubbles: true }));
    await wait();
  };
  const traces = () =>
    Array.from(d.querySelectorAll('[data-trace]'), (l) => l.getAttribute('data-trace'));
  return { w, d, aria, click, select, input, traces, close: () => w.close() };
}
test('Chain seeks through the exact ancestors, protects a prediction, supports retries, and overlays distinct role colors', async () => {
  const s = await mount(example);
  try {
    assert.equal(s.aria('Choose chain stage').options.length, stages.length);
    assert.equal(s.aria('Stage path'), null);
    assert.equal(
      s.aria('Dependency order').querySelector('.tc-path-caption').textContent,
      'Dependency order',
    );
    assert.deepEqual(s.traces(), [stages[0].node.id]);
    assert.ok(s.aria('Stage equations'));
    assert.ok(s.aria('Previous chain stage').disabled);
    await s.click('Next chain stage');
    assert.equal(s.aria('Choose chain stage').value, stages[1].node.id);
    assert.equal(s.aria('Stage equations'), null);
    assert.deepEqual(
      s.traces(),
      stages[1].inputs.map((n) => n.id),
    );
    const choices = chainChoices(example.nodes, stages[1].node.id, example.view);
    assert.ok(choices.length >= 2);
    const choiceLabel = (test) =>
      'Waveform ' + String.fromCharCode(65 + choices.findIndex((c) => c.correct === test));
    await s.click(choiceLabel(false));
    await s.click('Check prediction');
    assert.match(s.d.querySelector('.tc-feedback').textContent, /differs/);
    await s.click('Retry prediction');
    assert.equal(s.d.querySelector('.tc-feedback'), null);
    await s.click(choiceLabel(true));
    await s.click('Check prediction');
    assert.match(s.d.querySelector('.tc-feedback').textContent, /Correct/);
    assert.ok(s.aria('Stage equations'));
    assert.ok(s.traces().includes(stages[1].node.id));
    await s.select(example.selected);
    assert.deepEqual(
      s.traces(),
      stages.at(-1).inputs.map((n) => n.id),
    );
    await s.click('Reveal stage output');
    assert.deepEqual(s.traces(), [...stages.at(-1).inputs.map((n) => n.id), example.selected]);
    const colors = Array.from(s.d.querySelectorAll('[data-trace]'), (p) =>
      p.parentElement.getAttribute('stroke'),
    );
    assert.equal(new Set(colors).size, 3);
    assert.match(s.aria('Stage equations').textContent, /Left input/);
    assert.match(s.aria('Stage equations').textContent, /Right input/);
    await s.click('Replay chain');
    assert.equal(s.aria('Choose chain stage').value, stages[0].node.id);
    await s.click('Next chain stage');
    assert.equal(s.aria('Stage equations'), null);
  } finally {
    s.close();
  }
});
test('Numeric grading updates through controlled mode, preserves correct answers across stages and clears stale answers after edits', async () => {
  const s = await mount(example);
  try {
    const id = stages[1].node.id;
    await s.select(id);
    await s.click('Predict value');
    const probe = chainProbe(example.nodes, id, example.view);
    assert.ok(probe);
    await s.input(String(probe.value));
    await s.click('Check prediction');
    assert.ok(s.aria('Stage equations'));
    await s.select(example.selected);
    await s.select(id);
    assert.ok(s.aria('Stage equations'));
    s.d.querySelector('#amplitude').click();
    await wait();
    assert.equal(s.aria('Stage equations'), null);
    await s.click('Reveal stage output');
    await s.click('Explore chain');
    assert.equal(s.d.querySelector('output').textContent, 'explore');
    await s.click('Predict chain');
    assert.equal(s.aria('Stage equations'), null);
    await s.click('Reveal stage output');
    s.d.querySelector('#retitle').click();
    await wait();
    assert.equal(s.aria('Stage equations'), null);
    s.d.querySelector('#invalid').click();
    await wait();
    assert.equal(s.aria('Choose chain stage').value, stages[0].node.id);
  } finally {
    s.close();
  }
});

test('Prediction state treats every imported stage ID as a literal key', async () => {
  const derived = applyUnary(e, 'gain', 2),
    stage = derived.nodes.find((n) => n.id === derived.selected);
  const source = { ...e.nodes.find((n) => n.id === e.selected), id: 'constructor' };
  const output = { ...stage, id: '__proto__', expression: { ...stage.expression, input: source.id } };
  const s = await mount({ ...derived, nodes: [source, output], selected: output.id });
  try {
    assert.equal(s.aria('Choose chain stage').value, 'constructor');
    await s.select('__proto__');
    assert.ok(s.aria('Stage prediction'));
    assert.equal(s.aria('Stage equations'), null);
    await s.click('Reveal stage output');
    assert.ok(s.aria('Stage equations'));
    await s.click('Retry prediction');
    assert.equal(s.aria('Stage equations'), null);
  } finally {
    s.close();
  }
});
test('DT window without integer samples permits reveal, and large discrete windows fall back to numeric prediction', async () => {
  const source = createSource(initialExperiment(), 'sequence', 'dt'),
    d = applyUnary(source, 'shift', 1);
  for (const [lo, hi, empty] of [
    [0.1, 0.7, true],
    [-70, 70, false],
  ]) {
    const s = await mount({ ...d, view: { ...d.view, xMin: lo, xMax: hi } }, false);
    try {
      await s.click('Next chain stage');
      assert.equal(s.aria('Waveform A'), null);
      assert.equal(Boolean(s.aria('Predicted value')), !empty);
      assert.ok(s.d.querySelector('.wf-svg[aria-label*="stem plot"]'));
      await s.click('Reveal stage output');
      assert.ok(s.aria('Stage equations'));
      if (empty) {
        await s.click('Explain a point');
        assert.match(
          s.d.querySelector('.tc-point').textContent,
          /No finite point reading in this observation window/,
        );
      }
    } finally {
      s.close();
    }
  }
});

test('The point explanation follows a pinned output through a reversal and stays concealed during prediction', async () => {
  const rev = applyUnary(e, 'reverse', 1),
    s = await mount(rev);
  try {
    assert.equal(s.aria('Explain a point'), null);
    await s.select(rev.selected);
    assert.equal(s.aria('Explain a point'), null);
    await s.click('Explore chain');
    assert.equal(s.aria('Point explanation'), null);
    await s.click('Explain a point');
    assert.ok(s.aria('Point explanation'));
    await s.click('Explain a point');
    assert.equal(s.aria('Point explanation'), null);
    const chart = s.d.querySelector('.wf-svg');
    chart.dispatchEvent(
      new s.w.MouseEvent('pointerdown', { clientX: 238, clientY: 80, button: 0, bubbles: true }),
    );
    await wait();
    const details = s.aria('Point explanation');
    assert.match(details.textContent, /t = −0\.5 s/);
    assert.equal(
      details.querySelector('li code').textContent.split(' = ')[0],
      rev.nodes.find((n) => n.id === e.selected).symbol + '(0.5)',
    );
    chart.dispatchEvent(new s.w.KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
    await wait();
    assert.doesNotMatch(s.aria('Point explanation').textContent, /t = −0\.5 s/);
    await s.click('Predict chain');
    assert.equal(s.aria('Explain a point'), null);
    await s.click('Reveal stage output');
    assert.ok(s.aria('Explain a point'));
    assert.equal(s.aria('Point explanation'), null);
  } finally {
    s.close();
  }
});

test('A bounded discrete convolution labels representative pairs and weights from the stored table', async () => {
  const src = createSource(e, 'sequence', 'dt');
  const result = applyBinary(src, 'convolve', src.selected, { min: -5, max: 5, cells: 11 }),
    s = await mount(result);
  try {
    await s.select(result.selected);
    await s.click('Explore chain');
    const chart = s.d.querySelector('.wf-svg');
    chart.dispatchEvent(
      new s.w.MouseEvent('pointerdown', { clientX: 333, clientY: 75, button: 0, bubbles: true }),
    );
    await wait();
    assert.match(s.aria('Point explanation').textContent, /sample index n = 0/);
    assert.match(s.aria('Point explanation').textContent, /Showing 6 of 11 weighted terms/);
    const rows = s.aria('Sampled contributions').querySelectorAll('tbody tr');
    assert.equal(rows.length, 6);
    assert.equal(rows[0].querySelectorAll('code').length, 2);
    assert.equal(rows[0].cells[1].textContent, '1');
    chart.dispatchEvent(
      new s.w.MouseEvent('pointerdown', { clientX: 618, clientY: 75, button: 0, bubbles: true }),
    );
    await wait();
    assert.match(s.aria('Point explanation').textContent, /No input terms contribute/);
  } finally {
    s.close();
  }
});
test('Source-only and empty chains are usable without a controlled mode or stage', async () => {
  const single = await mount(e, false);
  try {
    assert.equal(single.aria('Choose chain stage').options.length, 1);
    assert.ok(single.aria('Next chain stage').disabled);
    assert.ok(single.aria('Stage equations'));
    assert.equal(single.aria('Stage prediction'), null);
    await single.click('Explore chain');
    assert.equal(single.aria('Explore chain').getAttribute('aria-pressed'), 'true');
  } finally {
    single.close();
  }
  const empty = await mount({ ...e, nodes: [], selected: null });
  try {
    assert.match(empty.d.querySelector('[role=status]').textContent, /Select a signal/);
  } finally {
    empty.close();
  }
});

test('Short paths seek directly, show the input equation during prediction, and overlay a unique original source after reveal', async () => {
  const shifted = applyUnary(e, 'shift', 0.125),
    rev = applyUnary(shifted, 'reverse', 1),
    s = await mount(rev);
  try {
    const item = s.aria('Stage path').querySelectorAll('button')[2];
    item.click();
    await wait();
    assert.equal(s.aria('Choose chain stage').value, rev.selected);
    assert.ok(s.aria('Stage input equations'));
    assert.equal(s.aria('Stage equations'), null);
    assert.equal(s.aria('Overlay original source'), null);
    assert.deepEqual(s.traces(), [shifted.selected]);
    await s.click('Predict value');
    const p = chainProbe(rev.nodes, rev.selected, rev.view);
    await s.input(String(p.value + 20));
    await s.click('Check prediction');
    assert.match(s.d.querySelector('.tc-feedback').textContent, /higher/);
    await s.click('Reveal stage output');
    await s.click('Overlay original source');
    assert.deepEqual(s.traces(), [e.selected, shifted.selected, rev.selected]);
    await s.click('Retry prediction');
    assert.equal(s.aria('Overlay original source'), null);
    assert.deepEqual(s.traces(), [shifted.selected]);
  } finally {
    s.close();
  }
});
