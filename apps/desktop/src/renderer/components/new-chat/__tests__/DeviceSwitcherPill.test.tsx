// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key }) }));

import { DeviceSwitcherPill } from '../DeviceSwitcherPill';
import type { SelectableDevice } from '@/hooks/useControllableDevices';

afterEach(() => {
  cleanup();
});

const PEERS: SelectableDevice[] = [
  { deviceId: 'dev-1', name: 'cindy-dash-us-desktop-99be44', platform: 'linux', online: false },
  { deviceId: 'dev-2', name: 'dashflow', platform: 'darwin', online: false },
  { deviceId: 'dev-3', name: 'Dash Macbook Pro', platform: 'darwin', online: false },
  { deviceId: 'dev-4', name: 'Mac mini', platform: 'darwin', online: true },
  { deviceId: 'dev-5', name: 'Studio', platform: 'darwin', online: true },
];

describe('DeviceSwitcherPill', () => {
  it('renders local machine first, then online peers by recency/name, then offline peers disabled', () => {
    render(
      <DeviceSwitcherPill
        devices={PEERS}
        lastUsedAtByDeviceId={{
          'dev-3': 9000, // offline but recently used → top of offline group, never above online
          'dev-5': 5000, // online & most recently used → first peer
          'dev-4': 2000, // online & older → second peer
        }}
        value={null}
        onChange={vi.fn()}
        open
        onOpenChange={vi.fn()}
      />,
    );

    const options = screen.getAllByTestId('create-agent-device-option');
    expect(options.map((el) => el.textContent)).toEqual([
      'ccAgent.sidebar.machineSwitcher.localMachinenewChat.deviceSwitcher.localHint',
      'StudionewChat.deviceSwitcher.onlineHint',
      'Mac mininewChat.deviceSwitcher.onlineHint',
      'Dash Macbook PronewChat.deviceSwitcher.offlineHint',
      'cindy-dash-us-desktop-99be44newChat.deviceSwitcher.offlineHint',
      'dashflownewChat.deviceSwitcher.offlineHint',
    ]);
    expect((options[0] as HTMLButtonElement).disabled).toBe(false);
    expect((options[1] as HTMLButtonElement).disabled).toBe(false);
    expect((options[2] as HTMLButtonElement).disabled).toBe(false);
    expect((options[3] as HTMLButtonElement).disabled).toBe(true);
    expect((options[4] as HTMLButtonElement).disabled).toBe(true);
    expect((options[5] as HTMLButtonElement).disabled).toBe(true);
  });

  const official = 'a'.repeat(64);
  const handdrawn = 'dev-peach-pencil-' + official.slice(0, 47);
  it.each([
    [official, handdrawn, 'officialLocal', 'handdrawn'],
    [handdrawn, official, 'handdrawn', 'officialLocal'],
  ])('keeps each edition label attached to its destination from %s', (self, peer, localKey, peerKey) => {
    const onChange = vi.fn();
    const devices = [peer, 'b'.repeat(64)].map((deviceId) => ({
      deviceId, name: 'Same computer name', platform: 'win32', online: true,
    }));
    render(<DeviceSwitcherPill selfDeviceId={self} devices={devices} value={peer} compact
      onChange={onChange} open onOpenChange={vi.fn()} />);
    expect(screen.getByTestId('create-agent-device-pill').textContent).toBe('newChat.deviceSwitcher.' + peerKey);
    fireEvent.click(screen.getByRole('button', { name: new RegExp('^newChat.deviceSwitcher.' + peerKey) }));
    expect(onChange).toHaveBeenLastCalledWith(peer, 'Same computer name');
    fireEvent.click(screen.getByRole('button', { name: new RegExp('^newChat.deviceSwitcher.' + localKey) }));
    expect(onChange).toHaveBeenLastCalledWith(null, null);
    expect(screen.getByText('Same computer name')).toBeDefined();
  });

  it('keeps a missing edition visible so the user can explicitly switch or reconnect', () => {
    render(<DeviceSwitcherPill selfDeviceId={official} devices={[]} value={handdrawn}
      onChange={vi.fn()} open onOpenChange={vi.fn()} />);
    const rows = screen.getAllByTestId('create-agent-device-option') as HTMLButtonElement[];
    expect(rows[0].disabled).toBe(false);
    expect(rows[1].disabled).toBe(true);
    expect(rows[1].textContent).toContain('newChat.deviceSwitcher.handdrawn');
  });

  it('places newly online device ahead of offline peers without explicit recency data', () => {
    render(
      <DeviceSwitcherPill
        devices={PEERS}
        value={null}
        onChange={vi.fn()}
        open
        onOpenChange={vi.fn()}
      />,
    );

    const options = screen.getAllByTestId('create-agent-device-option');
    expect(options.map((el) => el.textContent)).toEqual([
      'ccAgent.sidebar.machineSwitcher.localMachinenewChat.deviceSwitcher.localHint',
      'Mac mininewChat.deviceSwitcher.onlineHint',
      'StudionewChat.deviceSwitcher.onlineHint',
      'cindy-dash-us-desktop-99be44newChat.deviceSwitcher.offlineHint',
      'Dash Macbook PronewChat.deviceSwitcher.offlineHint',
      'dashflownewChat.deviceSwitcher.offlineHint',
    ]);
  });

  it('selects an online peer and closes the popover on click', () => {
    const onChange = vi.fn();
    const onOpenChange = vi.fn();
    render(
      <DeviceSwitcherPill
        devices={PEERS}
        lastUsedAtByDeviceId={{ 'dev-4': 5000 }}
        value={null}
        onChange={onChange}
        open
        onOpenChange={onOpenChange}
      />,
    );

    const options = screen.getAllByTestId('create-agent-device-option');
    fireEvent.click(options[1]);
    expect(onChange).toHaveBeenCalledWith('dev-4', 'Mac mini');
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });

  it('renders nothing when no peer devices are available', () => {
    const { container } = render(
      <DeviceSwitcherPill
        devices={[]}
        value={null}
        onChange={vi.fn()}
        open={false}
        onOpenChange={vi.fn()}
      />,
    );
    expect(container.innerHTML).toBe('');
  });
});
