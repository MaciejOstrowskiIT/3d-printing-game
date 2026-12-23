import type { Page } from '@playwright/test';

// Movement of "stable" interactive elements. CLS only sees shifts the browser attributes to visible movement of
// content; this compares positions of the same buttons before and after a user action or an async game update, so a
// tab bar that slides, a Print button that drops or a card that is pushed away from under the finger is caught even
// when the shift score stays small.
/** x, y = centre of the element in page coordinates (viewport coordinates for fixed/sticky parts), so scrolling and
 *  scale pulses do not count as movement. */
export interface Box { x: number; y: number; vx: number; vy: number; w: number; h: number; nav: boolean }
export type Snapshot = Record<string, Box>;
export interface Move { key: string; dx: number; dy: number; dw: number; dh: number; nav: boolean }

/** Runs in the page. Identity = role + visible name with digits masked (counters change) + ordinal among equals. */
export const snapshotStable = (page: Page): Promise<Snapshot> => page.evaluate(() => {
  const out: Record<string, { x: number; y: number; vx: number; vy: number; w: number; h: number; nav: boolean }> = {};
  const seen: Record<string, number> = {};
  const els = document.querySelectorAll<HTMLElement>('button, [role=tab], [role=button], a[href], input, select');
  for (const el of els) {
    const r = el.getBoundingClientRect();
    if (r.width < 4 || r.height < 4 || r.bottom < 0 || r.top > innerHeight || r.right < 0 || r.left > innerWidth) continue;
    const cs = getComputedStyle(el);
    if (cs.visibility === 'hidden' || cs.display === 'none') continue;
    // Elements inside a scrolling list or a running animation have no stable position by design.
    if (el.closest('[aria-hidden=true], dialog:not([open]), [class*=toast], [role=status], [role=alert]')) continue;
    // Undo every scroll above the element (window and inner scrollers) unless a fixed/sticky part pins it to the viewport.
    let pinned = false, ox = scrollX, oy = scrollY;
    for (let p: HTMLElement | null = el; p; p = p.parentElement) {
      const pos = getComputedStyle(p).position;
      if (pos === 'fixed' || pos === 'sticky') pinned = true;
      // The page scroller is already in scrollX/scrollY: counting it again made every window scroll look like movement.
      if (p !== el && p !== document.scrollingElement) { ox += p.scrollLeft; oy += p.scrollTop; }
    }
    // A form field is named by its <label> (for= or wrapping); unnamed fields were told apart only by DOM order, so a new
    // field earlier in the page made two different inputs look like one that jumped.
    const label = (el as HTMLInputElement).labels?.[0]?.textContent;
    const name = (el.getAttribute('aria-label') || label || el.textContent || el.getAttribute('title') || '').trim().replace(/\s+/g, ' ').replace(/\d[\d.,\s]*/g, '#').slice(0, 40);
    // Pinned and flowing controls are counted apart: a HUD panel and a card can hold buttons with the same name.
    const base = `${el.getAttribute('role') ?? el.tagName.toLowerCase()}:${name}${pinned ? ' (pinned)' : ''}`;
    const n = seen[base] = (seen[base] ?? 0) + 1;
    out[`${base}#${n}`] = {
      x: Math.round((r.x + r.width / 2 + ox) * 10) / 10, y: Math.round((r.y + r.height / 2 + oy) * 10) / 10, vx: Math.round((r.x + r.width / 2) * 10) / 10, vy: Math.round((r.y + r.height / 2) * 10) / 10, w: Math.round(r.width * 10) / 10, h: Math.round(r.height * 10) / 10,
      // "Stable" = pinned to the viewport (HUD, dock). Controls in the normal flow legitimately reflow when a card above them opens.
      nav: pinned,
    };
  }
  return out;
});

const byName = (s: Snapshot) => {
  const groups: Record<string, Box[]> = {};
  for (const [key, box] of Object.entries(s)) (groups[key.replace(/#\d+$/, '')] ??= []).push(box);
  return groups;
};
/** Same place in page or viewport coordinates. */
const near = (p: Box, q: Box, tol: number) =>
  Math.min(Math.abs(q.x - p.x), Math.abs(q.vx - p.vx)) <= tol && Math.min(Math.abs(q.y - p.y), Math.abs(q.vy - p.vy)) <= tol;

/** Pure comparison. `navTol` px for navigation chrome, `contentTol` px for everything else. */
export function compareSnapshots(a: Snapshot, b: Snapshot, navTol = 1.5, contentTol = 12): Move[] {
  const moves: Move[] = [];
  const groupsA = byName(a), groupsB = byName(b);
  for (const [key, p] of Object.entries(a)) {
    // Equal names are told apart by their order only. When one of them appears or goes (the first of two "Are you
    // sure?" buttons reverts), the order names other controls: a control that still stands where it was has not moved.
    const name = key.replace(/#\d+$/, '');
    const was = groupsA[name], now = groupsB[name] ?? [];
    let q = b[key];
    if (was.length !== now.length) {
      const [few, many] = was.length < now.length ? [was, now] : [now, was];
      if (few.every(x => many.some(y => near(x, y, p.nav ? navTol : contentTol)))) continue;
      q ??= now[0];
    }
    if (!q) continue;
    // A sticky bar on its way to the edge: the scroll moved it part of the way, then it stuck. Page and viewport
    // movement then point in opposite directions and add up to the scroll distance.
    if (p.nav && q.nav && p.w === q.w && p.h === q.h && Math.abs(q.x - p.x) <= navTol && (q.y - p.y) * (q.vy - p.vy) < 0) continue;
    // Moved only if neither frame explains it: a scrolled element is still in page coordinates, a stuck bar in viewport ones.
    const dx = Math.min(Math.abs(q.x - p.x), Math.abs(q.vx - p.vx)) * Math.sign(q.x - p.x || 1), dy = Math.min(Math.abs(q.y - p.y), Math.abs(q.vy - p.vy)) * Math.sign(q.y - p.y || 1), dw = q.w - p.w, dh = q.h - p.h;
    const tol = p.nav ? navTol : contentTol;
    if (Math.abs(dx) > tol || Math.abs(dy) > tol || (p.nav && (Math.abs(dw) > 8 || Math.abs(dh) > 8))) {
      moves.push({ key, dx: Math.round(dx * 10) / 10, dy: Math.round(dy * 10) / 10, dw: Math.round(dw * 10) / 10, dh: Math.round(dh * 10) / 10, nav: p.nav });
    }
  }
  return moves;
}
