import { describe, expect, it } from 'vitest';
import { miniLocalSendFailure } from '../tasks';
import { miniSendErrorText } from '../../../shared/catMini';
import { SHADOWED_COMPANION_INPUT_MESSAGE } from '../../../shared/companionCloud';

describe('desktop cat send failures are explained', () => {
  it('names a companion that now runs on its main computer', () => {
    expect(miniLocalSendFailure({ errorCode: 'AGENT_NOT_READY', message: SHADOWED_COMPANION_INPUT_MESSAGE })).toContain(
      '主电脑',
    );
  });

  it('maps host error codes to actionable text', () => {
    expect(miniLocalSendFailure({ errorCode: 'HOST_NOT_READY' })).toBe('伙伴暂时还没准备好，请稍后重试');
    expect(miniLocalSendFailure({ errorCode: 'NOT_FOUND' })).toContain('找不到');
    expect(miniLocalSendFailure({ errorCode: 'SOMETHING_NEW' })).toBe('发送失败，请重试');
  });

  it('unwraps Electron IPC errors for the floating notice and keeps the draft hint', () => {
    const ipc = new Error("Error invoking remote method 'cat-mini:action': Error: 伙伴所在的电脑已离线，连上后再发");
    expect(miniSendErrorText(ipc)).toBe('伙伴所在的电脑已离线，连上后再发（草稿已保留）');
    expect(miniSendErrorText(ipc, true)).toBe('伙伴所在的电脑已离线，连上后再发（可重发语音）');
    expect(miniSendErrorText(undefined)).toBe('发送失败，草稿已保留');
  });
});
