// @vitest-environment jsdom
import { act, cleanup, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, expect, it, vi } from 'vitest';
import type { SelfHostedRelayState } from '../../../../shared/selfHostedRelay';
import { RemoteIdentityRecoveryNotice } from '../RemoteIdentityRecoveryNotice';
import { _resetRemoteConnectionV2ForTests } from '../useRemoteConnectionV2';

vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key }) }));

afterEach(() => {
  cleanup();
  _resetRemoteConnectionV2ForTests();
  vi.unstubAllGlobals();
});

it('shares the removed-device diagnosis across partner and task views and clears it after rejoin', async () => {
  const command = vi.fn().mockResolvedValue({
    state: { agentNetRemoved: true, agentNetEnabled: false },
  });
  let onChanged!: (state: Partial<SelfHostedRelayState>) => void;
  vi.stubGlobal('electronAPI', { selfHostedRelay: {
    command,
    onChanged: (callback: typeof onChanged) => { onChanged = callback; return () => {}; },
  } });
  render(<MemoryRouter>
    <main><RemoteIdentityRecoveryNotice /></main>
    <aside>Host A · Host B<RemoteIdentityRecoveryNotice /></aside>
  </MemoryRouter>);

  expect(await screen.findAllByText('settings.remoteControl.v2.removedOff')).toHaveLength(2);
  expect(screen.getByText('Host A · Host B')).toBeTruthy();
  for (const link of screen.getAllByRole('link')) {
    expect(link.getAttribute('href')).toBe('/settings?tab=remote-control');
  }
  act(() => onChanged({ agentNetRemoved: false, agentNetEnabled: true }));
  expect(screen.queryAllByRole('link')).toHaveLength(0);
  expect(command.mock.calls).toEqual([[{ type: 'state' }]]);
});

it('leaves ordinary connection failures alone when Agent-Net was intentionally disabled', async () => {
  const command = vi.fn().mockResolvedValue({ state: { agentNetEnabled: false, agentNetRemoved: false } });
  vi.stubGlobal('electronAPI', { selfHostedRelay: { command, onChanged: () => () => {} } });
  await act(async () => { render(<MemoryRouter><RemoteIdentityRecoveryNotice /></MemoryRouter>); });
  expect(screen.queryByRole('link')).toBeNull();
  expect(command.mock.calls).toEqual([[{ type: 'state' }]]);
});
