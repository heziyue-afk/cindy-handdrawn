import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react';
import {
  activeMainComposerPoint,
  desktopCatHome,
  ensureDesktopCatKey,
  setDesktopCatAway,
} from '@/features/bots/desktopCatHome';
import type { Session } from '@/lib/ccAgent.types';
import { formatMiniUnreadSummary, type MiniSidebarRow } from '../../../../shared/catMini';
import {
  getDataOwnerGeneration,
  subscribeDataOwnerGeneration,
} from '@/contexts/dataOwnerGeneration';
import {
  getRemoteSessionActivity,
  useRemoteSessionActivityRevision,
} from '@/features/device-link/remoteSessionActivityStore';
import { isOrcaWorkerSession } from '@/lib/orcaSessionIdentity';
import {
  canonicalBotSessionId,
  useBotProfiles,
  useBotUnreadCounts,
} from '@/features/bots/botStore';
import { useCompanionLiveCatState } from '@/features/bots/useCompanionLiveCatState';
import {
  setVoiceNoteRecording,
  useCompanionTypingActiveIds,
} from '@/features/bots/companionVoiceActivity';
import { resolveCompanionCatState } from '@/features/bots/companionCatState';
import { useCompanionCloud } from '@/features/bots/companionCloudStore';
import { cloudRemoteBots } from '@/features/bots/companionCloudPresentation';
import { isRemoteBotUnread } from '@/features/bots/remoteBotRoster';
import { useRemoteBots } from '@/features/bots/useRemoteBots';
import { companionCopyIsReadOnly } from '../../../../shared/companionCloud';
import { useLocalSessionDisplayActivity } from '../hooks/useLocalSessionDisplayActivity';
import { useSessionAttentionKindsWithOrcaLeads } from '../lib/orcaLeadWorkerAttention';
import { aggregateSessionLamps } from '../lib/sessionLampAggregation';
import { projectSidebarSessionActivity, resolveSidebarRightStatus } from './sidebarRightStatus';
import {
  miniCompanions,
  miniKey,
  miniHeaderCat,
  miniRowStatus,
  useMiniRowRevision,
  useMiniHeaderCat,
} from './miniRowStatus';

function subscribeAppearance(update: () => void) {
  const observer = new MutationObserver(update);
  observer.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });
  return () => observer.disconnect();
}

function LocalCompanion({ id, sessionId, name }: { id: string; sessionId: string; name: string }) {
  const state = useCompanionLiveCatState({ id, sessionId, name });
  useMiniHeaderCat(sessionId, undefined, state, name, true);
  return null;
}

