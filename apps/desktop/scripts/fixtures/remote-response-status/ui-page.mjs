export default {
  name: 'remote-response-status', entry: './fixture.tsx',
  viewport: { width: 720, height: 320 },
  stubs: {
    'src/renderer/components/chat/GhostToolCard': 'export const GhostToolCard = () => null; export const MailCardEditor = () => null; export const CARD_EXPAND_TOGGLE_EVENT = "xdt-card-expand-toggle";',
    'src/renderer/voice-input/workletUrl': 'export const getVoiceInputWorkletUrl = () => "";',
  },
  real: 'RunningStatusBar, remoteResponsePendingStatus, theme and i18n',
  notCovered: 'Remote transport, host startup, complete session view and starting-store lifecycle',
  cases: {
    'handdrawn-writing': { about: 'Hand-drawn status changes and reduced motion', data: { ink: true }, viewport: { width: 320, height: 120 } },
    default: { about: 'Remote supplier before its first response', data: { remote: true } },
    preparing: { about: 'Remote startup does not display the previous turn metrics', data: { remote: true, preparing: true } },
    background: { about: 'Background tasks can still be stopped during remote preparation', data: { remote: true, preparing: true, background: true } },
    'running-clock': { about: 'Open a remote task four minutes into its turn', data: { remote: true, response: true, clock: 'sampled' } },
    'legacy-clock': { about: 'An old host supplies usage alone', data: { remote: true, response: true, clock: 'legacy' } },
    local: { about: 'Local supplier retains the original thinking label' },
    responding: { about: 'Remote thinking content restores the original label', data: { remote: true, response: true } },
  },
  async check(page, ui) {
    if (ui.data.ink) {
      const mark = page.locator('[data-running-status-label] .handdrawn-status-mark');
      await mark.locator('g').waitFor();
      await page.emulateMedia({ reducedMotion: 'no-preference' });
      await mark.evaluate(el => el.addEventListener('animationstart', event => {
        if (event.animationName === 'handdrawn-status-write') el.dataset.drew = el.dataset.phase;
      }));
      for (const [label, phase] of [['Generating...', 'writing'], ['Searching web...', 'searching'], ['Done', 'done']]) {
        await page.getByRole('button', { name: label, exact: true }).click();
        await page.locator(`.handdrawn-status-mark[data-phase="${phase}"][data-drew="${phase}"]`).waitFor();
        const lettering = page.locator('.handdrawn-status-text');
        const strokeCount = await lettering.locator('path, .handdrawn-status-letter').count();
        if (strokeCount < 1) throw new Error('Missing handwritten status label');
        if (phase === 'writing') {
          // Freeze the real CSS timelines mid-word so both themes show actual pen progress.
          const frame = await page.locator('[data-running-status-label]').evaluate(el => {
            const animations = el.getAnimations({ subtree: true });
            for (const animation of animations) {
              animation.pause();
              animation.currentTime = 640;
            }
            const strokes = [...el.querySelectorAll('.handdrawn-status-text path')];
            return strokes.map(path => parseFloat(getComputedStyle(path).strokeDashoffset));
          });
          if (ui.locale === 'zh-CN' && !(frame.some(value => value === 0) && frame.some(value => value === 1))) {
            throw new Error('Expected earlier glyph strokes in ink and later strokes still unwritten');
          }
          await ui.capture('mid-word');
        }
      }
      await page.emulateMedia({ reducedMotion: 'reduce' });
      await page.getByRole('button', { name: 'Generating...', exact: true }).click();
      await page.locator('.handdrawn-status-mark[data-phase="writing"]').waitFor();
      if (await page.locator('[data-running-status-label]').evaluate(el => el.getAnimations({ subtree: true }).length > 0)) {
        throw new Error('Reduced motion must show the completed strokes immediately');
      }
      await page.getByText(await ui.t('ccAgent.agentStatus.generating'), { exact: true }).waitFor();
      return;
    }
    if (!ui.data.background) await page.getByText(await ui.t(ui.data.remote && !ui.data.response
      ? 'ccAgent.agentStatus.waitingRemoteResponse' : 'ccAgent.agentStatus.thinking'), { exact: true }).waitFor();
    if (ui.data.preparing && !ui.data.background && await page.locator('[data-running-status-meta]').count()) {
      throw new Error('Preparation must not display stale runtime metrics');
    }
    if (ui.data.clock) {
      const meta = page.locator('[data-running-status-meta]');
      await meta.getByText(/85.9k/).waitFor();
      if (ui.data.clock === 'sampled') await meta.getByText(/^4m 1[2-9]s$/).waitFor();
      if (ui.data.clock === 'legacy' && /·|0s/.test(await meta.innerText())) throw new Error('Unexpected elapsed label');
    }
    if (ui.data.background) {
      await page.getByRole('button', { name: await ui.t('chat.backgroundActivity.stopAll'), exact: true }).click();
      await page.locator('[data-background-stopped="true"]').waitFor();
      if (await page.getByText('1,234', { exact: true }).count()) throw new Error('Preparation displayed stale tokens');
    }
  },
};
