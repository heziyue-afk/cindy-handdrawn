const rowSelector = '[data-session-id]:is([data-sidebar-session-row], [data-sidebar-navigation-row])';
const activeRow = rowSelector + '[aria-current="page"]';

function inkBox(row: HTMLElement) {
  const box = row.getBoundingClientRect();
  return new DOMRect(box.x + row.clientLeft, box.y + row.clientTop, row.clientWidth, row.clientHeight);
}

function viewport(row: HTMLElement, pane: HTMLElement) {
  const bounds = pane.getBoundingClientRect();
  let top = Math.max(0, bounds.top), bottom = Math.min(innerHeight, bounds.bottom);
  for (let node = row.parentElement; node && node !== pane; node = node.parentElement) {
    if (getComputedStyle(node).overflowY === 'visible') continue;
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
  let detachedSession: string | undefined;
  let flight: { frame: HTMLElement; clip: HTMLElement; row: HTMLElement; animation: Animation; lastY: number } | undefined;
  let outside: 'above' | 'below' | undefined;

  function land() {
    if (!flight) return;
    flight.animation.onfinish = null;
    flight.animation.cancel();
    flight.clip.remove();
    flight.row.removeAttribute('data-peach-frame-destination');
    flight = undefined;
  }

  function move(next: HTMLElement | null, before: HTMLElement | null, entry?: 'above' | 'below') {
    let from = flight?.frame.getBoundingClientRect() ?? (before && inkBox(before));
    land();
    if (!next || !motion.matches) return;
    const to = inkBox(next);
    const view = viewport(next, pane);
    if (!to.width || !to.height || view.bottom <= view.top || to.bottom <= view.top || to.top >= view.bottom) return;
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
    frame.setAttribute('data-peach-session-glider', '');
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
    const animation = frame.animate(springFrames(from, to), {
      duration: Math.min(360, 275 + distance * .32), easing: 'linear', fill: 'both',
    });
    next.setAttribute('data-peach-frame-destination', '');
    flight = { frame, clip, row: next, animation, lastY: to.y };
    animation.onfinish = () => { if (flight?.animation === animation) land(); };
  }

  const visibility = new IntersectionObserver(entries => {
    for (const event of entries) {
      if (event.target !== previous || !previous) continue;
      if (!event.isIntersecting || event.intersectionRatio === 0) {
        const view = viewport(previous, pane);
        outside = event.boundingClientRect.top < view.top ? 'above' : 'below';
        land();
      } else if (outside && !document.hidden) {
        move(previous, null, outside);
        outside = undefined;
      }
    }
  }, { threshold: [0, .01] });

  function observeRow(next: HTMLElement | null) {
    visibility.disconnect();
    previous = next;
    if (next) {
      outside = undefined;
      visibility.observe(next);
    }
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
    next ??= pane.querySelector<HTMLElement>(activeRow);
    if (next !== previous || next !== before) {
      if (previous && !pane.contains(previous)) detachedSession = previous.dataset.sessionId;
      const remounted = detachedSession && next?.dataset.sessionId === detachedSession;
      move(next, before, outside ?? (remounted ? 'above' : undefined));
      if (next) detachedSession = undefined;
      observeRow(next);
    }
  });

  function sync() {
    observer.disconnect();
    visibility.disconnect();
    land();
    // The theme CSS supplies the ink only for the two handdrawn palettes.
    if (motion.matches && getComputedStyle(pane).getPropertyValue('--peach-session-ink').trim()) {
      observeRow(pane.querySelector<HTMLElement>(activeRow));
      observer.observe(pane, { subtree: true, childList: true, attributes: true, attributeOldValue: true, attributeFilter: ['aria-current'] });
    }
  }

  const theme = new MutationObserver(sync);
  theme.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
  motion.addEventListener('change', sync);
  function onScroll(event: Event) {
    if (!flight || !(event.target instanceof Node) || !event.target.contains(flight.row)) return;
    const y = inkBox(flight.row).y;
    flight.frame.style.top = (parseFloat(flight.frame.style.top) + y - flight.lastY) + 'px';
    flight.lastY = y;
  }
  pane.addEventListener('scroll', onScroll, true);
  window.addEventListener('resize', land);
  function onVisibilityChange() {
    if (document.hidden) land();
    else if (previous && motion.matches && getComputedStyle(pane).getPropertyValue('--peach-session-ink').trim()) {
      move(previous, null, outside ?? 'above');
      outside = undefined;
    }
  }
  document.addEventListener('visibilitychange', onVisibilityChange);
  sync();
  return () => {
    theme.disconnect();
    visibility.disconnect();
    observer.disconnect();
    motion.removeEventListener('change', sync);
    pane.removeEventListener('scroll', onScroll, true);
    window.removeEventListener('resize', land);
    document.removeEventListener('visibilitychange', onVisibilityChange);
    land();
  };
}
