import { describe, expect, it } from 'vitest';
import { filterBackgroundSilentTurns, type BackgroundTurnRow } from '../backgroundSilentTurns';

const sent: BackgroundTurnRow = { clientId: 'sent', role: 'user', content: 'Question' };
const handoff: BackgroundTurnRow = { clientId: 'handoff', role: 'user', content: 'Background report', automationOrigin: { kind: 'session' } };
const archive: BackgroundTurnRow = { clientId: 'archive', role: 'assistant', content: 'Archived silently' };
const work: BackgroundTurnRow = { clientId: 'work', role: 'thinking', content: '' };
const silence: BackgroundTurnRow = {
  clientId: 'silence', role: 'tool_use', content: '', toolUseId: 'call-1',
  toolName: 'mcp__cindy_helper__call_tool', toolInput: { name: 'silence_current_turn', args: {} },
};
const silenced: BackgroundTurnRow = {
  clientId: 'silenced', role: 'tool_result', toolUseId: 'call-1',
  content: '{"ok":true,"result":{"silenced":true}}',
};

describe('background silent turns', () => {
  it('hides the whole background turn and exposes the same rows when disabled', () => {
    const rows = [sent, handoff, work, silence, silenced, archive];
    expect(filterBackgroundSilentTurns(rows, true)).toEqual([sent]);
    expect(filterBackgroundSilentTurns(rows, false)).toBe(rows);
  });

  it('keeps ordinary handoffs, failed tools, and unpaired tool output visible', () => {
    for (const rows of [
      [handoff, work, archive],
      [handoff, silence, { ...silenced, content: '{"ok":false,"silenced":true}' }, archive],
      [handoff, { ...silenced, toolUseId: 'other' }, archive],
      [handoff, silence, silenced, { ...archive, role: 'error' }],
    ]) {
      expect(filterBackgroundSilentTurns(rows, true)).toBe(rows);
    }
  });

  it('keeps user-authored turns visible, even when the message resembles an injected source note', () => {
    const rows = [{ ...sent, content: '[消息来源] I typed this', backgroundTurnNotification: 'silent' as const }, silence, silenced, archive];
    expect(filterBackgroundSilentTurns(rows, true)).toBe(rows);
    const steered = [handoff, silence, silenced, { ...sent, delivery: 'steer' as const }, archive];
    expect(filterBackgroundSilentTurns(steered, true)).toBe(steered);
  });

  it('keeps the turn visible after a successful notify override', () => {
    const rows = [
      handoff, silence, silenced,
      { ...silence, clientId: 'notify', toolUseId: 'call-2', toolInput: { name: 'notify_current_turn' } },
      { ...silenced, clientId: 'notified', toolUseId: 'call-2', content: '{"ok":true,"notified":true}' },
      archive,
    ];
    expect(filterBackgroundSilentTurns(rows, true)).toBe(rows);
  });

  it('recognizes a Codex run_tool wrapper from the stored teammate conversation', () => {
    const nested = { ...silence, toolName: 'mcp__cindy_helper__run_tool',
      toolInput: { name: 'call_tool', arguments: { name: 'silence_current_turn', args: {} } } };
    expect(filterBackgroundSilentTurns([handoff, nested, silenced, archive], true)).toEqual([]);
  });

  it('reads remote metadata, gateway calls and wrapped tool receipts', () => {
    const remote = { ...handoff, automationOrigin: undefined, agentMeta: { origin: { kind: 'scheduler' } } };
    const rows = [
      remote,
      { ...silence, toolName: undefined, toolInput: undefined, toolUseId: undefined,
        content: { toolName: 'cindy_mcp_call_tool', toolUseId: 'call-1',
          input: { server: 'cindy_helper', tool: 'call_tool', args: { name: 'silence_current_turn' } } } },
      { ...silenced, content: JSON.stringify([{ type: 'text', text: '{"ok":true,"silenced":true}' }]) },
      archive,
    ];
    expect(filterBackgroundSilentTurns(rows, true)).toEqual([]);
    expect(filterBackgroundSilentTurns([remote, work, archive], true, new Map([['handoff', 'silent']]))).toEqual([]);
    expect(filterBackgroundSilentTurns([
      { ...remote, agentMeta: { origin: { kind: 'scheduler' }, backgroundTurnNotification: 'silent' } }, work, archive,
    ], true)).toEqual([]);
  });
});
