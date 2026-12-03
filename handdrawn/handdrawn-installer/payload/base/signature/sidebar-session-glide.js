// Move one painted copy between rows. When it lands, the row owns its ink again.
(() => {
  const rowSelector = '[data-session-id]:is([data-sidebar-session-row],[data-sidebar-navigation-row])';
  const themes = new Set(['d92864b9fa92b515766d7a49ef9844d2-local', '4b7d8f5592caeec44acbf155adabade0-local']);
  const motion = matchMedia('(prefers-reduced-motion: no-preference) and (forced-colors: none)');
  const lastRow = new WeakMap();
  let flight;

  function land() {
    if (!flight) return;
    flight.animation.onfinish = null;
    flight.animation.cancel();
    flight.frame.remove();
    flight.row.removeAttribute('data-peach-frame-destination');
    flight = undefined;
  }

  function inkBox(row) {
    const box = row.getBoundingClientRect();
    // The static ::after covers the padding box, including on bordered cards.
    return new DOMRect(box.x + row.clientLeft, box.y + row.clientTop, row.clientWidth, row.clientHeight);
  }

  function visibleInList(row, box) {
    const x = box.x + box.width / 2;
    return box.width > 0 && box.height > 0 &&
      [box.top + 2, box.bottom - 2].every(y => row.contains(document.elementFromPoint(x, y)));
  }

  function springFrames(from, to) {
    const dx = to.x + to.width / 2 - (from.x + from.width / 2);
    const dy = to.y + to.height / 2 - (from.y + from.height / 2);
    const length = Math.hypot(dx, dy);
    const unitX = dx / (length || 1), unitY = dy / (length || 1);
    const bow = Math.min(5, length * .10);
    const overshoot = Math.min(5, length * .11);
    const frames = [];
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

  function move(pane, previous, next) {
    if (!next || !motion.matches || !themes.has(document.documentElement.dataset.theme)) {
      land();
      return;
    }
    const ongoing = flight?.pane === pane;
    const from = ongoing ? flight.frame.getBoundingClientRect() : previous && inkBox(previous);
    const canStart = ongoing || (from && visibleInList(previous, from));
    land();
    if (!canStart || !from.width || !from.height) return;

    const to = inkBox(next);
    if (!visibleInList(next, to)) return;
    const dx = from.x - to.x, dy = from.y - to.y;
    const distance = Math.hypot(dx, dy);
    if (distance < 1 && Math.abs(from.width - to.width) < 1 && Math.abs(from.height - to.height) < 1) return;

    const frame = document.createElement('span');
    frame.setAttribute('aria-hidden', 'true');
    frame.setAttribute('data-peach-session-glider', '');
    const verticalTravel = (to.y - from.y) + (to.height - from.height) / 2;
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
      duration: Math.min(360, 275 + distance * .32), easing: 'linear', fill: 'both'
    });
    next.setAttribute('data-peach-frame-destination', '');
    flight = { pane, row: next, frame, animation };
    animation.onfinish = () => { if (flight?.animation === animation) land(); };
  }

  // Only selection attributes are observed. Streaming messages never enter this path.
  new MutationObserver(records => {
    const changes = new Map();
    for (const { target: row, oldValue } of records) {
      if (!row.matches(rowSelector)) continue;
      const pane = row.closest('aside');
      if (!pane) continue;
      const pair = changes.get(pane) || {};
      if (row.getAttribute('aria-current') === 'page') pair.next = row;
      else if (oldValue === 'page') pair.previous = row;
      changes.set(pane, pair);
    }
    for (const [pane, pair] of changes) {
      const previous = pair.previous || lastRow.get(pane);
      const next = pair.next || pane.querySelector(rowSelector + '[aria-current="page"]');
      if (next) lastRow.set(pane, next);
      else if (previous) lastRow.set(pane, previous);
      if (next !== previous) move(pane, previous, next);
    }
  }).observe(document.documentElement, { attributes: true, attributeFilter: ['aria-current'], attributeOldValue: true, subtree: true });

  document.addEventListener('scroll', e => {
    if (flight && e.target instanceof Node && e.target.contains(flight.row)) land();
  }, { capture: true, passive: true });
  window.addEventListener('resize', land);
  motion.addEventListener('change', () => { if (!motion.matches) land(); });
})();
