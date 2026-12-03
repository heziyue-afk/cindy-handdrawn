const rowSelector = '[data-session-id]:is([data-sidebar-session-row], [data-sidebar-navigation-row])';
const activeRow = rowSelector + '[aria-current="page"]';

function inkBox(row: HTMLElement) {
  const box = row.getBoundingClientRect();
  return new DOMRect(box.x + row.clientLeft, box.y + row.clientTop, row.clientWidth, row.clientHeight);
}

function visible(row: HTMLElement, box: DOMRect) {
  const x = box.x + box.width / 2;
  return box.width > 0 && box.height > 0 &&
    [box.top + 2, box.bottom - 2].every(y => row.contains(document.elementFromPoint(x, y)));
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
  let flight: { frame: HTMLElement; row: HTMLElement; animation: Animation } | undefined;

  function land() {
    if (!flight) return;
    flight.animation.onfinish = null;
    flight.animation.cancel();
    flight.frame.remove();
    flight.row.removeAttribute('data-peach-frame-destination');
    flight = undefined;
  }

  function move(next: HTMLElement | null, before: HTMLElement | null) {
    const from = flight?.frame.getBoundingClientRect() ?? (before && inkBox(before));
    const hasOrigin = flight || (before && from && visible(before, from));
    land();
    if (!next || !hasOrigin || !from || !motion.matches) return;
    const to = inkBox(next);
    if (!visible(next, to)) return;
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
    pane.append(frame);
    const origin = frame.getBoundingClientRect();
    frame.style.left = (to.x - origin.x) + 'px';
    frame.style.top = (to.y - origin.y) + 'px';
    const animation = frame.animate(springFrames(from, to), {
      duration: Math.min(360, 275 + distance * .32), easing: 'linear', fill: 'both',
    });
    next.setAttribute('data-peach-frame-destination', '');
    flight = { frame, row: next, animation };
    animation.onfinish = land;
  }

  const observer = new MutationObserver(records => {
    let before = previous;
    let next: HTMLElement | null = null;
    let changed = false;
    for (const { target, oldValue } of records) {
      if (!(target instanceof HTMLElement) || !target.matches(rowSelector)) continue;
      changed = true;
      if (target.matches(activeRow)) next = target;
      else if (oldValue === 'page') before = target;
    }
    if (!changed) return;
    next ??= pane.querySelector<HTMLElement>(activeRow);
    previous = next;
    if (next !== before) move(next, before);
  });

  function sync() {
    observer.disconnect();
    land();
    // The theme CSS supplies the ink only for the two handdrawn palettes.
    if (motion.matches && getComputedStyle(pane).getPropertyValue('--peach-session-ink').trim()) {
      previous = pane.querySelector<HTMLElement>(activeRow);
      observer.observe(pane, { subtree: true, attributes: true, attributeOldValue: true, attributeFilter: ['aria-current'] });
    }
  }

  const theme = new MutationObserver(sync);
  theme.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
  motion.addEventListener('change', sync);
  function onScroll(event: Event) {
    if (flight && event.target instanceof Node && event.target.contains(flight.row)) land();
  }
  pane.addEventListener('scroll', onScroll, true);
  window.addEventListener('resize', land);
  sync();
  return () => {
    theme.disconnect();
    observer.disconnect();
    motion.removeEventListener('change', sync);
    pane.removeEventListener('scroll', onScroll, true);
    window.removeEventListener('resize', land);
    land();
  };
}
