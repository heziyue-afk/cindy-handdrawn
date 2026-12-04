import { useMemo, useSyncExternalStore } from 'react';

type Field = 'permission' | 'model' | 'effort' | 'directory';
export const modelChoiceKey = (provider: string | null | undefined, model: string) =>
  JSON.stringify([provider ?? '', model]);

/** Record the requested value only after an accepted write. Preserve the caller's return type. */
export function afterComposerChoice<T extends void | boolean | Promise<void | boolean>>(result: T, accept: () => void): T {
  if (result instanceof Promise) {
    void result.then(applied => { if (applied !== false) accept(); }, () => {});
  } else if (result !== false) {
    accept();
  }
  return result;
}

/** A keyed draft/task remembers its own explicit choices. An unkeyed draft lives with the editor. */
export function useComposerChoice(scope: string | null | undefined, field: Field) {
  const store = useMemo(() => {
    const key = scope ? 'composer.explicit-choice.v1.' + JSON.stringify([scope, field]) : null;
    let value: string | null = null;
    const listeners = new Set<() => void>();
    const restore = () => {
      if (key) {
        try { value = localStorage.getItem(key); } catch { /* Keep the in-memory choice. */ }
      }
    };
    restore();
    const read = () => value;
    const subscribe = (notify: () => void) => {
      listeners.add(notify);
      const onStorage = (event: StorageEvent) => { if (event.key === key || event.key === null) { restore(); notify(); } };
      if (key) window.addEventListener('storage', onStorage);
      return () => {
        listeners.delete(notify);
        if (key) window.removeEventListener('storage', onStorage);
      };
    };
    const confirm = (next: string) => {
      if (scope === undefined) return;
      value = next;
      if (key) {
        try { localStorage.setItem(key, next); } catch { /* Storage can be unavailable in a private window. */ }
      }
      listeners.forEach(notify => notify());
    };
    return { read, subscribe, confirm };
  }, [scope, field]);
  return [useSyncExternalStore(store.subscribe, store.read), store.confirm] as const;
}
