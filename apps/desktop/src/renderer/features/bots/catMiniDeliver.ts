import type { MiniDeliverRequest, MiniDeliverResult } from '../../../shared/catMini';
import type { AttachedFile } from '@/lib/fileTypes';

/** The few session fields the composer pipeline needs to send a turn. */
export type DeliverSession = {
  id: string;
  model?: string | null;
  effort?: string | null;
  permissionMode?: string | null;
  workingDir?: string | null;
  status?: string | null;
};

export type DeliverDeps = {
  /** Which computer the app currently routes this session to (undefined = this computer). */
  routedDevice(sessionId: string): string | undefined;
  /** True when that computer is known to be offline right now. */
  isDeviceDisconnected(deviceId: string): boolean;
  /** Reads the session record (from the sidebar list, or from the computer it lives on). */
  readSession(request: MiniDeliverRequest): Promise<DeliverSession | null>;
  /** The composer pipeline (`makerChatStore.sendMessage`): durable outbox + device-link routing. */
  send(
    sessionId: string,
    text: string,
    model: string,
    effort: string,
    permissionMode: string,
    workingDir: string,
    files?: AttachedFile[],
  ): Promise<boolean>;
};

const fail = (error: string): MiniDeliverResult => ({ ok: false, error });

/**
 * Sends a desktop-cat message to a companion exactly like the chat composer would. Every refusal
 * comes back as a short, actionable reason; nothing is dropped silently.
 */
export async function deliverMiniMessage(request: MiniDeliverRequest, deps: DeliverDeps): Promise<MiniDeliverResult> {
  if (!request || typeof request.sessionId !== 'string' || !request.sessionId) return fail('伙伴已变化，请重新选择后再发');
  const text = typeof request.text === 'string' ? request.text.trim() : '';
  if (!text && !request.file) return fail('消息内容无效');
  if (request.deviceId) {
    if (deps.isDeviceDisconnected(request.deviceId)) return fail('伙伴所在的电脑已离线，连上后再发');
    // Never let a remote companion's message fall back to a same-id session on this computer.
    if (deps.routedDevice(request.sessionId) !== request.deviceId)
      return fail('还没连上伙伴所在的电脑，请在 Cindy 里打开它的会话后重试');
  }
  let session: DeliverSession | null;
  try {
    session = await deps.readSession(request);
  } catch {
    return fail('读不到伙伴的会话，请确认它所在的电脑在线后重试');
  }
  if (!session || session.id !== request.sessionId || session.status === 'archived' || session.status === 'deleted')
    return fail('找不到这个伙伴的会话，请在 Cindy 里打开它后重试');
  if (!session.workingDir) return fail('伙伴的会话还没准备好，请在 Cindy 里打开它后重试');
  const files: AttachedFile[] | undefined = request.file ? [{ ...request.file, category: 'file' }] : undefined;
  let accepted = false;
  try {
    accepted = await deps.send(
      session.id,
      text,
      session.model ?? '',
      session.effort ?? '',
      session.permissionMode ?? 'default',
      session.workingDir,
      files,
    );
  } catch (error) {
    return fail(error instanceof Error && error.message && error.message.length <= 80 ? error.message : '发送失败，请重试');
  }
  return accepted ? { ok: true } : fail('伙伴暂时无法接收消息，请在 Cindy 里打开它的会话查看');
}
