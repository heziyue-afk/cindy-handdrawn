/**
 * useCompanionLiveCatPreference — optional global override to render ALL companions
 * with the live WebGL2 2D SDF Cindy Black Cat avatar (Settings → 外观 → 回复动效).
 *
 * Defaults to `false` so individual companions keep their own avatars unless they
 * explicitly pick the built-in「极简黑猫」live avatar in their companion avatar picker
 * (`cindy://avatar/live/blackcat`), or the user explicitly turns on this global override.
 * Existing `'on'` / `'off'` values in localStorage remain fully compatible.
 */
import { useCallback, useEffect, useState } from 'react';

const STORAGE_KEY = 'bots.liveSdfCat';

let memoryValue: boolean | null = null;
const listeners = new Set<() => void>();
let storageSubscribed = false;

function parse(raw: string | null): boolean | null {
  if (raw === 'on') return true;
  if (raw === 'off') return false;
  return null;
}

function read(): boolean {
  if (memoryValue !== null) return memoryValue;
  try {
    const parsed = parse(localStorage.getItem(STORAGE_KEY));
    if (parsed !== null) return (memoryValue = parsed);
  } catch {
    // ignore storage failures
  }
  return false;
}

function write(next: boolean): void {
  memoryValue = next;
  listeners.forEach((fn) => fn());
  try {
    if (next) localStorage.setItem(STORAGE_KEY, 'on');
    else localStorage.removeItem(STORAGE_KEY);
  } catch {
    // ignore storage failures
  }
}

function onStorage(e: StorageEvent): void {
  if (e.key !== STORAGE_KEY) return;
  memoryValue = parse(e.newValue) ?? false;
  listeners.forEach((fn) => fn());
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  if (!storageSubscribed) {
    try {
      memoryValue = parse(localStorage.getItem(STORAGE_KEY));
    } catch {
      // ignore
    }
    window.addEventListener('storage', onStorage);
    storageSubscribed = true;
  }
  return () => {
    listeners.delete(listener);
    if (listeners.size === 0 && storageSubscribed) {
      window.removeEventListener('storage', onStorage);
      storageSubscribed = false;
    }
  };
}

export function useCompanionLiveCatPreference(): {
  enabled: boolean;
  setEnabled: (next: boolean) => void;
} {
  const [enabled, setValue] = useState<boolean>(read);
  const setEnabled = useCallback((next: boolean) => write(next), []);
  useEffect(() => {
    const sync = () => setValue(read());
    const unsub = subscribe(sync);
    sync();
    return unsub;
  }, []);
  return { enabled, setEnabled };
}
