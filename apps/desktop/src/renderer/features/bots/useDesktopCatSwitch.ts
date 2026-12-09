import { useEffect, useState } from 'react';
import { isSecondaryWindow } from '@/lib/secondaryWindow';

/**
 * 桌面悬浮黑猫开关：属于「动态伙伴」的设置。开启时聊天栏里的黑猫游出到桌面，关闭时游回原位。
 * `delayMs` lets a popover close first so the in-app cat is visible when it leaves.
 */
export function useDesktopCatSwitch() {
  const api = typeof window !== 'undefined' ? window.electronAPI : undefined;
  const supported = !isSecondaryWindow() && typeof api?.catMiniSwitch === 'function';
  const [on, setOn] = useState(false);
  useEffect(() => {
    if (!supported) return;
    let live = true;
    const read = () =>
      void api!
        .catMiniSwitch('read')
        .then((value) => {
          if (live) setOn(value);
        })
        .catch(() => {});
    read();
    const off = api!.onCatMiniVisible?.(read);
    return () => {
      live = false;
      off?.();
    };
  }, [supported, api]);
  const toggle = (next: boolean, delayMs = 0) => {
    if (!supported || next === on) return;
    setOn(next);
    const run = () => void api!.catMiniSwitch('toggle').then(setOn).catch(() => setOn(!next));
    if (delayMs > 0) window.setTimeout(run, delayMs);
    else run();
  };
  return { supported, on, toggle };
}
