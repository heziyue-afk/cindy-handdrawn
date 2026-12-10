import { parseMcpToolName } from '@cindy/maker-shared/interaction';
import { isSubagentParentToolUseId } from '@cindy/maker-shared/message-render';
import { parseMessageToolUse } from '@cindy/maker-shared/message-normalize';
import { parseToolResultPayload } from '@cindy/maker-shared/payload-summary';

export type BackgroundTurnNotification = 'silent' | 'notify';

export interface BackgroundTurnRow {
  clientId: string;
  role: string;
  content: unknown;
  agentMeta?: object | null;
  automationOrigin?: { kind: string };
  backgroundTurnNotification?: BackgroundTurnNotification;
  delivery?: 'turn' | 'steer';
  isContinuationTrigger?: boolean;
  parentToolUseId?: string;
  toolUseId?: string | null;
  toolName?: string;
  mcpToolName?: string;
  toolInput?: unknown;
  replyToClientId?: string;
  turnCompleted?: boolean;
}

interface TurnRowMeta {
  origin?: { kind?: unknown };
  autoResume?: boolean;
  delivery?: string;
  parentUuid?: string;
  parentToolUseId?: string;
  replyToClientId?: string;
  turnCompleted?: boolean;
  backgroundTurnNotification?: BackgroundTurnNotification;
}

const metadata = (row: BackgroundTurnRow) => row.agentMeta as TurnRowMeta | undefined;

export function isBackgroundTurnOrigin(kind: unknown): boolean {
  return kind === 'session' || kind === 'scheduler' || kind === 'orca';
}

export function isBackgroundTurnInput(row: BackgroundTurnRow): boolean {
  return row.role === 'user' && isBackgroundTurnOrigin(row.automationOrigin?.kind ?? metadata(row)?.origin?.kind);
}

export function isTurnInputBoundary(row: BackgroundTurnRow): boolean {
  return row.role === 'user' && !row.isContinuationTrigger && !metadata(row)?.autoResume;
}

export function backgroundTurnPolicy(row: BackgroundTurnRow): BackgroundTurnNotification | undefined {
  return row.backgroundTurnNotification ?? metadata(row)?.backgroundTurnNotification;
}

function notificationTool(row: BackgroundTurnRow): { toolUseId?: string; mode: BackgroundTurnNotification } | undefined {
  let content = row.content;
  if (!row.toolName && typeof content === 'string') {
    try { content = JSON.parse(content); } catch { return undefined; }
  }
  const stored = parseMessageToolUse({ ...row, content });
  const name = row.mcpToolName ?? stored.mcpToolName ?? row.toolName ?? stored.toolName;
  const input = (row.toolInput ?? stored.input) as {
    name?: string; server?: string; tool?: string;
    args?: { name?: string; arguments?: { name?: string } };
    arguments?: { name?: string };
  } | null;
  const parsed = name === 'cindy_mcp_call_tool' ? { server: input?.server, tool: input?.tool } : parseMcpToolName(name);
  if (!parsed || (parsed.server !== 'cindy_helper' && parsed.server !== 'xdt-helper')) return undefined;
  const toolInput = name === 'cindy_mcp_call_tool' ? input?.args : input;
  const method = parsed.tool === 'run_tool' && toolInput?.name === 'call_tool' ? toolInput.arguments?.name
    : parsed.tool === 'run_tool' || parsed.tool === 'call_tool' ? toolInput?.name : parsed.tool;
  if (method === 'silence_current_turn' || method === 'notify_current_turn') {
    return { toolUseId: row.toolUseId ?? stored.toolUseId, mode: method === 'silence_current_turn' ? 'silent' : 'notify' };
  }
  return undefined;
}

