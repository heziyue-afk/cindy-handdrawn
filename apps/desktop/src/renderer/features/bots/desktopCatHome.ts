import { useEffect, useSyncExternalStore } from 'react';
import type { MiniHomeReply } from '../../../shared/catMini';
import { miniCompanions } from '../cc-agent/sidebar/miniRowStatus';

/**
 * The desktop cat and the in-app live cat are the same creature: while the desktop cat is out,
 * the in-app cat it flew out of keeps its slot but is not drawn, and it reappears when the
 * desktop cat swims home. Main asks this module where that cat sits to animate between them.
 */
let hiddenKey: string | null = null;
let pendingKey: string | null = null;
/** One-shot choice of which cat flies out next (set from that companion's own menu). */
let preferredKey: string | null = null;
let away = false;
const listeners = new Set<() => void>();
function emit() {
  for (const listener of listeners) listener();
}
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};

function visibleRect(el: Element) {
  const rect = el.getBoundingClientRect();
  if (rect.width < 4 || rect.height < 4) return null;
  if (
    rect.right <= 0 ||
    rect.bottom <= 0 ||
    rect.left >= window.innerWidth ||
    rect.top >= window.innerHeight
  )
    return null;
  return rect;
}
function catElements() {
  return [...document.querySelectorAll<HTMLElement>('[data-mini-cat-key]')];
}
const idOf = (key: string) => {
  try {
    return (JSON.parse(key) as [string | null, string])[1];
  } catch {
    return null;
  }
};

/** The companion cat the desktop cat represents: the one in view, else the first visible one. */
export function pickDesktopCatKey(viewedSessionId?: string | null): string | null {
  const visible = catElements().filter((el) => visibleRect(el));
  const key = (el: HTMLElement) => el.dataset.miniCatKey ?? null;
  if (preferredKey && (visible.some((el) => key(el) === preferredKey) || miniCompanions().some((c) => c.key === preferredKey)))
    return preferredKey;
  const viewed = viewedSessionId
    ? visible.find((el) => idOf(key(el) ?? '') === viewedSessionId)
    : undefined;
  if (viewed) return key(viewed);
  if (visible[0]) return key(visible[0]);
  const companions = miniCompanions();
  return (
    companions.find((c) => viewedSessionId && idOf(c.key) === viewedSessionId)?.key ??
    companions[0]?.key ??
    null
  );
}

/** Reply to main: where the represented cat is drawn now (client CSS px), if on screen. */
export function desktopCatHome(viewedSessionId?: string | null): MiniHomeReply {
  const key = hiddenKey ?? pickDesktopCatKey(viewedSessionId);
  if (!hiddenKey) pendingKey = key;
  if (!key || document.visibilityState !== 'visible') return { key, rect: null };
  const el = catElements().find((item) => item.dataset.miniCatKey === key && visibleRect(item));
  if (!el) return { key, rect: null };
  // Measure the cat itself rather than its slot so sizes match the desktop rendering.
  const pet = (el.firstElementChild as HTMLElement | null) ?? el;
  const rect = visibleRect(pet) ?? el.getBoundingClientRect();
  const accent = el.dataset.companionCatAccent === 'pink' ? 'pink' : 'red';
  return {
    key,
    accent,
    rect: { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2, size: rect.width },
  };
}

export function setDesktopCatAway(next: boolean, viewedSessionId?: string | null) {
  away = next;
  const key = next ? (hiddenKey ?? pendingKey ?? pickDesktopCatKey(viewedSessionId)) : null;
  pendingKey = null;
  preferredKey = null;
  if (key === hiddenKey) return;
  hiddenKey = key;
  emit();
}

/**
 * The desktop cat can be restored at launch before any in-app cat is drawn; once the chat
 * column renders, settle which cat is the one that is out so it never shows twice.
 */
export function ensureDesktopCatKey(viewedSessionId?: string | null) {
  if (!away || hiddenKey) return;
  const key = pickDesktopCatKey(viewedSessionId);
  if (!key) return;
  hiddenKey = key;
  emit();
}

/** The next fly-out leaves from this companion's cat (e.g. chosen in its sidebar menu). */
export function preferDesktopCatKey(key: string | null) {
  if (!away) preferredKey = key;
}

/** True when this in-app cat is currently out on the desktop. */
export function useDesktopCatAway(key: string | null | undefined) {
  useEffect(() => {
    if (key) ensureDesktopCatKey();
  }, [key]);
  return useSyncExternalStore(subscribe, () => !!key && hiddenKey === key);
}

export function resetDesktopCatHomeForTests() {
  hiddenKey = null;
  pendingKey = null;
  preferredKey = null;
  away = false;
  emit();
}

function isEditableComposerElement(el: Element | null): el is HTMLElement {
  if (!(el instanceof HTMLElement)) return false;
  if (el.matches('.ProseMirror[contenteditable="true"], [contenteditable="true"]')) return true;
  if (el.tagName === 'TEXTAREA') return true;
  if (el.tagName === 'INPUT') {
    const type = ((el as HTMLInputElement).type || 'text').toLowerCase();
    return type === 'text' || type === 'search' || type === '';
  }
  return false;
}

/**
 * Screen-aligned client point (CSS px inside the main window) of the active chat composer caret
 * or composer box, used so the floating desktop cat turns its head and ear toward where the user
 * is actually typing in any quadrant of the screen.
 */
export function activeMainComposerPoint(): { x: number; y: number } | null {
  if (typeof document === 'undefined' || document.visibilityState !== 'visible') return null;

  const active = document.activeElement;
  if (isEditableComposerElement(active)) {
    const ar = visibleRect(active);
    if (ar) {
      // Try exact selection caret rect inside ProseMirror / contenteditable first.
      if (active.isContentEditable && typeof window !== 'undefined') {
        try {
          const sel = window.getSelection();
          if (sel && sel.rangeCount > 0 && active.contains(sel.anchorNode)) {
            const range = sel.getRangeAt(0).cloneRange();
            range.collapse(false);
            const cr = range.getClientRects()[0] ?? range.getBoundingClientRect();
            if (
              cr &&
              Number.isFinite(cr.left) &&
              Number.isFinite(cr.top) &&
              cr.height > 0 &&
              (cr.left !== 0 || cr.top !== 0)
            ) {
              const x = Math.min(ar.right, Math.max(ar.left, cr.left + cr.width / 2));
              const y = Math.min(ar.bottom, Math.max(ar.top, cr.top + cr.height / 2));
              return { x, y };
            }
          }
        } catch {
          // Fall back to the composer bounding box centre.
        }
      }
      return { x: ar.left + ar.width / 2, y: ar.top + ar.height / 2 };
    }
  }

  // Fallback when focus momentarily left the editor during the typing listening hold:
  // locate the visible ProseMirror chat composer (or textarea).
  const editors = [
    ...document.querySelectorAll<HTMLElement>('.ProseMirror[contenteditable="true"]'),
    ...document.querySelectorAll<HTMLElement>('textarea'),
  ];
  for (const el of editors) {
    const r = visibleRect(el);
    if (r) return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
  }
  return null;
}
