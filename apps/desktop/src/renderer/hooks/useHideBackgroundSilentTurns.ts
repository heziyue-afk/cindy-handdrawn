import { useSyncExternalStore } from 'react';

const storageKey = 'chat.hideBackgroundSilentTurns';
const listeners = new Set<() => void>();
let stored: boolean | undefined;

function getSnapshot(): boolean {
  try {
    return stored ??= window.localStorage.getItem(storageKey) !== 'false';
  } catch {
    return stored ?? true;
  }
}

function subscribe(listener: () => void) {
  const onStorage = (event: StorageEvent) => {
    if (event.key !== null && event.key !== storageKey) return;
    stored = undefined;
    listener();
  };
  listeners.add(listener);
  window.addEventListener('storage', onStorage);
  return () => {
    listeners.delete(listener);
    window.removeEventListener('storage', onStorage);
  };
}

function setEnabled(enabled: boolean): void {
  stored = enabled;
  try {
    window.localStorage.setItem(storageKey, String(enabled));
  } catch {
  }
  listeners.forEach(listener => listener());
}

export function useHideBackgroundSilentTurns() {
  const enabled = useSyncExternalStore(subscribe, getSnapshot, () => true);
  return { enabled, setEnabled };
}
