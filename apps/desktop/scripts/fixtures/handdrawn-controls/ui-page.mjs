import assert from 'node:assert/strict';

export default {
  name: 'handdrawn-controls',
  entry: './fixture.tsx',
  viewport: { width: 720, height: 320 },
  real: 'Production Switch, settings Slider and MessageNavRail with bundled theme artwork',
  notCovered: 'Desktop installation and full chat scrolling',
  cases: { default: { about: 'Peach light and dark controls with keyboard input' } },
  async check(page, ui) {
    const theme = ui.theme === 'dark'
      ? '4b7d8f5592caeec44acbf155adabade0-local'
      : 'd92864b9fa92b515766d7a49ef9844d2-local';
    await page.evaluate(id => { document.documentElement.dataset.theme = id; }, theme);
    const toggle = page.getByRole('switch');
    const peach = toggle.locator('.cindy-switch-thumb');
    const art = await peach.evaluate(el => getComputedStyle(el, '::after').backgroundImage);
    assert.notEqual(art, 'none');
    await page.evaluate(async url => {
      const image = new Image();
      image.src = url;
      await image.decode();
    }, art.slice(5, -2));
    await ui.capture('off');
    const start = await peach.boundingBox();
    await toggle.press('Space');
    assert.equal(await toggle.getAttribute('aria-checked'), 'true');
    assert.ok((await peach.boundingBox()).x > start.x);

    const slider = page.getByRole('slider');
    await slider.press('ArrowRight');
    assert.equal(await slider.getAttribute('aria-valuenow'), '51');
    assert.equal(await slider.evaluate(el => getComputedStyle(el).borderTopStyle), 'solid');
    const tick = page.locator('[data-message-nav-index="1"]');
    await tick.press('Enter');
    assert.equal(await tick.getAttribute('aria-current'), 'true');
    assert.notEqual(await tick.locator('span').first().evaluate(el => getComputedStyle(el).maskImage), 'none');
    await ui.capture('selected');
  },
};
