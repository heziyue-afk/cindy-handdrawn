/**
 * companionSidebarVisibility — tracks whether a given companion's avatar is currently
 * visible inside the left sidebar (accounting for sidebar collapse, rail mode, search
 * hiding, section collapse, +N overflow, and scroll position inside the sidebar list).
 *
 * Used by `BotSessionContentHeader` so a live black-cat companion is rendered ONCE on
 * screen at any time: in the sidebar while visible there, and smoothly revealed beside
 * the conversation title when the sidebar is collapsed or scrolled past that companion.
 */
import { useEffect, useRef, useSyncExternalStore, type RefObject } from 'react';

export function companionPresenceKey(botId: string, deviceId?: string | null): string {
  return deviceId ? `${deviceId}::${botId}` : botId;
}

const instanceVisibility = new Map<string, Map<number, boolean>>();
const listeners = new Set<() => void>();
let nextInstanceId = 1;
let snapshotVersion = 0;

function notify(): void {
  snapshotVersion += 1;
  listeners.forEach((listener) => listener());
}

function isKeyVisible(key: string): boolean {
  const entries = instanceVisibility.get(key);
  if (!entries) return false;
  for (const visible of entries.values()) {
    if (visible) return true;
  }
  return false;
}

function setInstanceVisible(key: string, instanceId: number, visible: boolean, deferNotify = false): boolean {
  const prevVisible = isKeyVisible(key);
  let entries = instanceVisibility.get(key);
  if (!entries) {
    entries = new Map();
    instanceVisibility.set(key, entries);
  }
  entries.set(instanceId, visible);
  const changed = isKeyVisible(key) !== prevVisible;
  if (changed && !deferNotify) notify();
  return changed;
}

