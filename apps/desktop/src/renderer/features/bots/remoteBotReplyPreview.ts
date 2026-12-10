import { isSubagentParentToolUseId } from '@cindy/maker-shared/message-render';
import { messageContentToPreview } from '@cindy/maker-shared/message-normalize';
import { projectBackgroundTurnSpans, type BackgroundTurnRow } from '../../../shared/backgroundSilentTurns';
import type { Message } from '@/lib/ccAgent.types';
import type { RemoteBot } from './remoteBotRoster';

type Reply = Pick<RemoteBot, 'lastReplyAt' | 'preview'>;

function readableReply(row: Message): boolean {
  const meta = row.agentMeta;
  return row.role === 'assistant' && meta?.turnCompleted !== false
    && !meta?.botPrivateReply && !meta?.samplingAttemptPending && !meta?.failedSamplingAttempt
    && meta?.assistantPhase !== 'commentary' && !(meta?.parentUuid && isSubagentParentToolUseId(meta.parentUuid))
    && !!messageContentToPreview(row.content).trim();
}

export function projectRemoteBotReply(
  rows: readonly Message[],
  reportedAt: number,
  previous: Reply | undefined,
): Reply | null {
  const ordered = [...rows].reverse();
  const reported = ordered.findLastIndex(row => readableReply(row) && Date.parse(row.createdAt) === reportedAt);
  if (reported < 0) return null;
  const hidden = new Set<number>();
  projectBackgroundTurnSpans<BackgroundTurnRow>(ordered, (_row, start, end, policy) => {
    if (policy === 'silent') for (let i = start; i < end; i++) hidden.add(i);
  });
  if (!hidden.has(reported)) return null;
  let prior = reported - 1;
  while (prior >= 0 && (hidden.has(prior) || !readableReply(ordered[prior]))) prior--;
  const reply = ordered[prior];
  if (reply) {
    return { lastReplyAt: Date.parse(reply.createdAt), preview: messageContentToPreview(reply.content).trim().slice(0, 200) };
  }
  return previous?.lastReplyAt && previous.lastReplyAt < reportedAt
    ? { lastReplyAt: previous.lastReplyAt, preview: previous.preview }
    : { lastReplyAt: 0, preview: '' };
}
