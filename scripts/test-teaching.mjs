import assert from 'node:assert/strict';

/** Share links, challenges, code export, theory links and presentation mode in a real browser. */
export async function checkTeaching(page) {
  const b = (name) => page.getByRole('button', { name, exact: true });
  const linkIn = async (label) => {
    const field = page.getByRole('textbox', { name: label, exact: true });
    await page.waitForFunction(() =>
      [...document.querySelectorAll('dialog input')].some((i) => i.value.includes('#share=')),
    );
    return (await field.inputValue()).replace(/^[^#]*/, '');
  };
  const open = (hash) => page.evaluate((h) => void (location.hash = h), hash);
  const nav = page.getByRole('navigation', { name: 'Main navigation' });
  await page.setViewportSize({ width: 1440, height: 960 });
  await nav.getByRole('button', { name: 'Studio', exact: true }).click();

  await b('Examples').click();
  await b('Open Beating tones').click();
  await b('Code & Math').click();
  assert.match(await page.locator('.code-math-listing').innerText(), /import numpy as np/);
  await b('Share').click();
  await b('Create challenge link').click();
  const challenge = await linkIn('Challenge link');
  await b('Close dialog').click();
  await open(challenge);
  await page.getByRole('region', { name: 'Challenge', exact: true }).waitFor();
  assert.ok(await b('Code & Math').isDisabled());
  assert.ok(await page.locator('.locked-params').getByText('Hidden').first().isVisible());
  await b('Show the answer').click();
  await b('Yes, end the challenge and show it').click();
  await page.getByRole('region', { name: 'Challenge result' }).waitFor();

  await page.keyboard.press('Alt+p');
  const bar = page.locator('.presentation-title');
  await bar.waitFor();
  assert.ok(!(await page.locator('.app-bar').isVisible()));
  const first = await bar.innerText();
  await page.keyboard.press('ArrowDown');
  assert.notEqual(await bar.innerText(), first);
  await page.keyboard.press('Escape');

  await nav.getByRole('button', { name: 'Learning lab', exact: true }).click();
  // The lesson menu replaces the course navigator on phones.
  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByLabel('Choose a lesson').selectOption('dft');
  await b('Present').click();
  await page.locator('.slide-title').waitFor();
  for (const width of [1920, 1024]) {
    await page.setViewportSize({ width, height: 768 });
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
  }
  await page.setViewportSize({ width: 1440, height: 960 });
  await page.keyboard.press('Escape');
  await b('Experiment in Studio').click();
  await b('Back to the lesson').click();
  assert.equal(await page.getByLabel('Choose a lesson').inputValue(), 'dft');
}