function PublishSidebar({
  sessions,
  viewed,
  notifications,
  urgent,
  schedules,
}: {
  sessions: readonly Session[];
  viewed?: string | null;
  notifications: ReadonlySet<string>;
  urgent: ReadonlySet<string>;
  schedules: ReadonlySet<string>;
}) {
  const dark = useSyncExternalStore(subscribeAppearance, () =>
    document.documentElement.classList.contains('dark'),
  );
  const profiles = useBotProfiles();
  const cloud = useCompanionCloud();
  const remoteBots = useRemoteBots();
  const unreadByBot = useBotUnreadCounts();
  const owner = useSyncExternalStore(subscribeDataOwnerGeneration, getDataOwnerGeneration);
  const { displayRunningSessionIds, localActivities } = useLocalSessionDisplayActivity(sessions);
  const kinds = useSessionAttentionKindsWithOrcaLeads();
  const remoteRev = useRemoteSessionActivityRevision();
  const renderedRev = useMiniRowRevision();
  const typingIds = useCompanionTypingActiveIds();
  const [composerRev, setComposerRev] = useState(0);
  const mainTyping = typingIds.size > 0;
  useEffect(() => {
    if (!mainTyping) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const bump = () => {
      if (timer) return;
      timer = setTimeout(() => {
        timer = undefined;
        setComposerRev((v) => v + 1);
      }, 100);
    };
    document.addEventListener('selectionchange', bump);
    document.addEventListener('input', bump, true);
    window.addEventListener('resize', bump);
    return () => {
      clearTimeout(timer);
      document.removeEventListener('selectionchange', bump);
      document.removeEventListener('input', bump, true);
      window.removeEventListener('resize', bump);
    };
  }, [mainTyping]);
  useEffect(() => {
    ensureDesktopCatKey(viewed);
  }, [viewed, renderedRev, sessions]);
  useLayoutEffect(() => {
    if (!owner.dataOwnerId) return;
    const rows: MiniSidebarRow[] = [];
    const companions = new Map(miniCompanions().map(({ key, name }) => [key, name]));
    // Reply unread state can outlive the corresponding cat expression (e.g. while typing).
    const unreadCompanions = new Map<string, string>();
    const companionPreviews = new Map<string, string>();
    const companionActivityAt = new Map<string, number>();
    for (const profile of profiles) {
      const id = canonicalBotSessionId(profile);
      if (!id || companionCopyIsReadOnly(cloud, profile.id)) continue;
      const key = miniKey(id);
      const isUnread = (unreadByBot[profile.id] ?? 0) > 0;
      if (isUnread) unreadCompanions.set(key, profile.name);
      const rawReply =
        profile.lastMessageRole === 'assistant' || isUnread ? profile.lastMessagePreview : null;
      const summary = formatMiniUnreadSummary(rawReply);
      if (summary) companionPreviews.set(key, summary);
      if (typeof profile.lastMessageAt === 'number' && profile.lastMessageAt > 0) {
        companionActivityAt.set(key, profile.lastMessageAt);
      }
    }
    for (const bot of cloudRemoteBots(cloud, remoteBots)) {
      if (!bot.sessionId) continue;
      const key = miniKey(bot.sessionId, bot.deviceId);
      if (isRemoteBotUnread(bot)) unreadCompanions.set(key, bot.name);
      const summary = formatMiniUnreadSummary(bot.preview);
      if (summary) companionPreviews.set(key, summary);
      const at = bot.lastReplyAt ?? bot.activityAt;
      if (typeof at === 'number' && at > 0) companionActivityAt.set(key, at);
    }
    for (const [key, name] of unreadCompanions) companions.set(key, name);
    const lampContext = {
      runningSessionIds: displayRunningSessionIds,
      notifications: new Set([...notifications, ...schedules]),
      attentionKinds: kinds,
      urgentSessionIds: urgent,
    };
    for (const session of sessions) {
      if (session.status !== 'active' || isOrcaWorkerSession(session)) continue;
      const id = session.id,
        device = session.deviceLinkDeviceId,
        key = miniKey(id, device);
      const live = device ? getRemoteSessionActivity(id, device) : localActivities.get(id);
      const lamp = aggregateSessionLamps([session], lampContext);
      const activity = projectSidebarSessionActivity({
        sessionId: id,
        title: session.title,
        interruption: session,
        recordStatus: session.status,
        liveActivity: live,
        attentionKind: lamp.dotTone ?? kinds.get(id),
        isUrgentFromContext: urgent.has(id),
        isRunning: lamp.running,
        hasAttentionNotification: lamp.dotTone !== null,
      });
      const status = miniRowStatus(key) ?? resolveSidebarRightStatus(activity);
      const phase =
        status === 'awaiting'
          ? 'needs-interaction'
          : status === 'done'
            ? 'completed'
            : status === 'error'
              ? 'error'
              : status === 'running'
                ? 'running'
                : 'idle';
      rows.push({
        sessionId: key,
        id,
        deviceId: device,
        local: !device && !session.remoteHostId,
        companion: companions.get(key),
        unread: unreadCompanions.has(key),
        title: session.title ?? '任务',
        phase,
        cat:
          miniHeaderCat(key) ??
          resolveCompanionCatState({
            activity: { phase, workingPhase: phase === 'running' ? live?.workingPhase : undefined },
            typingActive: typingIds.has(id),
          }),
        preview: companionPreviews.get(key) || formatMiniUnreadSummary(session.preview),
        compactDetail: live?.compactDetail || '',
        lastActivityAt: Math.max(
          (!device && localActivities.get(id)?.lastActivityAtMs) || 0,
          Date.parse(session.updatedAt) || 0,
          companionActivityAt.get(key) || 0,
        ),
        current: id === viewed,
        rowStatus: status,
      });
    }
    const known = new Set(rows.map((row) => row.sessionId));
    for (const [key, name] of companions) {
      if (known.has(key)) continue;
      const [device, id] = JSON.parse(key) as [string | null, string];
      const cat = miniHeaderCat(key) ?? 'idle';
      const phase =
        cat === 'awaiting'
          ? 'needs-interaction'
          : cat === 'error'
            ? 'error'
            : cat === 'done' || cat === 'unread'
              ? 'completed'
              : ['working', 'searching', 'replying', 'thinking'].includes(cat)
                ? 'running'
                : 'idle';
      rows.push({
        id,
        sessionId: key,
        deviceId: device ?? undefined,
        current: id === viewed,
        local: !device,
        title: name,
        companion: name,
        unread: unreadCompanions.has(key),
        cat,
        phase,
        rowStatus: cat,
        preview: companionPreviews.get(key) ?? '',
        compactDetail: '',
        lastActivityAt: companionActivityAt.get(key) ?? 0,
      });
    }
    rows.sort(
      (a, b) => Number(b.current) - Number(a.current) || b.lastActivityAt - a.lastActivityAt,
    );
    let recent = 0;
    const published = rows.filter(
      (r) => r.current || r.companion || notifications.has(r.id) || schedules.has(r.id) || r.phase !== 'idle' || recent++ < 8,
    );
    const hasListening = typingIds.size > 0 || published.some((r) => r.cat === 'listening');
    window.electronAPI.catMiniPublish(
      owner,
      published,
      dark,
      hasListening ? activeMainComposerPoint() : null,
    );
  }, [
    sessions,
    viewed,
    notifications,
    urgent,
    schedules,
    owner,
    kinds,
    remoteRev,
    renderedRev,
    displayRunningSessionIds,
    localActivities,
    profiles,
    cloud,
    remoteBots,
    unreadByBot,
    dark,
    typingIds,
    composerRev,
  ]);
  return (
    <>
      {profiles.map((p) => {
        // A read-only copy of a companion that runs on another computer never takes input here;
        // the desktop cat must address the companion where it lives instead.
        if (companionCopyIsReadOnly(cloud, p.id)) return null;
        const id = canonicalBotSessionId(p);
        return id ? <LocalCompanion key={p.id} id={p.id} name={p.name} sessionId={id} /> : null;
      })}
    </>
  );
}

