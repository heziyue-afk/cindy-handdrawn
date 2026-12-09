import type { MiniDeliverRequest, MiniDeliverResult } from '../../../shared/catMini';
import { deliverMiniMessage, type DeliverSession } from './catMiniDeliver';
import { getStickySessionDeviceId } from '@/features/device-link/stickySessionOrigin';
import { isRemoteDeviceMarkedDisconnected } from '@/features/device-link/remoteProjectsStore';
import { makerChatStore } from '@/lib/makerChatStore';

type KnownSession = DeliverSession & { deviceLinkDeviceId?: string | null };

/**
 * Sends a desktop-cat message through this window's composer pipeline (device-link routing + durable
 * outbox), exactly like typing in the chat. `known` is the sidebar's session list, used before asking
 * the companion's computer.
 */
export function deliverFromDesktopCat(
  request: MiniDeliverRequest,
  known: readonly KnownSession[],
): Promise<MiniDeliverResult> {
  return deliverMiniMessage(request, {
    routedDevice: getStickySessionDeviceId,
    isDeviceDisconnected: isRemoteDeviceMarkedDisconnected,
    async readSession(req) {
      const hit = known.find((s) => s.id === req.sessionId && (s.deviceLinkDeviceId ?? null) === (req.deviceId ?? null));
      if (hit) return hit;
      if (!req.deviceId) return null;
      return (await window.electronAPI.deviceLink.invoke(req.deviceId, 'local-db:sessions:get', [
        req.sessionId,
      ])) as DeliverSession | null;
    },
    send: (id, text, model, effort, permissionMode, workingDir, files) =>
      makerChatStore.sendMessage(id, text, model, effort, permissionMode, workingDir, files),
  });
}
