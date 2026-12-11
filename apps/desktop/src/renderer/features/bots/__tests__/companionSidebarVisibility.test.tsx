// @vitest-environment jsdom
import { act, cleanup, render } from '@testing-library/react';
import { useRef } from 'react';
import { afterEach, expect, it, vi } from 'vitest';
import {
  resetSidebarCompanionVisibilityForTest,
  useIsCompanionVisibleInSidebar,
  useReportSidebarCompanionVisibility,
} from '../companionSidebarVisibility';

function SidebarAvatar({ presenceKey }: { presenceKey: string }) {
  const ref = useRef<HTMLSpanElement>(null);
  useReportSidebarCompanionVisibility(presenceKey, ref);
  const visible = useIsCompanionVisibleInSidebar(presenceKey);
  return <span ref={ref} data-testid={presenceKey} data-visible={String(visible)} />;
}

afterEach(() => {
  cleanup();
  resetSidebarCompanionVisibilityForTest();
  vi.restoreAllMocks();
});

it('shares one MutationObserver per sidebar across companions and coalesces burst mutations into one rAF pass', () => {
  const observeCalls: Array<{ target: Node }> = [];
  const callbacks: MutationCallback[] = [];
  class FakeMutationObserver {
    constructor(private readonly cb: MutationCallback) {
      callbacks.push(cb);
    }
    observe(target: Node) {
      observeCalls.push({ target });
    }
    disconnect() {}
    takeRecords() {
      return [];
    }
  }
  const rafQueue: FrameRequestCallback[] = [];
  vi.stubGlobal('MutationObserver', FakeMutationObserver);
  vi.stubGlobal('IntersectionObserver', undefined);
  vi.stubGlobal('ResizeObserver', undefined);
  vi.spyOn(window, 'requestAnimationFrame').mockImplementation((cb) => {
    rafQueue.push(cb);
    return rafQueue.length;
  });
  vi.spyOn(window, 'cancelAnimationFrame').mockImplementation(() => {});

  const rectSpy = vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue({
    left: 10,
    top: 10,
    right: 50,
    bottom: 50,
    width: 40,
    height: 40,
    x: 10,
    y: 10,
    toJSON: () => ({}),
  } as DOMRect);

  const view = render(
    <div data-plugin-ui-element="sidebar">
      {['a', 'b', 'c', 'd', 'e'].map((id) => (
        <SidebarAvatar key={id} presenceKey={id} />
      ))}
    </div>,
  );

  // All 5 companion avatars share a single sidebar MutationObserver instead of 5 separate subtree observers.
  expect(observeCalls).toHaveLength(1);
  expect(view.getByTestId('a').getAttribute('data-visible')).toBe('true');

  rectSpy.mockClear();
  // Fire 10 rapid attribute mutations in the same frame; measurements should defer until a single rAF flush.
  for (let i = 0; i < 10; i++) {
    callbacks[0]([], {} as MutationObserver);
  }
  expect(rectSpy).not.toHaveBeenCalled();
  expect(rafQueue).toHaveLength(1);

  act(() => {
    rafQueue.shift()?.(16);
  });
  // Exactly one pass across the 5 targets (each checks el + sidebarEl = 2 rects => 10 calls total, not 10*10=100).
  expect(rectSpy).toHaveBeenCalledTimes(10);
});