export function MiniSidebarSync(props: Parameters<typeof PublishSidebar>[0]) {
  const [enabled, setEnabled] = useState(false);
  const viewed = useRef(props.viewed);
  viewed.current = props.viewed;
  const sessions = useRef(props.sessions);
  sessions.current = props.sessions;
  useEffect(() => {
    // Desktop-cat messages for companions on another computer go through this window's own
    // composer pipeline (device-link routing + durable outbox), exactly like typing in the chat.
    const stopDeliver = window.electronAPI.onCatMiniDeliver?.(async (request) => {
      // Loaded on first use: the composer pipeline is heavy and only needed once a message is sent.
      const { deliverFromDesktopCat } = await import('@/features/bots/catMiniDeliverBridge');
      return deliverFromDesktopCat(request, sessions.current);
    });
    const stopRecording = window.electronAPI.onCatMiniListening?.(setVoiceNoteRecording);
    const stopHome = window.electronAPI.onCatMiniHomeRequest?.(() =>
      desktopCatHome(viewed.current),
    );
    let active = true,
      changed = false;
    const off = window.electronAPI.onCatMiniVisible((value) => {
      changed = true;
      setDesktopCatAway(value, viewed.current);
      setEnabled(value);
    });
    void window.electronAPI
      .catMiniSwitch('read')
      .then((value) => {
        if (!active || changed) return;
        setDesktopCatAway(value, viewed.current);
        setEnabled(value);
      })
      .catch(() => {});
    return () => {
      stopDeliver?.();
      stopRecording?.();
      stopHome?.();
      setVoiceNoteRecording(null);
      setDesktopCatAway(false);
      active = false;
      off();
    };
  }, []);
  return enabled ? <PublishSidebar {...props} /> : null;
}
