import assert from 'node:assert/strict';
import test from 'node:test';
import { build } from 'esbuild';
import { JSDOM } from 'jsdom';

test('Fourier practice conceals the solution through incorrect checks and restores the independent score between lessons', async () => {
  const code = await build({
    stdin: {
      loader: 'tsx',
      resolveDir: process.cwd(),
      contents: `
    import {createRoot} from 'react-dom/client';
    import FourierPractice from './src/components/learning/FourierPractice';
    const root=createRoot(document.querySelector('main'));
    window.attempts=[];
    window.practice=id=>root.render(<FourierPractice lesson={id} onAttempt={passed=>window.attempts.push(passed)}/>);
  `,
    },
    write: false,
    bundle: true,
    jsx: 'automatic',
    format: 'iife',
    loader: { '.css': 'empty' },
    define: { 'process.env.NODE_ENV': '"production"' },
  });
  const dom = new JSDOM('<main></main>', {
    url: 'http://localhost',
    runScripts: 'outside-only',
    pretendToBeVisual: true,
  });
  const w = dom.window,
    d = w.document;
  const tick = () => new Promise((r) => setTimeout(r, 32));
  const button = async (name) => {
    const target = [...d.querySelectorAll('button')].find((b) => b.textContent.trim() === name);
    assert.ok(target && !target.disabled, name);
    target.click();
    await tick();
  };
  const fill = async (value) => {
    const input = d.querySelector('input[aria-label="Your prediction"]');
    Object.getOwnPropertyDescriptor(w.HTMLInputElement.prototype, 'value').set.call(input, value);
    input.dispatchEvent(new w.Event('input', { bubbles: true }));
    await tick();
  };
  const worked = () => d.querySelector('[aria-label="Worked solution"]');
  const progress = () => d.querySelector('[aria-label="Practice progress"]').textContent;
  try {
    w.eval(code.outputFiles[0].text);
    w.practice('series');
    await tick();
    await tick();
    assert.equal(d.querySelectorAll('figure').length, 1);
    assert.equal(worked(), null);
    await fill('junk');
    await button('Check answer');
    assert.equal(worked(), null);
    await fill('6');
    await button('Check answer');
    assert.match(worked().textContent, /6 Hz/);
    assert.equal(progress(), '1 solved unaided · 1 completed');
    await button('Next problem');
    await fill('2');
    await button('Check answer');
    assert.equal(worked(), null);
    assert.match(d.querySelector('[role="status"]').textContent, /full cosine amplitude/);
    await fill('1');
    await button('Check answer');
    assert.equal(progress(), '1 solved unaided · 2 completed');
    w.practice('ctft');
    await tick();
    await tick();
    assert.equal(worked(), null);
    assert.equal(progress(), '0 solved unaided · 0 completed');
    await button('Show hint');
    await fill('−1');
    await button('Check answer');
    assert.equal(progress(), '0 solved unaided · 1 completed');
    w.practice('series');
    await tick();
    await tick();
    assert.equal(progress(), '1 solved unaided · 2 completed');
    assert.ok(worked());
    await button('Next problem');
    await button('Reveal solution');
    assert.equal(progress(), '1 solved unaided · 3 completed');
    assert.deepEqual(
      Array.from(w.attempts),
      [true, false, false, false],
      'only valid graded submissions count toward course progress',
    );
  } finally {
    w.close();
  }
});
