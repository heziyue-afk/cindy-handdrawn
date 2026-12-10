export type CompanionCatState =
  | 'idle'
  | 'listening'
  | 'thinking'
  | 'replying'
  | 'voice'
  | 'searching'
  | 'working'
  | 'awaiting'
  | 'error'
  | 'done'
  | 'unread'
  | 'offline';
export type MiniSidebarRow = {
  sessionId: string;
  id: string;
  deviceId?: string;
  current: boolean;
  companion?: string;
  /** The companion's main chat has a reply beyond the user's read position. */
  unread?: boolean;
  rowStatus: string;
  cat: CompanionCatState;
  local: boolean;
  title: string;
  preview?: string;
  compactDetail: string;
  lastActivityAt: number;
  phase: 'idle' | 'running' | 'needs-interaction' | 'completed' | 'error';
};
export type MiniTask = MiniSidebarRow;

export function miniTodos(rows: MiniTask[]) {
  const running = rows.filter(
    (row) =>
      row.phase === 'running' ||
      row.rowStatus === 'queued' ||
      row.rowStatus === 'auto-continue' ||
      (!!row.companion && ['thinking', 'searching', 'working', 'replying'].includes(row.cat)),
  );
  const unread = rows.filter((row) => !!row.companion && row.unread === true);
  return {
    running,
    unread,
    count: new Set([...running, ...unread].map((row) => row.sessionId)).size,
  };
}

const ZERO_WIDTH_RE = /[\u200B-\u200D\u2060\uFEFF]/g;
const BARE_URL_RE = /\b(?:https?|cindy-media|cindy|file|mailto):\/\/[^\s)>\]」》"'`]+|\blibrary:[^\s)>\]」》"'`]+/gi;

/**
 * Turns a companion's raw latest assistant reply (possibly Markdown with links, images, headings,
 * or code fences) into a clean 1-2 line plain-text summary for the desktop cat's To Read list.
 */
