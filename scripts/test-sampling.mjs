import assert from 'node:assert/strict';

export async function checkSampling(page, shot) {
  const button = (root, name) => root.getByRole('button', { name, exact: true });
  const workbench = (root) => root.getByRole('region', { name: 'Sampling workbench' });
  const result = (lab) => lab.getByRole('region', { name: 'Sampling result' });
  const studio = page
    .locator('main.shell')
    .filter({ has: page.getByRole('heading', { name: 'Signal Studio', exact: true }) });
  const lesson = page.locator('.lesson-stage');
  const course = page.locator('main.course-shell');
  const lab = workbench(lesson);
  const monitor = workbench(studio);
  const check = async (bench, answer) => {
    if (answer === 'none') await button(bench, 'No spectral line').click();
    else await bench.getByLabel('Predicted frequency', { exact: true }).fill(answer);
    await button(bench, 'Check prediction').click();
  };
  const hidden = async (bench) => {
    assert.equal(await result(bench).count(), 0);
    assert.equal(await bench.getByText('Measured sample spectrum', { exact: true }).count(), 0);
    await bench.getByText('Sampler input', { exact: true }).waitFor();
  };
  const peak = (bench) => result(bench).locator('.sw-results-summary > div').first().locator('strong');
  const rms = async (bench) => Number(await result(bench).locator('.sw-comparison strong').innerText());
  const save = async () => {
    // The label can still describe the previous save until the autosave delay has passed.
    await page.waitForTimeout(450);
    await page.getByText('Workspace autosaved', { exact: true }).waitFor();
    return page.evaluate(() => JSON.parse(localStorage.getItem('signal-studio:v1:draft')));
  };
  const fits = async (bench) => {
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
    for (const plot of await bench.locator('figure').all()) {
      const box = await plot.boundingBox();
      assert.ok(
        box && box.width > 245 && box.x >= -1 && box.x + box.width <= page.viewportSize().width + 1,
      );
    }
  };
  const preset = (bench, name) => bench.getByLabel('Sampling preset').selectOption(name);
  const before = await save();
  await button(page.getByRole('navigation', { name: 'Main navigation' }), 'Learning lab').click();
  const group = page
    .locator('.module-list details')
    .filter({ has: page.locator('summary', { hasText: 'Sampling and modulation' }) });
  // Set rather than toggle: saved progress may open the group at the same moment.
  await group.evaluate((el) => void (el.open = true));
  await button(group, 'Sampling and reconstruction').click();
  await hidden(lab);
  assert.equal(await lab.getAttribute('data-rate'), '8');
  await check(lab, '');
  await hidden(lab);
  await check(lab, '2');
  await hidden(lab);
  assert.match(await lab.getByRole('status').innerText(), /try again/i);
  await button(lab, 'Show hint').click();
  await check(lab, '1');
  assert.equal(await peak(lab).innerText(), '1 Hz');
  const underError = await rms(lab);
  assert.ok(underError > 0.5);
  const probe = lab.getByRole('slider', { name: 'Probe the measured spectrum' });
  assert.equal(await probe.getAttribute('aria-valuenow'), '1');
  await probe.press('ArrowRight');
  assert.equal(await probe.getAttribute('aria-valuenow'), '2');
  assert.equal(
    await button(course, 'Mark complete').isEnabled(),
    false,
    'an assisted retry gives feedback without passing the lesson',
  );
  await button(lab, 'Next challenge').click();
  await hidden(lab);
  assert.equal(await lab.getAttribute('data-rate'), '16');
  await check(lab, '7');
  assert.equal(await peak(lab).innerText(), '7 Hz');
  assert.ok((await rms(lab)) < underError);
  assert.equal(await button(course, 'Mark complete').isEnabled(), true);
  await lab.getByText('Inspect one sinc contribution', { exact: true }).click();
  await lab.getByLabel('Contribution sample index').press('ArrowRight');
  await lab.getByText('Selected sinc contribution', { exact: true }).waitFor();
  await lab.getByLabel('Show error waveform').check();
  await lab.getByText('Reconstruction error', { exact: true }).waitFor();
  await shot('sampling-lesson-checked');
  await preset(lab, 'quadrature');
  await hidden(lab);
  await check(lab, '0');
  await hidden(lab);
  await check(lab, 'none');
  assert.match(await peak(lab).innerText(), /No spectral line/i);
  await preset(lab, 'dc');
  await check(lab, '0');
  assert.equal(await peak(lab).innerText(), '0 Hz');

  await button(lab, 'Explore').click();
  await preset(lab, 'above');
  const period = lab.getByLabel('Sampling period', { exact: true });
  await period.fill('0.125');
  await period.press('Enter');
  assert.equal(await lab.getAttribute('data-rate'), '8');
  await lab.getByText('Signal and record settings', { exact: true }).click();
  const exactRate = lab.getByLabel('Exact sampling rate');
  await exactRate.fill('10.5');
  await exactRate.press('Enter');
  assert.equal(await lab.getAttribute('data-rate'), '10.5');
  assert.ok(Math.abs(Number(await period.inputValue()) - 1 / 10.5) < 1e-8);
  await lab.getByLabel('Observation duration').press('ArrowRight');
  await lab.getByLabel('Reconstruction method').selectOption('linear');
  const linearError = await rms(lab);
  await lab.getByLabel('Reconstruction method').selectOption('hold');
  assert.notEqual(await rms(lab), linearError);
  await button(lesson, 'Open this sampling experiment in Studio').click();
  await result(monitor).waitFor();
  const transferred = await save();
  assert.deepEqual(transferred.nodes, before.nodes);
  assert.equal(transferred.title, before.title);
  assert.equal(transferred.instruments.sampling.duration, 1.25);
  assert.equal(transferred.instruments.sampling.rate, 10.5);
  assert.equal(transferred.instruments.sampling.method, 'hold');
  await page.reload();
  await result(monitor).waitFor();
  assert.equal(await monitor.getByLabel('Reconstruction method').inputValue(), 'hold');
  assert.equal(await monitor.getAttribute('data-rate'), '10.5');

  await studio.locator('.rack-select').first().click();
  await button(studio, 'Add Two-tone signal').click();
  assert.equal(await monitor.getAttribute('data-source'), 'signal:' + (await save()).selected);
  assert.match(await result(monitor).innerText(), /Strongest measured bin/);
  await button(monitor, 'Predict').click();
  await hidden(monitor);
  const activeSource = await monitor.getAttribute('data-source');
  await button(studio, 'Open sampling lesson').click();
  assert.equal(await lab.getAttribute('data-source'), activeSource);
  await hidden(lab);
  await button(lab, 'Reveal result').click();
  await page.setViewportSize({ width: 360, height: 800 });
  await fits(lab);
  await shot('sampling-lesson-phone');
  await preset(lab, 'under');
  await hidden(lab);
  await button(course, 'Return to Studio').click();
  assert.equal(await monitor.getAttribute('data-source'), activeSource);
  assert.equal(await monitor.getAttribute('data-rate'), '10.5');
  await button(monitor, 'Explore').click();
  await fits(monitor);
  await shot('sampling-studio-phone');
  await page.setViewportSize({ width: 1440, height: 960 });
  await button(studio, 'Discrete time').click();
  await button(studio, 'Sampling').click();
  assert.equal(await button(studio, 'Continuous time').getAttribute('aria-pressed'), 'true');
  assert.equal(await monitor.getAttribute('data-source'), activeSource);
}
