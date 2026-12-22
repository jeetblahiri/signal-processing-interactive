import { chromium } from 'playwright-core';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, mkdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { extname, join, resolve, sep } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { checkTeaching } from './test-teaching.mjs';
import { checkTransformationChain } from './test-transformation-chain.mjs';
import { checkSampling } from './test-sampling.mjs';
import { checkFourier } from './test-fourier.mjs';
import { checkConvolution } from './test-convolution.mjs';
import { checkInstruments } from './test-studio-instruments.mjs';
import { lessons } from '../src/lib/curriculum/lessons.ts';

const app = fileURLToPath(new URL('../dist/index.html', import.meta.url));
const browser = await chromium.launch({
  headless: true,
  ...(process.env.STUDIO_BROWSER ? { executablePath: process.env.STUDIO_BROWSER } : {}),
  args: process.env.STUDIO_SINGLE_PROCESS === '1' ? ['--single-process', '--disable-gpu'] : [],
});
const temp = await mkdtemp(join(tmpdir(), 'phaseform-qa-'));
const page = await browser.newPage({ viewport: { width: 1440, height: 1000 }, acceptDownloads: true });
const faults = [];
page.on('pageerror', (e) => faults.push(e.message));
page.on('console', (m) => {
  if (m.type() === 'error') faults.push(m.text());
});
page.setDefaultTimeout(6500);
const shot = async (name) => {
  if (!process.env.STUDIO_SCREENSHOTS) return;
  await mkdir(process.env.STUDIO_SCREENSHOTS, { recursive: true });
  await page.screenshot({ path: join(process.env.STUDIO_SCREENSHOTS, name + '.png'), fullPage: true });
};
const b = (name) => page.getByRole('button', { name, exact: true });
const lessonNav = page.getByRole('navigation', { name: 'Main navigation' });
const checkSize = async (label, width, height) => {
  await page.setViewportSize({ width, height });
  await page.waitForTimeout(120);
  const size = await page.evaluate(() => ({
    inner: innerWidth,
    whole: document.documentElement.scrollWidth,
    overlaps: [...document.querySelectorAll('.studio-grid>.panel,.studio-grid>.central')]
      .filter((e) => e.getBoundingClientRect().width > 0)
      .map((e) => ({
        x: e.getBoundingClientRect().x,
        right: e.getBoundingClientRect().right,
        w: e.getBoundingClientRect().width,
      })),
    width: document.querySelector('.wf-svg')?.getBoundingClientRect().width,
  }));
  assert.ok(size.whole <= width + 1, label + ' overflows ' + JSON.stringify(size));
  assert.ok((size.width ?? 0) > 250, label + ' plot too narrow');
  for (const v of size.overlaps)
    assert.ok(v.w > 100 && v.x >= 0 && v.right <= width + 1, label + ' panel outside viewport');
  await shot(label);
};
try {
  let address = process.env.STUDIO_URL ?? pathToFileURL(app).href;
  if (process.env.STUDIO_STATIC === '1') {
    const root = fileURLToPath(new URL('../out/', import.meta.url));
    const types = {
      '.html': 'text/html',
      '.js': 'application/javascript',
      '.css': 'text/css',
      '.svg': 'image/svg+xml',
      '.txt': 'text/plain',
      '.woff2': 'font/woff2',
    };
    address = 'http://studio.test/';
    // Serve the exact static build to Chromium even on hosts which restrict loopback connections.
    await page.route(address + '**', async (route) => {
      const url = new URL(route.request().url());
      const asset = resolve(
        root,
        '.' + (url.pathname === '/' ? '/index.html' : decodeURIComponent(url.pathname)),
      );
      if (!asset.startsWith(resolve(root) + sep)) return route.abort();
      try {
        await route.fulfill({
          body: await readFile(asset),
          contentType: types[extname(asset)] ?? 'application/octet-stream',
        });
      } catch {
        await route.fulfill({ status: 404, body: 'Asset missing' });
      }
    });
  }
  await page.goto(address);
  await page.getByRole('heading', { name: 'Signal Studio', exact: true }).waitFor();
  await page.getByText('Workspace autosaved', { exact: true }).waitFor();
  assert.equal(await page.locator('[data-trace]').count(), 2);
  await checkSize('studio-desktop', 1440, 1000);
  await checkSize('studio-tablet', 800, 1024);
  await checkSize('studio-mobile', 390, 844);
  await checkSize('studio-phone', 360, 800);
  await page
    .getByRole('group', { name: 'Workspace tools' })
    .getByRole('button', { name: 'Signal library' })
    .click();
  assert.ok(await b('Add Sine signal').isVisible());
  await page
    .getByRole('group', { name: 'Workspace tools' })
    .getByRole('button', { name: 'Inspector' })
    .click();
  assert.ok(await page.getByLabel('Amplitude value', { exact: true }).isVisible());
  await page.setViewportSize({ width: 1440, height: 960 });
  await b('Add Sine signal').click();
  await page.getByLabel('Amplitude value', { exact: true }).fill('1.5');
  await page.getByLabel('Frequency value', { exact: true }).fill('2');
  for (const [op, v] of [
    ['add', 's2'],
    ['shift', '.25'],
    ['reverse', ''],
  ]) {
    await b('Operations').click();
    await page.getByLabel('Operation', { exact: true }).selectOption(op);
    if (op === 'add') await page.getByLabel('Second signal', { exact: true }).selectOption(v);
    if (op === 'shift') await page.getByLabel('Operation value', { exact: true }).fill(v);
    await b('Apply operation').click();
  }
  assert.equal(await page.locator('.rack-row').count(), 6);
  await b('Compare side by side').click();
  assert.equal(await page.locator('dialog .wf-panel').count(), 2);
  await page.keyboard.press('Escape');
  await b('Operation graph').click();
  assert.equal(await page.locator('.graph-list li').count(), 6);
  await b('Undo').click();
  assert.equal(await page.locator('.rack-row').count(), 5);
  await b('Redo').click();
  await b('Zoom in').click();
  await b('Reset plot view').click();
  await b('Axes').click();
  await page.getByLabel('Time minimum (s)').fill('-2');
  await page.getByLabel('Amplitude maximum').fill('2.5');
  await b('Apply window').click();
  const svg = page.locator('.wf-svg').first();
  await svg.focus();
  await page.keyboard.press('ArrowRight');
  assert.ok(await page.locator('.wf-tooltip').isVisible());
  await page.keyboard.press('Escape');
  await b('Save experiment').click();
  await page.getByLabel('Experiment name').fill('Browser reference');
  await page.getByRole('dialog').getByRole('button', { name: 'Save experiment', exact: true }).click();
  for (const [action, file] of [
    ['Experiment JSON', 'reference.json'],
    ['Waveform CSV', 'reference.csv'],
  ]) {
    await b('Export').click();
    const ev = page.waitForEvent('download');
    await b(action).click();
    await (await ev).saveAs(join(temp, file));
  }
  const config = JSON.parse(await readFile(join(temp, 'reference.json'), 'utf8'));
  assert.equal(config.nodes.length, 6);
  assert.equal(config.view.xMin, -2);
  assert.equal((await readFile(join(temp, 'reference.csv'), 'utf8')).trim().split('\r\n').length, 1026);
  await lessonNav.getByRole('button', { name: 'Experiments' }).click();
  await b('New experiment').click();
  await b('Create empty workspace').click();
  assert.equal(await page.locator('.rack-row').count(), 0);
  await b('Experiments').click();
  await b('Open').click();
  assert.equal(await page.locator('.rack-row').count(), 6);
  await page.reload();
  await page.getByText('Workspace autosaved', { exact: true }).waitFor();
  assert.equal(await page.locator('.rack-row').count(), 6);
  await b('More generators').click();
  await b('Add Sequence signal').click();
  await b('Edit sample values').click();
  await page.getByLabel('Sample values').fill('1, -2, 3, 0, 1');
  await b('Apply changes').click();
  assert.ok(await page.locator('[aria-label*="discrete-time stem plot"]').isVisible());
  await page.locator('input[type=file]').setInputFiles(join(temp, 'reference.json'));
  await page.waitForFunction(() => document.querySelectorAll('.rack-row').length === 6);
  await b('Learning lab').click();
  for (const lesson of lessons) {
    await page.locator('.mobile-course-select').evaluate((el, id) => {
      el.value = id;
      el.dispatchEvent(new Event('change', { bubbles: true }));
    }, lesson.id);
    await page.getByRole('heading', { name: lesson.title, exact: true }).waitFor();
    assert.ok((await page.locator('.lesson-stage svg').count()) > 0, lesson.id);
  }
  await page.setViewportSize({ width: 390, height: 844 });
  const courseSelect = page.getByRole('combobox', { name: 'Choose a lesson' });
  await courseSelect.selectOption('fundamentals');
  await page.getByLabel('Amplitude', { exact: true }).focus();
  await page.keyboard.press('ArrowRight');
  await b('0.25').click();
  await b('Mark complete').click();
  assert.ok(await page.getByText('Lesson completed', { exact: true }).isVisible());
  for (const id of ['convolution-ct', 'ctft', 'ztransform', 'dft']) {
    await courseSelect.selectOption(id);
    await page.waitForTimeout(50);
    assert.ok(
      await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1),
      'Mobile lesson overflow: ' + id,
    );
  }
  await courseSelect.selectOption('convolution-ct');
  await shot('lesson-mobile');
  await page.setViewportSize({ width: 1440, height: 960 });
  await shot('lesson-desktop');
  await b('Return to Studio').click();
  await b('Equations').click();
  assert.equal(await page.locator('.eq-card').count(), 6);
  await checkInstruments(page, temp, shot);
  await checkTransformationChain(page, shot);
  await checkConvolution(page, shot);
  await checkFourier(page, shot);
  await checkSampling(page, shot);
  await checkTeaching(page);
  assert.deepEqual(faults, []);
  console.log('PASS: share links, challenges, code export, theory links and presentation mode.');
  console.log('PASS: sampling predictions, Nyquist phase cancellation, measured spectra, reconstructed waveforms, Studio and lesson handoff, acquisition settings and mobile charts.');
  console.log('PASS: Fourier harmonic mixer, audio controls, Studio handoff, linked DFT bins, spectral comparisons, practice feedback, course credit and responsive charts.');
  console.log(
    'PASS: desktop, tablet and phone layout, six-node workflow, comparisons, axes, point inspection, history, persistence, JSON and CSV downloads, import, DT stems, all 20 lesson screens and saved progress. New instruments verified with real cursor clicks, graph traces, comparison metrics, analysis evidence, FFT exports, rendered spectrograms, sample imports, restore, and mobile layout. Shared chain navigation, prediction/retry, editing, lesson handoff and reconstruction verified.',
  );
  console.log('PASS: shared CT and DT convolution workbench, kernel reflection, pointer drag, signed predictions, source edits, lesson handoff and restored workspace.');
} finally {
  await browser.close();
  await rm(temp, { recursive: true, force: true });
}
