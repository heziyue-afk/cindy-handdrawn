import { expect, it } from 'vitest';
import type { Message } from '@/lib/ccAgent.types';
import { projectRemoteBotReply } from '../remoteBotReplyPreview';

function row(id: string, at: number, role: Message['role'], content: unknown, options?: Partial<Message>): Message {
  return { id, clientId: id, sessionId: 'remote-partner', role, content, createdAt: new Date(at).toISOString(),
    toolUseId: null, agentMeta: null, ...options };
}

it('keeps a previous genuine reply when a legacy remote roster reports the silent archive', () => {
  const rows = [
    row('archive', 6000, 'assistant', 'Archived silently'),
    row('result', 5000, 'tool_result', { ok: true, silenced: true }, { toolUseId: 'call' }),
    row('tool', 4000, 'tool_use', {
      toolName: 'mcp__cindy_helper__run_tool', input: { name: 'call_tool', arguments: { name: 'silence_current_turn' } },
    }, { toolUseId: 'call' }),
    row('handoff', 3000, 'user', 'Background delivery', { agentMeta: { origin: { kind: 'session' } } }),
    row('answer', 2000, 'assistant', 'Visible reply'),
    row('question', 1000, 'user', 'What happened?'),
  ];
  expect(projectRemoteBotReply(rows, 6000, undefined)).toEqual({ lastReplyAt: 2000, preview: 'Visible reply' });
  expect(projectRemoteBotReply(rows, 2000, undefined)).toBeNull();
  const manual = rows.map(item => item.id === 'handoff' ? { ...item, agentMeta: null } : item);
  expect(projectRemoteBotReply(manual, 6000, undefined)).toBeNull();
});