function readNotificationReceipt(content: unknown) {
  let value = content;
  if (typeof value === 'string') {
    try { value = JSON.parse(value); } catch { return null; }
  }
  if (typeof value === 'string') return parseToolResultPayload(value);
  if (!value || typeof value !== 'object') return null;
  const envelope = value as { isError?: boolean; content?: unknown; structuredContent?: unknown; result?: unknown; ok?: boolean };
  if (envelope.isError === true || envelope.ok === false) return null;
  const blocks = Array.isArray(value) ? value : envelope.content;
  if (Array.isArray(blocks) && blocks.length === 1 && blocks[0]?.type === 'text' && typeof blocks[0].text === 'string') {
    return parseToolResultPayload(blocks[0].text);
  }
  return parseToolResultPayload(JSON.stringify(envelope.structuredContent ?? value));
}

export function readBackgroundTurnPolicy(
  input: BackgroundTurnRow,
  output: readonly BackgroundTurnRow[],
): BackgroundTurnNotification | undefined {
  if (!isBackgroundTurnInput(input)) return undefined;
  if (output.some(row => row.role === 'error' || metadata(row)?.turnCompleted === false || row.turnCompleted === false)) return 'notify';
  const policy = backgroundTurnPolicy(input);
  if (policy !== undefined) return policy;
  const calls = new Map<string, 'silent' | 'notify'>();
  let mode: BackgroundTurnNotification | undefined;
  for (const row of output) {
    const meta = metadata(row);
    if (row.parentToolUseId || meta?.parentToolUseId || (meta?.parentUuid && isSubagentParentToolUseId(meta.parentUuid))) continue;
    if (row.role === 'tool_use') {
      const tool = notificationTool(row);
      if (tool?.toolUseId) calls.set(tool.toolUseId, tool.mode);
    } else if (row.role === 'tool_result' && row.toolUseId && calls.has(row.toolUseId)) {
      const payload = readNotificationReceipt(row.content);
      if (payload?.ok !== true) continue;
      if (calls.get(row.toolUseId) === 'silent' && payload.silenced === true) mode = 'silent';
      if (calls.get(row.toolUseId) === 'notify' && payload.notified === true) mode = 'notify';
    }
  }
  return mode;
}

export function projectBackgroundTurnSpans<T extends BackgroundTurnRow>(
  rows: readonly T[],
  onTurn: (input: T, start: number, end: number, policy: BackgroundTurnNotification) => void,
  livePolicies?: ReadonlyMap<string, BackgroundTurnNotification>,
): void {
  let start = -1;
  const finish = (end: number) => {
    if (start < 0) return;
    const input = rows[start];
    const policy = readBackgroundTurnPolicy(input, rows.slice(start + 1, end));
    const livePolicy = livePolicies?.get(input.clientId);
    if (policy === 'notify' || livePolicy === 'notify') onTurn(input, start, end, 'notify');
    else if (livePolicy === 'silent' || policy === 'silent') onTurn(input, start, end, 'silent');
  };
  rows.forEach((row, index) => {
    if (!isTurnInputBoundary(row)) return;
    const delivery = row.delivery ?? metadata(row)?.delivery;
    if (delivery === 'steer' && isBackgroundTurnInput(row)) return;
    if (delivery !== 'steer') finish(index);
    start = delivery !== 'steer' && isBackgroundTurnInput(row) ? index : -1;
  });
  finish(rows.length);
}

export function filterBackgroundSilentTurns<T extends BackgroundTurnRow>(
  rows: T[],
  enabled: boolean,
  livePolicies?: ReadonlyMap<string, BackgroundTurnNotification>,
): T[];
export function filterBackgroundSilentTurns<T extends BackgroundTurnRow>(
  rows: readonly T[],
  enabled: boolean,
  livePolicies?: ReadonlyMap<string, BackgroundTurnNotification>,
): readonly T[];
export function filterBackgroundSilentTurns<T extends BackgroundTurnRow>(
  rows: readonly T[],
  enabled: boolean,
  livePolicies?: ReadonlyMap<string, BackgroundTurnNotification>,
): readonly T[] {
  if (!enabled) return rows;
  const hidden = new Set<number>();
  projectBackgroundTurnSpans(rows, (_input, start, end, policy) => {
    if (policy === 'silent') for (let i = start; i < end; i++) hidden.add(i);
  }, livePolicies);
  return hidden.size ? rows.filter((_row, index) => !hidden.has(index)) : rows;
}
