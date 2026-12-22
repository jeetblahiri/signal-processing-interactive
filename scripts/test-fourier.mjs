import assert from 'node:assert/strict';

export async function checkFourier(page, shot) {
  const b = (r, name) => r.getByRole('button', { name, exact: true });
  const lesson = page.locator('.lesson-stage');
  const nav = page.getByRole('navigation', { name: 'Main navigation' });
  const studio = page
    .locator('main.shell')
    .filter({ has: page.getByRole('heading', { name: 'Signal Studio', exact: true }) });
  const fits = async (scope) => {
    assert.ok(
      await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1),
      'page fits viewport',
    );
    const box = await scope.boundingBox();
    assert.ok(
      box &&
        box.width >= 245 &&
        box.x >= -1 &&
        box.x + box.width <= (await page.viewportSize()).width + 1,
      'activity fits viewport',
    );
  };
  async function chooseLesson(title) {
    const chooser = page.getByLabel('Choose a lesson', { exact: true });
    if (await chooser.isVisible()) {
      await chooser.selectOption({ label: title });
    } else {
      const group = page
        .locator('.module-list details')
        .filter({ has: page.locator('summary', { hasText: 'Fourier analysis' }) });
      // Set rather than toggle: saved progress may open the group at the same moment.
      await group.evaluate((el) => void (el.open = true));
      await b(group, title).click();
    }
    await page.getByRole('heading', { name: title, exact: true }).waitFor();
  }
  await b(nav, 'Learning lab').click();
  await chooseLesson('Fourier series synthesis');
  const mixer = lesson.getByRole('region', { name: 'Harmonic mixer' });
  await mixer.getByLabel('Mixer preset').selectOption('pair');
  await b(mixer, 'Select harmonic 2').click();
  const phase = mixer.getByRole('slider', { name: 'Harmonic phase' });
  const before = Number(await phase.inputValue());
  await phase.focus();
  await phase.press('ArrowRight');
  assert.notEqual(Number(await phase.inputValue()), before);
  await b(mixer, 'Solo harmonic').click();
  await b(mixer, 'Hear mix').click();
  await b(mixer, 'Stop').waitFor({ state: 'visible' });
  await b(mixer, 'Stop').click();
  await b(lesson, 'Practice').click();
  const practice = lesson.getByRole('region', { name: 'Fourier practice' });
  const worked = practice.getByRole('region', { name: 'Worked solution' });
  assert.equal(await worked.count(), 0);
  const answer = practice.getByRole('textbox', { name: 'Your prediction' });
  await answer.fill('6');
  await b(practice, 'Check answer').click();
  await worked.waitFor();
  assert.match(await practice.getByLabel('Practice progress').innerText(), /1 solved unaided/);
  assert.ok(
    await b(page, 'Mark complete').isEnabled(),
    'unaided solution counts towards lesson completion',
  );
  await b(practice, 'Next problem').click();
  await answer.fill('123');
  await b(practice, 'Check answer').click();
  assert.equal(await worked.count(), 0);
  await b(practice, 'Show hint').click();
  await b(practice, 'Reveal solution').click();
  await worked.waitFor();
  assert.match(await practice.getByLabel('Practice progress').innerText(), /1 solved unaided/);
  await b(lesson, 'Harmonic mixer').click();
  assert.equal(
    await b(mixer, 'Solo harmonic').getAttribute('aria-pressed'),
    'true',
    'switching activities keeps the mix',
  );
  await b(mixer, 'Solo harmonic').click();
  await page.setViewportSize({ width: 360, height: 800 });
  await fits(mixer);
  await shot('fourier-mixer-phone');
  await page.setViewportSize({ width: 1440, height: 960 });
  await shot('fourier-mixer-desktop');
  await b(mixer, 'Open mix in Studio').click();
  await page.waitForFunction(
    () => document.querySelector('main.shell:not([hidden]) h1')?.textContent === 'Signal Studio',
  );
  await page.waitForFunction(
    () => JSON.parse(localStorage.getItem('signal-studio:v1:draft') || 'null')?.title === 'Harmonic mix',
  );
  await b(studio, 'Frequency').click();
  await b(studio, 'Inspect a Fourier bin').click();
  const studioBin = studio.getByRole('region', { name: 'Fourier bin construction' });
  await b(studioBin, 'Finish bin sum').click();
  assert.match(await studioBin.innerText(), /Completed X\[/);
  const sk = Number(await studioBin.getAttribute('data-bin'));
  await studioBin.getByLabel('Fourier bin index').press('ArrowRight');
  assert.equal(Number(await studioBin.getAttribute('data-bin')), sk + 1);
  await b(studio, 'Practice Fourier analysis').click();
  assert.ok(
    await page.getByRole('heading', { name: 'DFT, FFT, and spectral leakage', exact: true }).isVisible(),
  );
  assert.ok(await practice.isVisible());
  await b(lesson, 'Explore bins').click();
  const graph = lesson.getByRole('slider', { name: 'Select a DFT bin on the spectrum' });
  await graph.focus();
  await graph.press('Home');
  await graph.press('ArrowRight');
  await b(lesson, 'Inspect a Fourier bin').click();
  const detail = lesson.getByRole('region', { name: 'Fourier bin construction' });
  assert.equal(await detail.getAttribute('data-bin'), '1');
  await b(detail, 'Reset bin sum').click();
  await b(detail, 'Next bin sample').click();
  assert.equal(await detail.getAttribute('data-count'), '1');
  await b(detail, 'Finish bin sum').click();
  assert.equal(await detail.getAttribute('data-count'), '32');
  await page.setViewportSize({ width: 800, height: 1024 });
  await fits(detail);
  await shot('fourier-bin-tablet');
  await chooseLesson('Continuous-time Fourier transform');
  await b(lesson, 'Compare pulse delays').click();
  const probe = lesson.getByRole('region', { name: 'Frequency probe' });
  const phaseChange = probe.locator('p').filter({ hasText: 'Phase change' });
  const radians = Number((await phaseChange.locator('b').innerText()).split(' ')[0].replace('−', '-'));
  assert.ok(Math.abs(radians + Math.PI / 2) < 0.025, 'delay rotates phase by about -π/2');
  await lesson.getByLabel('Frequency units', { exact: true }).selectOption('cycles');
  assert.match(await probe.innerText(), /0\.5 Hz/);
  const marker = lesson.getByRole('slider', { name: 'Select frequency on spectrum' });
  await marker.scrollIntoViewIfNeeded();
  await marker.press('ArrowRight');
  assert.ok(Number(await marker.getAttribute('aria-valuenow')) > 0.5);
  await b(lesson, 'Compare pulse widths').click();
  assert.match(await probe.innerText(), /0 Hz/);
  await b(lesson, 'Clear reference').click();
  assert.equal(await probe.getByRole('rowheader', { name: 'Reference' }).count(), 0);
  await b(lesson, 'Pin current signal').click();
  await b(lesson, 'Practice').click();
  await b(lesson, 'Explore spectrum').click();
  assert.equal(
    await probe.getByRole('rowheader', { name: 'Reference' }).count(),
    1,
    'pinned reference survives practice',
  );
  await chooseLesson('Discrete-time Fourier transform');
  await b(lesson, 'Compare two-tap sequences').click();
  assert.match(
    await probe
      .getByRole('row')
      .filter({ has: page.getByRole('rowheader', { name: 'Reference' }) })
      .innerText(),
    /Undefined/,
  );
  const original = Number(await lesson.getByRole('slider', { name: 'Probe frequency' }).inputValue());
  await b(probe, 'One period across').click();
  const shifted = Number(await lesson.getByRole('slider', { name: 'Probe frequency' }).inputValue());
  assert.ok(Math.abs(original - shifted - 2 * Math.PI) < 1e-9);
  await b(lesson, 'Compare a sample delay').click();
  assert.match(await phaseChange.innerText(), /−1\.5708/);
  const samples = lesson.getByRole('textbox', { name: 'Sequence values' });
  assert.match(await samples.inputValue(), /1, 1/);
  await samples.fill('1, 0, 1');
  await b(probe, 'DC').click();
  const row = probe.getByRole('row').filter({ has: page.getByRole('rowheader', { name: 'Current' }) });
  assert.match(await row.innerText(), /2/);
  await page.setViewportSize({ width: 360, height: 800 });
  await fits(probe);
  const mobilePlot = lesson.getByRole('slider', { name: 'Select frequency on spectrum' });
  await mobilePlot.scrollIntoViewIfNeeded();
  const rect = await mobilePlot.boundingBox();
  await mobilePlot.click({ position: { x: rect.width * 0.7, y: rect.height * 0.45 } });
  assert.ok(Number(await mobilePlot.getAttribute('aria-valuenow')) > 0);
  await shot('fourier-probe-phone');
  await b(lesson, 'Practice').click();
  await fits(practice);
  await page.setViewportSize({ width: 1440, height: 960 });
  await b(page, 'Return to Studio').click();
}
