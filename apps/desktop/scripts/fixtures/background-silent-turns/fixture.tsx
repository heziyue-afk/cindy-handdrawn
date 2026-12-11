import { MessageStream } from '../../../src/renderer/components/chat/MessageStream';
import { BotsGlobalSettingsSection } from '../../../src/renderer/features/bots/BotsGlobalSettingsSection';
import type { ChatMessage } from '../../../src/renderer/lib/makerChatStore';
import { mountPage, subscription } from '../../ui-page/harness';

const content: ChatMessage[] = [
  { clientId: 'question', role: 'user', content: '本周的回归测试怎么样？' },
  { clientId: 'answer', role: 'assistant', content: '回归测试已通过。', turnCompleted: true },
  { clientId: 'routine-handoff', role: 'user', content: '子任务例行回信：测试报告已归档。', automationOrigin: { kind: 'session' } },
  { clientId: 'silence', role: 'tool_use', content: '', toolName: 'mcp__cindy_helper__run_tool', toolUseId: 'silent-call',
    toolInput: { name: 'call_tool', arguments: { name: 'silence_current_turn' } } },
  { clientId: 'silenced', role: 'tool_result', content: '{"ok":true,"silenced":true}', toolUseId: 'silent-call' },
  { clientId: 'archive', role: 'assistant', content: '此轮为后台回信，已静默归档。', turnCompleted: true, turnDurationMs: 12000 },
  { clientId: 'normal-handoff', role: 'user', content: '子任务回信：待确认上线时间。', automationOrigin: { kind: 'session' } },
  { clientId: 'normal-reply', role: 'assistant', content: '有一项需要你确认：上线时间是否定在周五？', turnCompleted: true },
].map((row, index) => ({ ...row, createdAt: new Date(1796884500000 + index * 1000).toISOString() })) as ChatMessage[];

void mountPage({
  route: '/fixture',
  host: () => ({
    agentIsland: { onSessionActivity: subscription('activity') },
    maker: { polishWorkingStatus: async () => null },
  }),
  render: () => (
    <div className="flex h-screen min-w-0 bg-[var(--surface)]" data-ui-page-subject>
      <aside className="w-[340px] shrink-0 border-r border-[var(--border-default)] p-4">
        <BotsGlobalSettingsSection />
      </aside>
      <main className="flex min-w-0 flex-1 flex-col">
        <MessageStream workingDir="" historyLoaded messages={content} simplifiedBotConversation />
      </main>
    </div>
  ),
});