export function formatMiniUnreadSummary(raw: string | null | undefined, maxChars = 110): string {
  if (!raw || typeof raw !== 'string') return '';
  let text = raw.replace(ZERO_WIDTH_RE, '').replace(/\r\n?/g, '\n');
  let hadImage = false;
  let hadCode = false;

  // Strip Markdown images ![alt](url)
  text = text.replace(/!\[[^\]]*\]\([^)]*\)/g, () => {
    hadImage = true;
    return ' ';
  });
  // Convert Markdown links [label](url) -> label (unless label itself is just a URL)
  text = text.replace(/\[([^\]]+)\]\([^)]*\)/g, (_match, label: string) => {
    const cleanLabel = label.trim();
    if (!cleanLabel || /^(?:https?|cindy-media|cindy|file|mailto):\/\//i.test(cleanLabel)) return ' ';
    return cleanLabel;
  });
  // Collapse fenced code blocks (keep very short single-line snippets, replace big blocks with space)
  text = text.replace(/```[^\n]*\n?([\s\S]*?)```/g, (_match, body: string) => {
    hadCode = true;
    const single = body.replace(/\s+/g, ' ').trim();
    return single.length > 0 && single.length <= 36 ? ` ${single} ` : ' ';
  });
  // Unwrap inline code backticks
  text = text.replace(/`([^`]+)`/g, '$1');
  // Strip bare URLs / managed media links
  text = text.replace(BARE_URL_RE, ' ');
  // Strip HTML tags
  text = text.replace(/<\/?[a-zA-Z][^>]*>/g, ' ');
  // Strip per-line Markdown structural prefixes (headings, quotes, bullets, numbered lists, rules)
  text = text
    .split('\n')
    .map((line) =>
      line
        .replace(/^\s*[-*_]{3,}\s*$/, '')
        .replace(/^\s*(?:#{1,6}\s+|>\s*|[-*+]\s+|\d+[.)]\s+)+/, '')
        .trim(),
    )
    .filter(Boolean)
    .join(' ');
  // Strip Markdown inline emphasis while preserving snake_case identifiers
  text = text
    .replace(/\*\*|__|~~/g, '')
    .replace(/\*([^*]+)\*/g, '$1')
    .replace(/(^|[\s(（[【「『,，。!！?？:：;；])_([^_\s][^_]*?)_(?=$|[\s)）\]】」』,，。!！?？:：;；])/g, '$1$2');
  // Clean empty parens/brackets left behind after removing URLs/images
  text = text.replace(/\(\s*\)|（\s*）|\[\s*\]|【\s*】/g, '');
  text = text.replace(/\s+/g, ' ').trim();

  if (!text) {
    if (hadImage) return '[图片]';
    if (hadCode) return '[代码]';
    return '';
  }
  if (text.length > maxChars) {
    return text.slice(0, Math.max(1, maxChars - 1)).trimEnd() + '…';
  }
  return text;
}
export type MiniOffset = { dx: number; dy: number };
export type MiniView = {
  petX?: number;
  dark?: boolean;
  /** Collar palette of the in-app cat this desktop cat flew out of. */
  accent?: 'red' | 'pink';
  /** Screen DIP offset (composer - cat, y down) while the player is typing in the main window. */
  listenOffset?: MiniOffset | null;
  owner: number;
  available: boolean;
  tasks: MiniTask[];
};
/** Screen-space DIP point plus the rendered cat size (px) at that point. */
export type MiniFlightPoint = { x: number; y: number; size: number };
/**
 * One cross-window journey of the single black cat. The desktop window keeps the cat at a fixed
 * spot inside itself and moves as a whole; `from`/`to` are the cat centre on screen. A missing
 * endpoint means the in-app cat is not on screen, so the cat condenses/evaporates in place.
 */
export type MiniFlight = {
  id: number;
  direction: 'out' | 'home';
  from: MiniFlightPoint | null;
  to: MiniFlightPoint | null;
};
/** Cat centre inside the desktop window (CSS px) and the cat's natural size. */
export const MINI_LAYOUT = {
  width: 380,
  height: 380,
  petY: 84,
  petSize: 76,
  /** Hit width around the cat used for edge clamping. */
  hitWidth: 126,
} as const;
/** Minimum transparent breathing room kept between any surface and the window edge. */
export const MINI_EDGE = 26;
export const MINI_EVENT = 'cat-mini:action';
export const MINI_SWITCH = 'cat-mini:switch';
export type MiniHomeReply = {
  key: string | null;
  /** Cat centre and size in CSS px of the main window's client area. */
  rect: { x: number; y: number; size: number } | null;
  accent?: 'red' | 'pink';
};
/** A voice note already stored in this computer's media library, ready to attach. */
export type MiniDeliverFile = {
  id: string;
  name: string;
  path: string;
  url: string;
  ext: string;
  size: number;
  mimeType: string;
};
/**
 * A message the desktop cat asks the main window to send exactly like its own composer would:
 * the composer pipeline routes companions that live on another computer over the device link.
 */
export type MiniDeliverRequest = {
  sessionId: string;
  deviceId: string | null;
  text: string;
  file?: MiniDeliverFile;
};
export type MiniDeliverResult = { ok: true } | { ok: false; error: string };

/** Turns a rejected desktop-cat send into a short message that says what to do next. */
export function miniSendErrorText(error: unknown, voice = false): string {
  const raw = error instanceof Error ? error.message : typeof error === 'string' ? error : '';
  // Electron wraps handler errors: "Error invoking remote method 'x': Error: <message>".
  const inner = raw.replace(/^Error invoking remote method '[^']*':\s*/, '').replace(/^(?:\w*Error):\s*/, '').trim();
  const fallback = voice ? '发送失败，可重发语音' : '发送失败，草稿已保留';
  if (!inner || inner.length > 80) return fallback;
  return voice ? inner + '（可重发语音）' : inner + '（草稿已保留）';
}
export interface MiniBridge {
  /** Flight requests from the main process (opening, returning home, or re-targeting). */
  onFlight(listener: (flight: MiniFlight) => void): () => void;
  /** Desktop cursor offset from the cat centre (DIP, y down), sent only when it changes. */
  onCursor(listener: (dx: number, dy: number) => void): () => void;
  /** Main-window composer offset from the cat centre (DIP, y down) while typing there, or null. */
  onListenOffset(listener: (offset: MiniOffset | null) => void): () => void;
  /** Per-frame desktop position of the cat centre during a flight. */
  fly(id: number, x: number, y: number): void;
  /** The flight finished visually; main may hand the cat back or settle the window. */
  landed(id: number): Promise<void>;
  /** Peek at a flight that was queued before this renderer subscribed. */
  pendingFlight(): Promise<MiniFlight | null>;
  view(): Promise<MiniView>;
  subscribe(listener: (view: MiniView) => void): () => void;
  focus(): Promise<void>;
  onBlur(listener: () => void): () => void;
  ready(): Promise<void>;
  shape(rects: { x: number; y: number; width: number; height: number }[]): Promise<void>;
  voice(owner: number, id: string, audio: ArrayBuffer): Promise<string>;
  listening(owner: number, id: string | null): Promise<void>;
  drag(phase: 'start' | 'move' | 'end', x: number, y: number): void;
  disable(): Promise<void>;
  open(owner: number, id: string): Promise<void>;
  send(owner: number, id: string | null, text: string): Promise<string>;
}

/** Saved anchors keep their original meaning: left edge of a 122px cat column and window top. */
const ANCHOR_HALF = 61;
const ANCHOR_WIDTH = ANCHOR_HALF * 2;
const clampInt = (v: number, min: number, max: number) => Math.round(Math.min(max, Math.max(min, v)));
/**
 * Pure layout of the desktop cat window for a saved anchor. The window keeps a fixed size for its
 * whole life so no animation ever depends on resizing a transparent native window.
 */
export function layoutCatMini(anchorIn: { x: number; y: number } | undefined, area: { x: number; y: number; width: number; height: number }) {
  const width = Math.min(MINI_LAYOUT.width, area.width);
  const height = Math.min(MINI_LAYOUT.height, area.height);
  const p = anchorIn ?? { x: area.x + area.width - 242, y: area.y + area.height - height - 22 };
  const anchor = {
    x: clampInt(p.x, area.x, area.x + area.width - ANCHOR_WIDTH),
    y: clampInt(p.y, area.y, area.y + area.height - height),
  };
  const x = clampInt(anchor.x + ANCHOR_HALF - width / 2, area.x, area.x + area.width - width);
  const petX = anchor.x + ANCHOR_HALF - x;
  return { anchor, petX, bounds: { x, y: anchor.y, width, height } };
}
