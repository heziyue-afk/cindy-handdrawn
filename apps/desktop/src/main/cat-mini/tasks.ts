import { SHADOWED_COMPANION_INPUT_MESSAGE } from '../../shared/companionCloud';
import type { MiniDeliverFile } from '../../shared/catMini';

export interface MiniTaskActions {
  send(id: string, text: string, voice?: Uint8Array): Promise<string>;
  /** Stores a recorded voice note in this computer's media library so it can be relayed. */
  storeVoice(voice: Uint8Array): Promise<MiniDeliverFile>;
}
let actions: MiniTaskActions | undefined;
export function setMiniTaskActions(value: MiniTaskActions) {
  actions = value;
}
export function miniTaskActions() {
  return actions;
}

/**
 * Explains why a desktop-cat message to a companion on this computer was not accepted, instead of
 * a bare "failed" that leaves the player guessing (and never silently dropping the message).
 */
export function miniLocalSendFailure(result: { errorCode?: string; message?: string }): string {
  if (result.message === SHADOWED_COMPANION_INPUT_MESSAGE)
    return '这个伙伴现在在它的主电脑上运行，请在 Cindy 里打开那台电脑上的伙伴会话后再发';
  switch (result.errorCode) {
    case 'AGENT_NOT_READY':
    case 'HOST_NOT_READY':
    case 'LANE_UNAVAILABLE':
      return '伙伴暂时还没准备好，请稍后重试';
    case 'NOT_FOUND':
    case 'ARCHIVED':
      return '找不到这个伙伴的会话，请在 Cindy 里打开它后重试';
    case 'UNSUPPORTED_CAPABILITY':
      return '这个会话不接收桌面黑猫的消息，请在 Cindy 里直接发送';
    case 'PROVIDER_ROUTE_UNAVAILABLE':
    case 'ROUTE_UNAVAILABLE':
      return '伙伴的模型暂不可用，请检查模型设置后重试';
    case 'INVALID_ARGS':
      return '消息内容无效';
    default:
      return '发送失败，请重试';
  }
}
