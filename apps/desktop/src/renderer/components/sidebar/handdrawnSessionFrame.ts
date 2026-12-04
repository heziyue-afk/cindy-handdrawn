const rowSelector = '[data-session-id]:is([data-sidebar-session-row], [data-sidebar-navigation-row])';
const activeRow = rowSelector + '[aria-current="page"]';

function inkBox(row: HTMLElement) {
  const box = row.getBoundingClientRect();
  return new DOMRect(box.x + row.clientLeft, box.y + row.clientTop, row.clientWidth, row.clientHeight);
}

function viewport(row: HTMLElement, pane: HTMLElement, travel = false) {
  const bounds = pane.getBoundingClientRect();
  let top = Math.max(0, bounds.top), bottom = Math.min(innerHeight, bounds.bottom);
  for (let node = row.parentElement; node && node !== pane; node = node.parentElement) {
    const overflow = getComputedStyle(node).overflowY;
    // SectionCollapse clips its own contents, but the travelling sibling is mounted
    // on the pane. Only the shared scrollport and its ancestors can clip its route.
    if (travel && !['auto', 'scroll', 'overlay'].includes(overflow)) continue;
    travel = false;
    if (overflow === 'visible') continue;
    const y = node.getBoundingClientRect().top + node.clientTop;
    top = Math.max(top, y);
    bottom = Math.min(bottom, y + node.clientHeight);
  }
  return { top, bottom };
}

function springFrames(from: DOMRect, to: DOMRect) {
  const dx = to.x + to.width / 2 - (from.x + from.width / 2);
  const dy = to.y + to.height / 2 - (from.y + from.height / 2);
  const length = Math.hypot(dx, dy);
  const unitX = dx / (length || 1), unitY = dy / (length || 1);
  const bow = Math.min(5, length * .10);
  const overshoot = Math.min(5, length * .11);
  const frames: Keyframe[] = [];
  // The first 16 intervals carry the frame past the row. The last 8 ease it back.
  // Sample once per selection; the compositor only interpolates transforms.
  for (let i = 0; i <= 24; i++) {
    const travel = Math.min(i / 16, 1);
    const approach = 1 - (1 - travel) ** 2;
    const settle = Math.max(0, (i - 16) / 8);
    const rebound = approach - settle * settle * (3 - 2 * settle);
    const arc = Math.sin(Math.PI * approach);
    const stretch = Math.min(1, length / 32) * arc;
    const squash = Math.min(1, length / 32) * rebound ** 5;
    const width = from.width + (to.width - from.width) * approach - 3 * stretch + 3 * squash;
    const height = from.height + (to.height - from.height) * approach + 2 * stretch - 2 * squash;
    const x = -dx * (1 - approach) + unitX * overshoot * rebound - unitY * bow * arc;
    const y = -dy * (1 - approach) + unitY * overshoot * rebound + unitX * bow * arc;
    // Scale about the visual center while retaining the existing top-left transform origin.
    const left = x + (to.width - width) / 2, top = y + (to.height - height) / 2;
    frames.push({ transform: `translate3d(${left}px,${top}px,0) scale(${width / to.width},${height / to.height})` });
  }
  return frames;
}

