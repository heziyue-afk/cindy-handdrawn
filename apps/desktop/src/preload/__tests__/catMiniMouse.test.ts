import { afterEach, expect, it, vi } from 'vitest';
import { MINI_EVENT } from '../../shared/catMini';

const invoke = vi.hoisted(() => vi.fn().mockResolvedValue(undefined));
vi.mock('electron', () => ({
  contextBridge: { exposeInMainWorld: vi.fn() },
  ipcRenderer: { invoke },
}));

afterEach(() => {
  vi.unstubAllGlobals();
  vi.resetModules();
  invoke.mockClear();
});

it.each(['darwin', 'win32'])('routes mouse input on %s through the intended window', async platform => {
  const events = new EventTarget();
  const hit = { closest: () => true };
  const elementFromPoint = vi.fn((x: number) => x === 12 ? hit : null);
  vi.stubGlobal('process', Object.create(process, { platform: { value: platform } }));
  vi.stubGlobal('window', events);
  vi.stubGlobal('document', { elementFromPoint });
  await import('../catMiniPreload');
  const move = (x: number) => events.dispatchEvent(Object.assign(new Event('mousemove'), { clientX: x, clientY: 5 }));
  move(0);
  move(12);
  move(12);
  events.dispatchEvent(new Event('pointerdown'));
  move(0);
  events.dispatchEvent(new Event('pointerup'));
  move(12);
  events.dispatchEvent(Object.assign(new Event('mouseout'), { relatedTarget: null }));
  const expected = platform === 'darwin' ? [true, false, true, false] : [];
  expect(invoke.mock.calls).toEqual(expected.map(value => [MINI_EVENT, 'mouse-interactive', value]));
});
