import assert from 'node:assert/strict';

export async function checkConvolution(page, shot) {
  const button = (root, name) => root.getByRole('button', { name, exact: true });
  const studio = page
    .locator('main.shell')
    .filter({ has: page.getByRole('heading', { name: 'Signal Studio', exact: true }) });
  const lesson = page.locator('.lesson-stage');
  const bench = (scope) => scope.getByRole('region', { name: 'Convolution workbench' });
  const calculation = (b) => b.getByRole('region', { name: 'Convolution calculation' });
  const position = async (b) => Number(await b.getAttribute('data-position'));
  const checkLayout = async (b) => {
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
    for (const figure of await b.getByRole('figure').all()) {
      const box = await figure.boundingBox();
      assert.ok(box && box.width >= 240, 'plot width ' + box?.width);
    }
  };
  const draft = async () => {
    await page.waitForTimeout(330);
    return page.evaluate(() => JSON.parse(localStorage.getItem('signal-studio:v1:draft')));
  };
  const openLesson = async (id) => {
    await button(page.getByRole('navigation', { name: 'Main navigation' }), 'Learning lab').click();
    const group = page.locator('.module-list details').filter({ hasText: 'Systems and convolution' });
    // Set rather than toggle: saved progress may open the group at the same moment.
    await group.evaluate((el) => void (el.open = true));
    await button(
      group,
      id === 'convolution-ct' ? 'Continuous-time convolution' : 'Discrete-time convolution',
    ).click();
  };
  await button(studio, 'Continuous time').click();
  const before = await draft();
  await button(studio, 'Convolution').click();
  const lab = bench(studio);
  assert.equal(await lab.getByRole('figure').count(), 3);
  assert.equal((await draft()).nodes.length, before.nodes.length, 'opening monitor preserves the rack');
  await button(studio, 'Open worked experiment').click();
  assert.match(await calculation(lab).innerText(), /0\.25/);
  await button(lab, 'Original kernel').click();
  assert.equal(await lab.getByRole('figure').count(), 1);
  await button(lab, 'Flip at zero').click();
  assert.equal(await lab.getAttribute('data-orientation'), 'flipped');
  await button(lab, 'Flip & slide').click();
  const exact = lab.getByRole('textbox', { name: 'Exact output position' });
  await exact.fill('0.475');
  await exact.press('Enter');
  assert.equal(await position(lab), 0.475);
  assert.match(await calculation(lab).innerText(), /0\.2125/);
  await exact.fill('0.5');
  await exact.press('Enter');
  await button(lab, 'Predict').click();
  assert.equal(await calculation(lab).count(), 0);
  const answer = lab.getByRole('textbox', { name: 'Predicted output' });
  await answer.fill('12');
  await button(lab, 'Check prediction').click();
  assert.match(await lab.getByRole('status').innerText(), /Try again/);
  assert.equal(await calculation(lab).count(), 0);
  await answer.fill('0.25');
  await button(lab, 'Check prediction').click();
  assert.match(
    await calculation(lab).innerText(),
    /Negative area[\s\S]*-0.25|Negative area[\s\S]*−0.25/,
  );
  const svg = lab.getByRole('slider', { name: 'Slide flipped kernel' });
  await svg.scrollIntoViewIfNeeded();
  const area = await svg.boundingBox();
  const x = area.x + area.width / 2,
    y = area.y + area.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + area.width * 0.08, y, { steps: 4 });
  await page.mouse.up();
  assert.ok((await position(lab)) > 0.5, 'pointer drag moved the actual output time');
  assert.equal(await calculation(lab).count(), 0);
  const t = await position(lab);
  await svg.focus();
  await svg.press('ArrowLeft');
  assert.ok((await position(lab)) < t);
  await button(lab, 'Show calculation').click();
  await lab.getByText('Inspect a product term', { exact: true }).click();
  assert.ok(await lab.getByRole('slider', { name: 'Product term' }).isVisible());
  await button(lab, 'Explore').click();
  await button(lab, 'Reset').click();
  await button(lab, 'Play').click();
  await page.waitForFunction(
    () => Number(document.querySelector('main .cv-workbench')?.getAttribute('data-position')) > -4,
  );
  await button(lab, 'Pause').click();
  await button(lab, 'Next').click();
  const nodeCount = (await draft()).nodes.length;
  await button(studio, 'Edit inputs').click();
  const form = studio.getByRole('form', { name: 'Convolution setup' });
  await form.getByLabel('Record start (s)').fill('-1');
  await form.getByLabel('Midpoint cells').fill('60');
  await button(form, 'Apply changes').click();
  let saved = await draft();
  assert.equal(saved.nodes.length, nodeCount);
  assert.deepEqual(saved.nodes.at(-1).expression.window, { min: -1, max: 2, cells: 60 });
  await button(studio, 'Use rack signals').click();
  await form.getByLabel('Input x', { exact: true }).selectOption('s1');
  await form.getByLabel('Kernel h', { exact: true }).selectOption('s1');
  await button(form, 'Add convolution').click();
  assert.equal((await draft()).nodes.length, nodeCount + 1);
  await studio.getByLabel('Convolution output', { exact: true }).selectOption(saved.selected);
  await page.setViewportSize({ width: 800, height: 1024 });
  await checkLayout(lab);
  await page.setViewportSize({ width: 360, height: 800 });
  await checkLayout(lab);
  await page.setViewportSize({ width: 1440, height: 960 });

  await openLesson('convolution-dt');
  const course = bench(lesson);
  assert.equal(await course.getAttribute('data-mode'), 'predict');
  const index = course.getByRole('textbox', { name: 'Exact output position' });
  await index.fill('1.1');
  await index.press('Enter');
  assert.equal(await position(course), 0);
  assert.ok(await course.getByRole('alert').isVisible());
  await index.fill('0');
  await index.press('Enter');
  assert.equal(await calculation(course).count(), 0);
  await course.getByRole('textbox', { name: 'Predicted output' }).fill('1.5');
  await button(course, 'Check prediction').click();
  assert.match(await calculation(course).innerText(), /1\.5/);
  await button(course, 'Next').click();
  assert.equal(await position(course), 1);
  assert.equal(await calculation(course).count(), 0);
  await course.getByRole('textbox', { name: 'Predicted output' }).fill('-2');
  await button(course, 'Check prediction').click();
  assert.match(await calculation(course).innerText(), /[-−]2/);
  await lesson.getByLabel('Input x samples', { exact: true }).fill('1, 4, -1');
  assert.equal(
    await calculation(course).count(),
    0,
    'editing an operand invalidates the checked answer',
  );
  await course.getByRole('textbox', { name: 'Predicted output' }).fill('-3');
  await button(course, 'Check prediction').click();
  assert.match(await calculation(course).innerText(), /[-−]3/);
  await page.setViewportSize({ width: 390, height: 844 });
  await checkLayout(course);
  await shot('convolution-lesson-mobile');
  await button(course, 'Flip at zero').click();
  await button(lesson, 'Open this convolution in Studio').click();
  assert.equal(await position(lab), 1);
  assert.equal(await lab.getAttribute('data-mode'), 'predict');
  assert.equal(await lab.getAttribute('data-orientation'), 'flipped');
  assert.equal(await calculation(lab).count(), 0);
  saved = await draft();
  assert.equal(saved.domain, 'dt');
  assert.equal(saved.nodes.at(-1).expression.op, 'convolve');
  assert.deepEqual(saved.nodes[0].expression.params.values, [1, 4, -1]);
  await page.reload();
  await lab.waitFor();
  assert.equal(await lab.getAttribute('data-orientation'), 'flipped');
  assert.equal(await position(lab), 1);
  assert.equal(await lab.getAttribute('data-mode'), 'predict');
  assert.equal(await calculation(lab).count(), 0);
  await page.setViewportSize({ width: 1440, height: 960 });
  await openLesson('convolution-ct');
  assert.equal(await position(course), 0.5);
  await course.getByRole('textbox', { name: 'Predicted output' }).fill('0.25');
  await button(course, 'Check prediction').click();
  assert.match(await calculation(course).innerText(), /0\.25/);
  await button(lesson, 'Open this convolution in Studio').click();
  await button(lab, 'Explore').click();
  assert.match(await calculation(lab).innerText(), /0\.25/);
  await lab.scrollIntoViewIfNeeded();
  await shot('convolution-studio-desktop');
}
