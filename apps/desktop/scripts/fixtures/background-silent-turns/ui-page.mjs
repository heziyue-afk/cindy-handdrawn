import assert from 'node:assert/strict';
import focus from '../message-focus/ui-page.mjs';

export default {
  name: 'background-silent-turns',
  entry: './fixture.tsx',
  viewport: { width: 1060, height: 690 },
  stubs: focus.stubs,
  real: 'Desktop MessageStream, companion settings switch, source strip, assistant bubble and work group',
  notCovered: 'Uses isolated fixture messages without a live agent account',
  cases: { default: { about: 'Hide the silent turn by default and show it again for diagnosis' } },
  async check(page, ui) {
    const row = id => page.locator(`[data-message-client-id="${id}"]`);
    const toggle = page.locator('[data-setting-id="general.hideBackgroundSilentTurns"][role="switch"]');
    await row('normal-reply').waitFor();
    assert.equal(await toggle.getAttribute('aria-checked'), 'true');
    assert.equal(await row('routine-handoff').count(), 0);
    assert.equal(await row('archive').count(), 0);
    assert.equal(await row('question').count(), 1);
    await ui.capture('default-hidden');
    await toggle.click();
    await row('archive').waitFor();
    assert.equal(await row('routine-handoff').count(), 1);
    await row('question').scrollIntoViewIfNeeded();
    await ui.capture('diagnostic-shown');
    await toggle.click();
    await row('archive').waitFor({ state: 'detached' });
    assert.equal(await row('normal-reply').count(), 1);
  },
};
