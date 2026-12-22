import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';

/** Exercise the public instrument workflow after the base graph and lesson checks. */
export async function checkInstruments(page, temp, shot) {
  const b = (name) => page.getByRole('button', { name, exact: true });
  const example = async (title) => {
    await b('Examples').click();
    await b('Open ' + title).click();
  };
  async function fits(label) {
    assert.ok(
      await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1),
      label + ' overflows',
    );
  }
  await page.getByLabel('Search generators').fill('gabor');
  assert.equal(await page.locator('.generator').count(), 1);
  await b('Add Wave packet signal').click();
  await page.locator('.signal-reading summary').click();
  assert.match(await page.locator('.signal-reading').innerText(), /Gaussian/);
  await b('Clear generator search').click();
  await page.getByLabel('Generator family').selectOption('Pulses & windows');
  assert.ok(await b('Add Hamming window signal').isVisible());
  assert.equal(await b('Add Sine signal').count(), 0);
  await page.getByLabel('Generator family').selectOption('All families');

  await b('Examples').click();
  assert.equal(await page.locator('.example-card').count(), 11);
  await shot('examples-desktop');
  await b('Open Beating tones').click();
  await page.getByRole('region', { name: 'Cursor measurements' }).waitFor();
  assert.equal(await page.locator('[data-marker]').count(), 2);
  assert.equal(await page.getByLabel('Cursor A time (s)').inputValue(), '0');
  assert.equal(await page.getByLabel('Cursor B time (s)').inputValue(), '1');
  await page.getByLabel('Cursor B time (s)').fill('0.5');
  await page.getByLabel('Cursor B time (s)').press('Enter');
  assert.match(await page.locator('.instrument-results').innerText(), /0\.5 s/);
  await page.locator('.example-guide summary').click();
  assert.match(await page.locator('.example-guide p').innerText(), /envelope/);
  await page.locator('.wf-svg').click({ position: { x: 200, y: 100 } });
  assert.notEqual(await page.getByLabel('Cursor A time (s)').inputValue(), '0');
  await shot('measure-desktop');

  await b('Frequency').click();
  await page.getByLabel('Spectrum bin').focus();
  await page.getByLabel('Spectrum bin').press('Home');
  for (let i = 0; i < 20; i++) await page.getByLabel('Spectrum bin').press('ArrowRight');
  assert.match(await page.locator('.sf-output output').innerText(), /5 Hz/);
  await page.locator('.sf-peaks summary').click();
  await b('Probe bin 24 at 6 Hz').click();
  assert.match(await page.locator('.sf-output output').innerText(), /6 Hz/);
  const event = page.waitForEvent('download');
  await b('Export spectrum CSV').click();
  const target = join(temp, 'frequency.csv');
  await (await event).saveAs(target);
  const spectrum = (await readFile(target, 'utf8')).trim().split(/\r?\n/);
  assert.match(spectrum[0], /frequency_Hz/);
  assert.equal(spectrum.length, 130);
  for (const bin of [20, 24]) assert.ok(Math.abs(Number(spectrum[bin + 1].split(',')[2]) - 0.5) < 1e-10);
  await page.locator('.record-window summary').click();
  await page.getByLabel('Start time (s)', { exact: true }).fill('5');
  await b('Apply time window').click();
  assert.ok(await page.locator('.record-window [role=alert]').isVisible());
  await page.getByLabel('Start time (s)', { exact: true }).fill('2');
  await b('Apply time window').click();
  assert.match(await page.locator('.sf-record').innerText(), /2, 4/);
  await b('Undo').click();
  assert.match(await page.locator('.sf-record').innerText(), /0, 4/);
  await example('Track a chirp');
  const map = page.getByRole('img', { name: 'Time-frequency amplitude heatmap' });
  await map.waitFor();
  const colors = await map.evaluate((el) => {
    const rgba = el.getContext('2d').getImageData(0, 0, el.width, el.height).data;
    const seen = new Set();
    for (let i = 0; i < rgba.length; i += 4)
      seen.add((rgba[i] << 16) | (rgba[i + 1] << 8) | rgba[i + 2]);
    return seen.size;
  });
  assert.ok(colors > 8, 'Heatmap has measurable spectral structure');
  const slider = page.getByLabel('Spectrogram frame', { exact: true });
  const before = await slider.inputValue();
  await slider.press('End');
  assert.notEqual(await slider.inputValue(), before);
  await page.getByRole('combobox', { name: 'Frame length', exact: true }).selectOption('32');
  await shot('spectrogram-desktop');
  await page.waitForTimeout(600);
  await page.reload();
  await page.getByRole('region', { name: 'Frequency analysis' }).waitFor();
  assert.equal(
    await page.getByRole('combobox', { name: 'Frame length', exact: true }).inputValue(),
    '32',
  );
  await page.setViewportSize({ width: 360, height: 800 });
  await fits('Spectrogram at 360px');
  await shot('spectrogram-mobile');

  await example('Trace an echo');
  assert.match(await page.locator('.st-result').innerText(), /0\.5/);
  assert.equal(await page.getByLabel('Sample index n', { exact: true }).inputValue(), '5');
  await page.getByRole('button', { name: 'Inspect Input pulse at 1', exact: true }).click();
  assert.equal(await page.getByLabel('Sample index n', { exact: true }).inputValue(), '1');
  assert.match(await page.locator('.st-result').innerText(), /Input pulse/);
  assert.equal(await page.locator('[data-marker="Trace"]').getAttribute('aria-label'), 'Trace at 1');
  await fits('Trace at 360px');
  await b('Analysis').click();
  assert.match(
    await page.getByRole('region', { name: 'Analysis evidence' }).innerText(),
    /13 integer samples/,
  );
  await fits('Analysis evidence at 360px');

  await page.setViewportSize({ width: 1440, height: 960 });
  await example('Average a noisy sequence');
  // The index field follows the opened example one render later.
  await page.waitForFunction(() =>
    [...document.querySelectorAll('.st-top input')].some((input) => input.value === '4'),
  );
  assert.equal(await page.getByLabel('Sample index n', { exact: true }).inputValue(), '4');
  assert.equal(await page.locator('.st-steps table tbody tr').count(), 5);
  await shot('trace-desktop');
  await b('Compare side by side').click();
  assert.ok(await page.getByRole('region', { name: 'Trace difference' }).isVisible());
  await page.getByRole('combobox', { name: 'First trace', exact: true }).selectOption('s1');
  await page.getByRole('combobox', { name: 'Second trace', exact: true }).selectOption('s1');
  assert.equal(await page.locator('.comparison-metrics dd').first().innerText(), '0');
  await b('Close dialog').click();

  await b('Import samples').click();
  await page.getByLabel('CSV data', { exact: true }).fill('n,values\n-1,1\n1,2');
  assert.ok(await b('Add sequence').isDisabled());
  await page.getByLabel('CSV file', { exact: true }).setInputFiles({
    name: 'readings.csv',
    mimeType: 'text/csv',
    buffer: Buffer.from('n,left,right\n-1,0,-3\n0,1,2\n1,2,4'),
  });
  await page.getByRole('combobox', { name: 'Amplitude column', exact: true }).selectOption('1');
  await page.getByLabel('Signal name', { exact: true }).fill('My sensor');
  assert.match(
    await page.getByRole('region', { name: 'Sample preview' }).innerText(),
    /Indices -1 to 1/,
  );
  await b('Add sequence').click();
  assert.match(await page.locator('.inspected').innerText(), /My sensor/);
  await b('Samples').click();
  assert.match(await page.locator('.notebook tbody').innerText(), /-3/);
  await b('Undo').click();
  assert.equal(await page.locator('.rack-row').count(), 3);
  await b('Redo').click();
  assert.equal(await page.locator('.rack-row').count(), 4);
}
