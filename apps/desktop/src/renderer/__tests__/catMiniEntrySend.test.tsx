// @vitest-environment jsdom
import { act, fireEvent, screen, waitFor } from '@testing-library/react';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import type { MiniBridge, MiniTask, MiniView } from '../../shared/catMini';

// The WebGL cat is irrelevant to sending; keep the UI under test light.
vi.mock('../features/cc-agent/CindyCatSdfPet', () => ({
  CindyCatSdfPet: () => <span data-testid="cat" />,
}));
vi.mock('../cat-mini-voice', () => ({ beginVoiceNote: vi.fn() }));

const REMOTE_KEY = JSON.stringify(['dev-home', 's-remote']);
const row = (over: Partial<MiniTask>): MiniTask => ({
  sessionId: REMOTE_KEY,
  id: 's-remote',
  deviceId: 'dev-home',
  current: true,
  companion: '能工智人',
  rowStatus: 'idle',
  cat: 'idle',
  local: false,
  title: '能工智人',
  compactDetail: '',
  lastActivityAt: 0,
  phase: 'idle',
  ...over,
});
const view: MiniView = { owner: 7, available: true, petX: 190, tasks: [row({})] };

const send = vi.fn<MiniBridge['send']>(async (_owner, id) => id ?? '');
const blurListeners = new Set<() => void>();
const bridge: MiniBridge = {
  onFlight: () => () => {},
  onCursor: () => () => {},
  fly: () => {},
  landed: async () => {},
  pendingFlight: async () => null,
  view: async () => view,
  subscribe: () => () => {},
  focus: async () => {},
  onBlur: (l) => {
    blurListeners.add(l);
    return () => blurListeners.delete(l);
  },
  ready: async () => {},
  shape: async () => {},
  voice: async (_o, id) => id,
  listening: async () => {},
  drag: () => {},
  disable: async () => {},
  open: async () => {},
  send,
};

beforeAll(async () => {
  Object.assign(window, { catMini: bridge });
  window.matchMedia ??= ((q: string) => ({ matches: false, media: q, addEventListener() {}, removeEventListener() {} })) as never;
  const root = document.createElement('div');
  root.id = 'root';
  document.body.appendChild(root);
  await act(async () => {
    await import('../cat-mini-entry');
  });
  await waitFor(() => expect(document.querySelector('main')?.dataset.flying).toBe('false'));
});
afterAll(() => window.dispatchEvent(new Event('pagehide')));

async function openComposer() {
  await act(async () => {
    fireEvent.click(screen.getByRole('button', { name: '展开黑猫工具栏', hidden: true }));
  });
  await act(async () => {
    fireEvent.click(screen.getByRole('button', { name: '给伙伴发消息', hidden: true }));
  });
  await waitFor(() => expect(document.querySelector('main')?.dataset.mode).toBe('write'));
  return screen.getByRole('textbox', { name: '发给伙伴的话', hidden: true }) as HTMLInputElement;
}

describe('desktop cat composer sends to the companion the player sees', () => {
  it('sends to a companion living on another computer (send button)', async () => {
    send.mockClear();
    const field = await openComposer();
    expect(field.placeholder).toContain('能工智人');
    await act(async () => {
      fireEvent.change(field, { target: { value: '帮我理一下周报' } });
    });
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: '发送', hidden: true }));
    });
    await waitFor(() => expect(send).toHaveBeenCalledWith(7, REMOTE_KEY, '帮我理一下周报'));
    await waitFor(() => expect(screen.getByRole('status').textContent).toBe('已发给能工智人'));
  });

  it('a focus change during the send press does not swallow the message', async () => {
    send.mockClear();
    const field = await openComposer();
    await act(async () => {
      fireEvent.change(field, { target: { value: '别丢这条' } });
    });
    const button = screen.getByRole('button', { name: '发送', hidden: true });
    await act(async () => {
      fireEvent.pointerDown(button);
      window.dispatchEvent(new Event('blur'));
      for (const l of blurListeners) l();
    });
    expect(document.querySelector('main')?.dataset.mode).toBe('write');
    await act(async () => {
      fireEvent.click(button);
    });
    await waitFor(() => expect(send).toHaveBeenCalledWith(7, REMOTE_KEY, '别丢这条'));
  });

  it('Enter submits, but not while an IME composition is confirming', async () => {
    send.mockClear();
    const field = await openComposer();
    await act(async () => {
      fireEvent.change(field, { target: { value: '中文输入' } });
    });
    const notPrevented = fireEvent.keyDown(field, { key: 'Enter', keyCode: 229 });
    expect(notPrevented).toBe(false);
    expect(send).not.toHaveBeenCalled();
    await act(async () => {
      fireEvent.submit(field.closest('form')!);
    });
    await waitFor(() => expect(send).toHaveBeenCalledWith(7, REMOTE_KEY, '中文输入'));
  });

  it('shows why a send failed and keeps the draft', async () => {
    send.mockClear();
    send.mockRejectedValueOnce(
      new Error("Error invoking remote method 'cat-mini:action': Error: 伙伴所在的电脑已离线，连上后再发"),
    );
    const field = await openComposer();
    await act(async () => {
      fireEvent.change(field, { target: { value: '离线也别丢' } });
    });
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: '发送', hidden: true }));
    });
    await waitFor(() =>
      expect(screen.getByRole('status').textContent).toBe('伙伴所在的电脑已离线，连上后再发（草稿已保留）'),
    );
    expect((screen.getByRole('textbox', { name: '发给伙伴的话', hidden: true }) as HTMLInputElement).value).toBe('离线也别丢');
  });
});
