import type { OrcaRole, Session } from '@/lib/ccAgent.types';
import * as sessionService from '@/lib/sessionService';
import { getSessionFor, getSessionOnDevice, orcaWorkflowsFor, orcaWorkflowsForDevice } from '@/lib/makerTransport';
import { CINDY_MAKE_ENABLED, isCindyMakeSource } from '@cindy/maker-shared/cindy-make-feature';
import { botRouteForOwnedSession, readLoadedBotProfiles } from '@/features/bots/botSessionOwners';

export function isOrcaLeadSession(session: { orcaRole?: OrcaRole | null }): boolean {
  return session.orcaRole === 'lead';
}

export function isOrcaWorkerSession(session: { orcaRole?: OrcaRole | null }): boolean {
  return session.orcaRole === 'worker';
}

export function isArchivedOrcaWorkerSession(session: { orcaRole?: OrcaRole | null; status?: string }): boolean {
  return isOrcaWorkerSession(session) && session.status === 'archived';
}

export function isTaskListSession(session: { orcaRole?: OrcaRole | null; status?: string }): boolean {
  return !isOrcaWorkerSession(session) || isArchivedOrcaWorkerSession(session);
}

export function formatOrcaLeadTitle(title: string | null | undefined): string {
  const t = (title ?? '').trim();
  return t || 'Orca Session';
}

export function formatOrcaWorkerTitle(title: string | null | undefined): string {
  const t = (title ?? '').trim();
  return t ? `Orca Worker: ${t}` : 'Orca Worker: Ready';
}

export function getSessionRouteOwnerId(route: string): string | null {
  const match = /^\/cc-agent\/([^/?#]+)(?:[?#]|$)/.exec(route);
  if (!match?.[1]) return null;
  try {
    return decodeURIComponent(match[1]);
  } catch {
    return match[1];
  }
}

export function orcaWorkerSessionRoute(leadSessionId: string, workerSessionId: string, search = ''): string {
  const params = new URLSearchParams(search);
  params.set('worker', workerSessionId);
  return `/cc-agent/${encodeURIComponent(leadSessionId)}?${params}`;
}

function loadedBotChatRoute(sessionId: string): string | null {
  const profiles = readLoadedBotProfiles();
  if (!profiles) return null;
  const route = botRouteForOwnedSession(profiles, sessionId)?.route;
  return route && !route.startsWith('/cc-agent/') ? route : null;
}

export async function resolveSessionRoute(
  sessionId: string,
  session?: Pick<Session, 'orcaRole'> & Partial<Pick<Session, 'source' | 'status'>> | null,
  options?: { remote?: boolean; deviceId?: string | null },
): Promise<string> {
  const device = options?.deviceId;
  const targetSession = session ?? await (
    device === null ? sessionService.get(sessionId)
      : device ? getSessionOnDevice(sessionId, device) : getSessionFor(sessionId)
  ).catch(() => null);
  if (!CINDY_MAKE_ENABLED && isCindyMakeSource(targetSession?.source)) return '/cc-agent';

  // A sidebar row carries its owner. Preserve it through navigation and reload.
  const host = device === null ? 'local' : device;
  if (targetSession && isOrcaLeadSession(targetSession)) {
    return standardSessionRoute(sessionId, host);
  }

  if (targetSession && isOrcaWorkerSession(targetSession)) {
    if (isArchivedOrcaWorkerSession(targetSession)) return standardSessionRoute(sessionId, host);
    const workflows = device ? orcaWorkflowsForDevice(device)
      : device === null ? window.electronAPI.localDb.orcaWorkflows : orcaWorkflowsFor(sessionId);
    const workflow = await workflows
      .getByWorkerSession(sessionId)
      .catch(() => null);
    return workflow ? orcaWorkerSessionRoute(workflow.leadSessionId, sessionId, host ? new URLSearchParams({ device: host }).toString() : '') : '/cc-agent';
  }

  const botRoute = device || options?.remote ? null : loadedBotChatRoute(sessionId);
  if (botRoute) return botRoute;

  return standardSessionRoute(sessionId, host);
}

export function standardSessionRoute(sessionId: string, deviceId?: string | null): string {
  return `/cc-agent/${encodeURIComponent(sessionId)}${deviceId ? `?device=${encodeURIComponent(deviceId)}` : ''}`;
}