export function watchHanddrawnSessionFrame(pane: HTMLElement) {
  const motion = window.matchMedia('(prefers-reduced-motion: no-preference) and (forced-colors: none)');
  let previous = pane.querySelector<HTMLElement>(activeRow);
  let previousId = previous?.dataset.sessionId;
  let lastBox: DOMRect | undefined;
  let flight: { frame: HTMLElement; clip: HTMLElement; row: HTMLElement; animation: Animation; resting: Animation; deadline: number } | undefined;
  let inputBox: DOMRect | undefined;
  let outside: 'above' | 'below' | undefined;

  function land() {
    if (!flight) return;
    window.clearTimeout(flight.deadline);
    flight.animation.onfinish = null;
    flight.animation.oncancel = null;
    flight.animation.cancel();
    flight.resting.cancel();
    flight.clip.remove();
    flight = undefined;
  }

  function visible(row: HTMLElement, box: DOMRect) {
    if (!box.width || !box.height || getComputedStyle(row).visibility !== 'visible') return false;
    const bounds = viewport(row, pane);
    return bounds.bottom > bounds.top && box.bottom > bounds.top && box.top < bounds.bottom;
  }

  function move(next: HTMLElement | null, before: HTMLElement | null, entry?: 'above' | 'below', arrival = false) {
    let from: DOMRect | null | undefined = flight?.frame.getBoundingClientRect() ?? inputBox ?? (before && inkBox(before));
    inputBox = undefined;
    if (!from?.width || !from.height) from = lastBox;
    land();
    const outline = next?.querySelector<HTMLElement>(':scope > [data-peach-session-outline]');
    if (!next || !outline || !motion.matches || !getComputedStyle(pane).getPropertyValue('--peach-session-ink').trim()) return;
    const to = inkBox(next);
    if (!visible(next, to)) return;
    const view = viewport(next, pane, true);
    // A cold window has no previous row. Give the first selection a local arrival
    // instead of dropping the motion or inventing a route from a previous run.
    if (arrival || !from?.width || !from.height) {
      const offset = Math.min(12, to.height / 4);
      from = new DOMRect(to.x, to.y + (to.y + offset < view.bottom ? offset : -offset), to.width, to.height);
      entry = undefined;
      arrival = true;
    }
    if (!entry && from && from.height) {
      if (from.bottom <= view.top) entry = 'above';
      else if (from.top >= view.bottom) entry = 'below';
    }
    if (entry) {
      const y = entry === 'above' ? Math.min(view.top, to.y - 14) : Math.max(view.bottom - to.height, to.y + 14);
      from = new DOMRect(to.x, y, to.width, to.height);
    }
    if (!from?.width || !from.height) return;
    const distance = Math.hypot(to.x - from.x, to.y - from.y);
    if (distance < 1 && Math.abs(from.width - to.width) < 1 && Math.abs(from.height - to.height) < 1) return;

    const frame = document.createElement('span');
    frame.setAttribute('aria-hidden', 'true');
    frame.setAttribute('data-peach-session-glider', arrival ? 'cold-arrival' : 'row-travel');
    const verticalTravel = to.y + to.height / 2 - from.y - from.height / 2;
    if (Math.abs(verticalTravel) >= 2.5 * Math.max(32, (from.height + to.height) / 2)) {
      frame.dataset.peachTail = verticalTravel > 0 ? 'top' : 'bottom';
    }
    frame.style.width = to.width + 'px';
    frame.style.height = to.height + 'px';
    const clip = document.createElement('span');
    clip.setAttribute('aria-hidden', 'true');
    clip.style.cssText = 'position:absolute;inset:0 0 auto;pointer-events:none;overflow:hidden;z-index:2';
    pane.append(clip);
    clip.style.top = (view.top - clip.getBoundingClientRect().top) + 'px';
    clip.style.height = (view.bottom - view.top) + 'px';
    clip.append(frame);
    const origin = frame.getBoundingClientRect();
    frame.style.left = (to.x - origin.x) + 'px';
    frame.style.top = (to.y - origin.y) + 'px';
    const duration = arrival ? 125 : Math.min(230, 175 + distance * .22);
    started = true;
    const animation = frame.animate(springFrames(from, to), {
      duration, easing: 'linear', fill: 'both',
    });
    // Without a fill mode this temporary effect expires even if a finish event is lost.
    const resting = outline.animate([{ opacity: 0 }, { opacity: 0 }], { duration });
    const deadline = window.setTimeout(() => { if (flight?.animation === animation) land(); }, duration + 60);
    flight = { frame, clip, row: next, animation, resting, deadline };
    animation.oncancel = animation.onfinish = () => { if (flight?.animation === animation) land(); };
  }

  const visibility = new IntersectionObserver(entries => {
    for (const event of entries) {
      if (event.target !== previous || !previous) continue;
      if (event.boundingClientRect.width) lastBox = event.boundingClientRect;
      if (!event.isIntersecting || event.intersectionRatio === 0) {
        const view = viewport(previous, pane);
        outside = event.boundingClientRect.top < view.top ? 'above' : 'below';
        land();
      } else {
        outside = undefined;
        if (!started) restoreIfReady();
      }
    }
  }, { threshold: [0, .01] });

  function observeRow(next: HTMLElement | null) {
    visibility.disconnect();
    previous = next;
    if (next) {
      previousId = next.dataset.sessionId;
      lastBox = inkBox(next);
      outside = undefined;
      visibility.observe(next);
    }
  }

  // The same conversation can be visible under both Pinned and a project. React's
  // mutation order is not the user's choice of row.
  let inputRow: HTMLElement | null = null;
  function resolveActive(candidate: HTMLElement | null) {
    if (inputRow?.matches(activeRow) && pane.contains(inputRow) && visible(inputRow, inkBox(inputRow))) return inputRow;
    if (candidate && visible(candidate, inkBox(candidate))) return candidate;
    return Array.from(pane.querySelectorAll<HTMLElement>(activeRow)).find(row => visible(row, inkBox(row))) ?? candidate;
  }

  const observer = new MutationObserver(records => {
    let before = previous;
    let next: HTMLElement | null = null;
    let changed = false;
    for (const { type, target, oldValue, addedNodes } of records) {
      if (type === 'childList') {
        if (previous && !pane.contains(previous)) changed = true;
        for (const node of addedNodes) {
          if (!(node instanceof HTMLElement)) continue;
          const row = node.matches(activeRow) ? node : node.querySelector<HTMLElement>(activeRow);
          if (row) { changed = true; next = row; }
        }
        continue;
      }
      if (!(target instanceof HTMLElement) || !target.matches(rowSelector)) continue;
      changed = true;
      if (target.matches(activeRow)) next = target;
      else if (oldValue === 'page') before = target;
    }
    if (!changed) return;
    next = resolveActive(next ?? pane.querySelector<HTMLElement>(activeRow));
    if (next !== previous || next !== before) {
      if (next && (next.dataset.sessionId !== previousId || (inputRow === next && before !== next && previous !== next))) {
        move(next, before, outside, !previousId);
      } else if (flight && next && flight.row.dataset.sessionId === next.dataset.sessionId) {
        // React may replace a selected list row while its contents load. Keep the compositor timeline.
        const outline = next.querySelector<HTMLElement>(':scope > [data-peach-session-outline]');
        if (outline && flight.resting.effect instanceof KeyframeEffect) {
          flight.row = next;
          flight.resting.effect.target = outline;
          alignFlight();
        } else land();
      } else land();
      observeRow(next);
    }
  });

  let restoreFrame = 0;
  let started = false;
  function restoreIfReady() {
    cancelAnimationFrame(restoreFrame);
    if (started || !motion.matches || document.hidden) return;
    restoreFrame = requestAnimationFrame(() => {
      const row = resolveActive(pane.querySelector<HTMLElement>(activeRow));
      if (started || !row || flight || !visible(row, inkBox(row)) || !getComputedStyle(pane).getPropertyValue('--peach-session-ink').trim()) return;
      move(row, null, undefined, true);
    });
  }
  const onSheetLoad = (event: Event) => {
    if (!started && event.target instanceof HTMLLinkElement && event.target.relList.contains('stylesheet')) restoreIfReady();
  };
  document.addEventListener('load', onSheetLoad, true);
  function sync() {
    observer.disconnect();
    visibility.disconnect();
    land();
    // The theme CSS supplies the ink only for the two handdrawn palettes.
    if (motion.matches) {
      observeRow(resolveActive(pane.querySelector<HTMLElement>(activeRow)));
      restoreIfReady();
      observer.observe(pane, { subtree: true, childList: true, attributes: true, attributeOldValue: true, attributeFilter: ['aria-current'] });
    }
  }

  // Theme hydration may install its CSS after mount without changing data-theme again.
  // Check the ink when moving; don't permanently disable the observer on the first paint.
  const theme = new MutationObserver(changes => {
    if (changes.some(change => change.oldValue !== document.documentElement.dataset.theme)) sync();
  });
  theme.observe(document.documentElement, { attributes: true, attributeOldValue: true, attributeFilter: ['data-theme'] });
  motion.addEventListener('change', sync);
  function rememberOrigin(event: Event) {
    inputRow = event.target instanceof Element ? event.target.closest<HTMLElement>(rowSelector) : null;
    inputBox = previous?.isConnected ? inkBox(previous) : undefined;
  }
  function alignFlight() {
    if (!flight || !flight.row.isConnected) return;
    const { row, clip, frame } = flight;
    const to = inkBox(row), view = viewport(row, pane, true), bounds = clip.getBoundingClientRect();
    if (!visible(row, to)) { land(); return; }
    clip.style.top = ((parseFloat(clip.style.top) || 0) + view.top - bounds.top) + 'px';
    clip.style.height = (view.bottom - view.top) + 'px';
    frame.style.left = (to.x - bounds.left) + 'px';
    frame.style.top = (to.y - view.top) + 'px';
    frame.style.width = to.width + 'px';
    frame.style.height = to.height + 'px';
  }
  function onScroll(event: Event) {
    inputBox = undefined;
    if (flight && event.target instanceof Node && event.target.contains(flight.row)) alignFlight();
  }
  pane.addEventListener('pointerdown', rememberOrigin, true);
  pane.addEventListener('keydown', rememberOrigin, true);
  pane.addEventListener('scroll', onScroll, true);
  window.addEventListener('resize', alignFlight);
  const onVisibilityChange = () => { if (document.hidden) land(); else restoreIfReady(); };
  document.addEventListener('visibilitychange', onVisibilityChange);
  sync();
  return () => {
    cancelAnimationFrame(restoreFrame);
    document.removeEventListener('load', onSheetLoad, true);
    theme.disconnect();
    visibility.disconnect();
    observer.disconnect();
    motion.removeEventListener('change', sync);
    pane.removeEventListener('scroll', onScroll, true);
    pane.removeEventListener('pointerdown', rememberOrigin, true);
    pane.removeEventListener('keydown', rememberOrigin, true);
    window.removeEventListener('resize', alignFlight);
    document.removeEventListener('visibilitychange', onVisibilityChange);
    land();
  };
}