function removeInstance(key: string, instanceId: number): void {
  const entries = instanceVisibility.get(key);
  if (!entries) return;
  const prevVisible = isKeyVisible(key);
  entries.delete(instanceId);
  if (entries.size === 0) instanceVisibility.delete(key);
  if (isKeyVisible(key) !== prevVisible) notify();
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

const CLIPPING_OVERFLOW = new Set(['auto', 'scroll', 'hidden', 'clip', 'overlay']);

function findScrollAncestor(el: HTMLElement): HTMLElement | null {
  let cur: HTMLElement | null = el.parentElement;
  while (cur) {
    const style = window.getComputedStyle(cur);
    const overflowY = style.overflowY;
    if (overflowY === 'auto' || overflowY === 'scroll' || overflowY === 'overlay') {
      return cur;
    }
    cur = cur.parentElement;
  }
  return null;
}

function isElementVisibleInSidebar(el: HTMLElement, cachedSidebarEl?: HTMLElement | null): boolean {
  if (!el.isConnected) return false;
  if (el.closest('[hidden]')) return false;
  const rect = el.getBoundingClientRect();
  // Hidden / display:none / collapsed-to-zero / unmeasured JSDOM rects
  if (rect.width < 8 || rect.height < 8) return false;

  const vw = window.innerWidth || 0;
  const vh = window.innerHeight || 0;
  if (vw > 0 && vh > 0) {
    if (rect.right <= 4 || rect.left >= vw - 4 || rect.bottom <= 4 || rect.top >= vh - 4) {
      return false;
    }
  }

  const ownStyle = window.getComputedStyle(el);
  if (ownStyle.display === 'none' || ownStyle.visibility === 'hidden' || Number(ownStyle.opacity) < 0.05) {
    return false;
  }

  // Walk EVERY ancestor up to and including the sidebar container so nested scroll areas,
  // collapsed SectionCollapse (overflow:hidden; height:0), and collapsed sidebar frames
  // all immediately mark the companion invisible.
  const sidebarEl =
    cachedSidebarEl && cachedSidebarEl.isConnected
      ? cachedSidebarEl
      : el.closest<HTMLElement>('[data-plugin-ui-element="sidebar"]');
  let cur: HTMLElement | null = el.parentElement;
  while (cur) {
    const style = window.getComputedStyle(cur);
    if (cur.hidden || style.display === 'none' || style.visibility === 'hidden' || Number(style.opacity) < 0.05) {
      return false;
    }
    const isClip =
      cur === sidebarEl ||
      CLIPPING_OVERFLOW.has(style.overflowY) ||
      CLIPPING_OVERFLOW.has(style.overflowX);
    if (isClip) {
      const cr = cur.getBoundingClientRect();
      if (cr.width < 8 || cr.height < 8) return false;
      const visLeft = Math.max(rect.left, cr.left);
      const visRight = Math.min(rect.right, cr.right);
      const visTop = Math.max(rect.top, cr.top);
      const visBottom = Math.min(rect.bottom, cr.bottom);
      const visW = visRight - visLeft;
      const visH = visBottom - visTop;
      if (visW < rect.width * 0.35 || visH < rect.height * 0.35) {
        return false;
      }
    }
    if (cur === sidebarEl) break;
    cur = cur.parentElement;
  }

  return true;
}

interface RegisteredTarget {
  instanceId: number;
  key: string;
  el: HTMLElement;
  scrollRoot: HTMLElement | null;
  sidebarEl: HTMLElement | null;
}

const registeredTargets = new Map<number, RegisteredTarget>();
const dirtyTargets = new Set<number>();
let flushAllPending = false;
let scheduledFrame: number | null = null;

function flushScheduledEvaluations(): void {
  scheduledFrame = null;
  const targets = flushAllPending
    ? [...registeredTargets.values()]
    : [...dirtyTargets].map((id) => registeredTargets.get(id)).filter((t): t is RegisteredTarget => Boolean(t));
  flushAllPending = false;
  dirtyTargets.clear();
  let changed = false;
  for (const target of targets) {
    if (setInstanceVisible(target.key, target.instanceId, isElementVisibleInSidebar(target.el, target.sidebarEl), true)) {
      changed = true;
    }
  }
  if (changed) notify();
}

function scheduleEvaluate(instanceId?: number): void {
  if (instanceId === undefined) flushAllPending = true;
  else dirtyTargets.add(instanceId);
  if (scheduledFrame !== null) return;
  if (typeof window !== 'undefined' && typeof window.requestAnimationFrame === 'function') {
    scheduledFrame = window.requestAnimationFrame(flushScheduledEvaluations);
  } else {
    flushScheduledEvaluations();
  }
}

function cancelScheduledFlushIfEmpty(): void {
  if (registeredTargets.size > 0) return;
  if (scheduledFrame !== null && typeof window !== 'undefined' && typeof window.cancelAnimationFrame === 'function') {
    window.cancelAnimationFrame(scheduledFrame);
  }
  scheduledFrame = null;
  flushAllPending = false;
  dirtyTargets.clear();
}

interface SharedSidebarWatch {
  count: number;
  mo: MutationObserver | null;
  ro: ResizeObserver | null;
  onTransitionEnd: () => void;
}
const sidebarWatches = new Map<HTMLElement, SharedSidebarWatch>();

interface SharedScrollWatch {
  count: number;
  ro: ResizeObserver | null;
  onScroll: () => void;
}
const scrollWatches = new Map<HTMLElement, SharedScrollWatch>();

let windowWatchCount = 0;
const onWindowLayoutEvent = () => scheduleEvaluate();

function acquireSharedWatches(sidebarEl: HTMLElement | null, scrollRoot: HTMLElement | null): () => void {
  if (windowWatchCount === 0) {
    window.addEventListener('scroll', onWindowLayoutEvent, { capture: true, passive: true });
    window.addEventListener('resize', onWindowLayoutEvent, { passive: true });
  }
  windowWatchCount += 1;

  if (sidebarEl) {
    let entry = sidebarWatches.get(sidebarEl);
    if (!entry) {
      const trigger = () => scheduleEvaluate();
      const mo = typeof MutationObserver !== 'undefined' ? new MutationObserver(trigger) : null;
      mo?.observe(sidebarEl, {
        attributes: true,
        attributeFilter: ['hidden', 'class', 'style', 'aria-hidden'],
        subtree: true,
      });
      const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(trigger) : null;
      ro?.observe(sidebarEl);
      sidebarEl.addEventListener('transitionend', trigger);
      entry = { count: 0, mo, ro, onTransitionEnd: trigger };
      sidebarWatches.set(sidebarEl, entry);
    }
    entry.count += 1;
  }

  if (scrollRoot) {
    let entry = scrollWatches.get(scrollRoot);
    if (!entry) {
      const trigger = () => scheduleEvaluate();
      const ro = scrollRoot !== sidebarEl && typeof ResizeObserver !== 'undefined' ? new ResizeObserver(trigger) : null;
      ro?.observe(scrollRoot);
      scrollRoot.addEventListener('scroll', trigger, { passive: true });
      entry = { count: 0, ro, onScroll: trigger };
      scrollWatches.set(scrollRoot, entry);
    }
    entry.count += 1;
  }

  return () => {
    if (scrollRoot) {
      const entry = scrollWatches.get(scrollRoot);
      if (entry) {
        entry.count -= 1;
        if (entry.count <= 0) {
          entry.ro?.disconnect();
          scrollRoot.removeEventListener('scroll', entry.onScroll);
          scrollWatches.delete(scrollRoot);
        }
      }
    }
    if (sidebarEl) {
      const entry = sidebarWatches.get(sidebarEl);
      if (entry) {
        entry.count -= 1;
        if (entry.count <= 0) {
          entry.mo?.disconnect();
          entry.ro?.disconnect();
          sidebarEl.removeEventListener('transitionend', entry.onTransitionEnd);
          sidebarWatches.delete(sidebarEl);
        }
      }
    }
    windowWatchCount = Math.max(0, windowWatchCount - 1);
    if (windowWatchCount === 0) {
      window.removeEventListener('scroll', onWindowLayoutEvent, { capture: true });
      window.removeEventListener('resize', onWindowLayoutEvent);
    }
  };
}

/**
 * Registers a sidebar companion avatar element and tracks whether it is currently
 * visible within the sidebar viewport (handles scroll, collapse, rail, search hide).
 */
export function useReportSidebarCompanionVisibility(
  presenceKey: string | undefined,
  elementRef: RefObject<HTMLElement | null>,
): void {
  const idRef = useRef<number>(nextInstanceId++);

  useEffect(() => {
    if (!presenceKey) return;
    const el = elementRef.current;
    if (!el || typeof window === 'undefined') return;

    const instanceId = idRef.current;
    const scrollRoot = findScrollAncestor(el);
    const sidebarEl = el.closest<HTMLElement>('[data-plugin-ui-element="sidebar"]');

    registeredTargets.set(instanceId, { instanceId, key: presenceKey, el, scrollRoot, sidebarEl });
    setInstanceVisible(presenceKey, instanceId, isElementVisibleInSidebar(el, sidebarEl));

    const evaluateSelf = () => scheduleEvaluate(instanceId);
    const observers: Array<{ disconnect: () => void }> = [];
    if (typeof IntersectionObserver !== 'undefined') {
      const ioViewport = new IntersectionObserver(evaluateSelf, { threshold: [0, 0.35, 0.8] });
      ioViewport.observe(el);
      observers.push(ioViewport);
      if (scrollRoot) {
        const ioScroll = new IntersectionObserver(evaluateSelf, {
          root: scrollRoot,
          threshold: [0, 0.35, 0.8],
        });
        ioScroll.observe(el);
        observers.push(ioScroll);
      }
    }
    if (typeof ResizeObserver !== 'undefined') {
      const ro = new ResizeObserver(evaluateSelf);
      ro.observe(el);
      observers.push(ro);
    }
    const releaseShared = acquireSharedWatches(sidebarEl, scrollRoot);

    return () => {
      for (const obs of observers) obs.disconnect();
      releaseShared();
      registeredTargets.delete(instanceId);
      dirtyTargets.delete(instanceId);
      cancelScheduledFlushIfEmpty();
      removeInstance(presenceKey, instanceId);
    };
  }, [presenceKey, elementRef]);
}

export function useIsCompanionVisibleInSidebar(presenceKey: string | undefined): boolean {
  const version = useSyncExternalStore(
    subscribe,
    () => snapshotVersion,
    () => snapshotVersion,
  );
  void version;
  return presenceKey ? isKeyVisible(presenceKey) : false;
}

/** Test-only helpers to simulate sidebar visibility transitions deterministically in JSDOM. */
const TEST_INSTANCE_ID = -1;
export function setSidebarCompanionVisibleForTest(presenceKey: string, visible: boolean): void {
  setInstanceVisible(presenceKey, TEST_INSTANCE_ID, visible);
}
export function resetSidebarCompanionVisibilityForTest(): void {
  instanceVisibility.clear();
  notify();
}
