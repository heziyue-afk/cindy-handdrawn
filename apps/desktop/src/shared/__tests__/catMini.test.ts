import { describe, expect, it } from 'vitest';
import { miniTodos, type MiniTask } from '../catMini';
const row = (id: string, phase: MiniTask['phase'], unread = false, device?: string): MiniTask => ({
  id,
  phase,
  unread,
  sessionId: JSON.stringify([device ?? null, id]),
  deviceId: device,
  local: !device,
  current: false,
  rowStatus: phase,
  cat: 'idle',
  title: id,
  compactDetail: '',
  lastActivityAt: 0,
});
describe('desktop cat task strips', () => {
  it('counts a task only once across strips and preserves independent devices', () => {
    const a = { ...row('same', 'running', true), companion: 'Buddy' },
      b = row('same', 'running', false, 'remote');
    expect(miniTodos([a, b])).toEqual({ running: [a, b], unread: [a], count: 2 });
  });
  it('lists only unread companion replies in To Read and counts queued work separately', () => {
    const unread = { ...row('unread', 'completed', true), companion: 'Unread buddy' };
    const read = { ...row('read', 'completed'), companion: 'Read buddy' };
    const waiting = { ...row('ask', 'needs-interaction'), companion: 'Waiting buddy', cat: 'awaiting' } as const;
    const queued = { ...row('q', 'idle'), rowStatus: 'queued' };
    const task = row('ordinary', 'completed', true);
    expect(miniTodos([unread, read, waiting, queued, task])).toEqual({
      running: [queued],
      unread: [unread],
      count: 2,
    });
    expect(miniTodos([read, waiting, task])).toEqual({ running: [], unread: [], count: 0 });
  });
});
