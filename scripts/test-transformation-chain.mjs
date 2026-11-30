import assert from 'node:assert/strict';
import { chainChoices } from '../src/lib/signal-engine/chain-choices.ts';

export async function checkTransformationChain(page, shot) {
  const button = (scope, name) => scope.getByRole('button', { name, exact: true });
  const region = (scope) => scope.getByRole('region', { name: 'Transformation chain', exact: true });
  const studio = page
    .locator('main.shell')
    .filter({ has: page.getByRole('heading', { name: 'Signal Studio', exact: true }) });
  const lesson = page.locator('.lesson-stage');
  const stage = (scope) =>
    region(scope).getByRole('combobox', { name: 'Choose chain stage', exact: true });
  const traces = (scope) => region(scope).locator('[data-trace]');
  const draft = async () => {
    await page.waitForTimeout(320);
    return await page.evaluate(() => JSON.parse(localStorage.getItem('signal-studio:v1:draft')));
  };
  const fits = async (scope) => {
    assert.ok(
      await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1),
      'page fits viewport',
    );
    const box = await region(scope).locator('.wf-svg').boundingBox();
    assert.ok(box && box.width >= 250, 'chain plot remains readable');
  };
  await button(studio, 'Continuous time').click();
  await button(studio, 'Chain').click();
  await button(studio, 'Open worked chain').click();
  assert.equal(await stage(studio).inputValue(), 's1');
  assert.equal(await traces(studio).count(), 1);
  await button(region(studio), 'Next chain stage').click();
  assert.equal(await stage(studio).inputValue(), 's2');
  assert.equal(await traces(studio).count(), 2);
  assert.equal(await studio.getByRole('combobox', { name: 'Chain output' }).inputValue(), 's3');
  const param = studio.getByRole('spinbutton', { name: 'Operation value', exact: true });
  await param.fill('0.75');
  await param.press('Tab');
  assert.match(
    await region(studio).getByRole('region', { name: 'Stage equations' }).innerText(),
    /0\.75/,
  );
  await button(region(studio), 'Next chain stage').click();
  assert.match(
    await region(studio).getByRole('region', { name: 'Stage equations' }).innerText(),
    /In source coordinates/,
  );
  const original = region(studio).getByRole('checkbox', { name: 'Overlay original source' });
  await original.check();
  assert.equal(await traces(studio).count(), 3);
  await original.uncheck();
  const graph = region(studio).locator('.wf-svg');
  await graph.focus();
  await graph.press('ArrowRight');
  const point = region(studio).locator('.tc-point-body');
  const signedCoordinate = async (el) =>
    Number((await el.innerText()).match(/\(([^)]+)\)/)[1].replaceAll('−', '-'));
  const outputAt = await signedCoordinate(point.locator('strong code'));
  const inputAt = await signedCoordinate(point.locator('li code').first());
  assert.ok(Math.abs(outputAt + inputAt) < 1e-6, 'reversal reads the reflected coordinate');
  await region(studio).getByLabel('Explain a point', { exact: true }).click();
  await fits(studio);
  const dismiss = page.getByRole('button', { name: 'Dismiss notification' });
  if (await dismiss.isVisible()) await dismiss.click();
  await shot('chain-studio-explore');
  await button(region(studio), 'Predict chain').click();
  assert.equal(await traces(studio).count(), 1);
  assert.equal(await studio.locator('.rack-equation,.readouts,.notebook').count(), 0);
  let exp = await draft();
  const choices = chainChoices(exp.nodes, 's3', exp.view);
  const radio = (i) =>
    region(studio).getByRole('radio', { name: 'Waveform ' + String.fromCharCode(65 + i) });
  const wrong = choices.findIndex((c) => !c.correct),
    right = choices.findIndex((c) => c.correct);
  await radio(wrong).check();
  await button(region(studio), 'Check prediction').click();
  assert.equal(await traces(studio).count(), 1);
  await button(region(studio), 'Retry prediction').click();
  await radio(right).check();
  await button(region(studio), 'Check prediction').click();
  assert.match(
    await region(studio).getByRole('status').filter({ hasText: 'Correct prediction' }).innerText(),
    /Correct prediction/,
  );
  assert.equal(await traces(studio).count(), 2);
  await button(region(studio), 'Previous chain stage').click();
  await button(region(studio), 'Predict value').click();
  const field = region(studio).getByRole('textbox', { name: 'Predicted value' });
  const question = await region(studio).locator('.tc-numeric strong').innerText();
  const time = Number(question.match(/\(([^)]+)\)/)[1].replaceAll('−', '-'));
  const expected = Math.max(0, 1 - 2 * Math.abs(time - 0.75));
  await field.fill(String(expected + 7));
  await field.press('Enter');
  assert.ok(await button(region(studio), 'Retry prediction').isVisible());
  await field.fill(String(expected));
  await field.press('Enter');
  assert.equal(await traces(studio).count(), 2);
  await param.fill('1');
  await param.press('Tab');
  assert.equal(await traces(studio).count(), 1);
  await button(region(studio), 'Reveal stage output').click();
  assert.equal(await traces(studio).count(), 2);
  await button(region(studio), 'Replay chain').click();
  assert.equal(await stage(studio).inputValue(), 's1');
  await button(region(studio), 'Next chain stage').click();
  assert.equal(await traces(studio).count(), 1);
  await page.waitForTimeout(400);
  await page.reload();
  await region(studio).waitFor();
  assert.equal(await stage(studio).inputValue(), 's2');
  assert.equal(await button(region(studio), 'Predict chain').getAttribute('aria-pressed'), 'true');
  assert.equal(await traces(studio).count(), 1);
  await button(region(studio), 'Explore chain').click();
  await studio.getByRole('combobox', { name: 'Chain output' }).selectOption('s1');
  assert.equal(await stage(studio).locator('option').count(), 1);
  await button(studio, 'Waveform').click();
  await button(studio, 'Operation graph').click();
  await button(studio, 'Step through selected chain').click();
  assert.equal(await stage(studio).inputValue(), 's1');

  await studio.getByRole('combobox', { name: 'Chain output' }).selectOption('s3');
  await stage(studio).selectOption('s2');
  await button(studio, 'Operations').click();
  await studio.getByRole('combobox', { name: 'Operation', exact: true }).selectOption('gain');
  await studio.getByRole('spinbutton', { name: 'Operation value' }).fill('2');
  await button(studio, 'Apply operation').click();
  assert.equal(await studio.getByRole('combobox', { name: 'Chain output' }).inputValue(), 's4');
  assert.equal(await stage(studio).inputValue(), 's4');
  const custom = await draft();
  assert.equal(custom.nodes.at(-1).expression.input, 's2');
  await page.setViewportSize({ width: 390, height: 844 });
  await button(page.getByRole('navigation', { name: 'Main navigation' }), 'Learning lab').click();
  const topic = page.getByRole('combobox', { name: 'Choose a lesson' });
  await topic.selectOption('transformations');
  const practice = lesson.getByRole('combobox', { name: 'Practice graph' });
  await practice.selectOption('studio');
  assert.equal(await stage(lesson).inputValue(), 's4');
  assert.equal(await lesson.getByRole('combobox', { name: 'Practice output' }).inputValue(), 's4');
  assert.equal(await lesson.getByRole('combobox', { name: 'Transformation preset' }).count(), 0);
  await lesson.getByRole('combobox', { name: 'Practice output' }).selectOption('s3');
  await stage(lesson).selectOption('s1');
  await button(page, 'Return to Studio').click();
  assert.equal(await stage(studio).inputValue(), 's4');
  assert.deepEqual((await draft()).view, custom.view);
  await button(page.getByRole('navigation', { name: 'Main navigation' }), 'Learning lab').click();
  await topic.selectOption('transformations');
  assert.equal(await stage(lesson).inputValue(), 's2');
  assert.equal(await traces(lesson).count(), 1);
  await fits(lesson);
  await shot('chain-lesson-phone');
  await lesson.getByRole('combobox', { name: 'Operation order' }).selectOption('reverse');
  await lesson.getByRole('combobox', { name: 'Transformation preset' }).selectOption('amplitude');
  await button(region(lesson), 'Reveal stage output').click();
  assert.equal(await traces(lesson).count(), 2);
  const gain = lesson.getByRole('slider', { name: 'Gain', exact: true });
  await gain.focus();
  await gain.press('ArrowRight');
  assert.equal(await traces(lesson).count(), 1);
  await lesson.getByRole('combobox', { name: 'Time domain' }).selectOption('dt');
  await lesson.getByRole('combobox', { name: 'Transformation preset' }).selectOption('resampling');
  await button(region(lesson), 'Next chain stage').click();
  assert.equal(await stage(lesson).inputValue(), 's3');
  assert.ok(await region(lesson).locator('[aria-label*="discrete-time stem plot"]').isVisible());
  await page.setViewportSize({ width: 800, height: 1024 });
  await fits(lesson);
  await page.setViewportSize({ width: 1440, height: 960 });
  await shot('chain-lesson-predict');
  await button(lesson, 'Open this experiment in Studio').click();
  assert.equal(await stage(studio).inputValue(), 's3');
  assert.equal(await studio.getByRole('combobox', { name: 'Chain output' }).inputValue(), 's3');
  assert.equal(await button(region(studio), 'Predict chain').getAttribute('aria-pressed'), 'true');
  assert.equal(await traces(studio).count(), 1);
  exp = await draft();
  assert.equal(exp.domain, 'dt');
  assert.equal(exp.nodes.at(-1).expression.op, 'expand');

  await button(page.getByRole('navigation', { name: 'Main navigation' }), 'Learning lab').click();
  await page.setViewportSize({ width: 360, height: 800 });
  await topic.selectOption('classification');
  await stage(lesson).selectOption('s4');
  assert.equal(await traces(lesson).count(), 2);
  assert.ok(await region(lesson).getByRole('navigation', { name: 'Dependency order' }).isVisible());
  await button(region(lesson), 'Reveal stage output').click();
  assert.equal(await traces(lesson).count(), 3);
  assert.match(
    await region(lesson).getByRole('region', { name: 'Stage equations' }).innerText(),
    /Left input/,
  );
  await fits(lesson);
  await button(page, 'Return to Studio').click();
  await page.setViewportSize({ width: 1440, height: 960 });
}
