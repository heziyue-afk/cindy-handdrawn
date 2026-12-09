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
    const a = row('same', 'running', true),
      b = row('same', 'running', false, 'remote');
    expect(miniTodos([a, b])).toEqual({ running: [a, b], unread: [a], count: 2 });
  });
  it('retains queued work and pending input, drops a read completion', () => {
    const queued = { ...row('q', 'idle'), rowStatus: 'queued' },
      waiting = row('ask', 'needs-interaction');
    expect(miniTodos([queued, waiting, row('read', 'completed')])).toEqual({
      running: [queued],
      unread: [waiting],
      count: 2,
    });
  });
});
