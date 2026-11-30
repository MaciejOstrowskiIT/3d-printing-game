/** The in-page audit shared by the phone and the desktop walkthrough specs. It runs inside the page (page.evaluate), so it
 *  must not use anything from this file's scope. `taps` turns the tap-target checks off for a mouse-driven screen. */
/** Runs in the page: the things the issue asks to check, found by measuring. */
export function audit(opts: { taps: boolean } = { taps: true }) {
  const out: { kind: string; detail: string }[] = [];
  const W = window.innerWidth;
  const doc = document.documentElement;
  if (doc.scrollWidth > W + 1) out.push({ kind: 'horizontal-scroll', detail: `scrollWidth ${doc.scrollWidth} > ${W}` });
  const name = (e: Element) => e.tagName.toLowerCase() + (e.id ? '#' + e.id : '') + (e.className && typeof e.className === 'string' ? '.' + e.className.trim().split(/\s+/).slice(0, 2).join('.') : '') +
    ' "' + (e.textContent ?? '').trim().replace(/\s+/g, ' ').slice(0, 24) + '"';
  const visible = (e: Element) => {
    const r = e.getBoundingClientRect();
    if (r.width === 0 || r.height === 0) return false;
    const cs = getComputedStyle(e);
    return cs.visibility !== 'hidden' && cs.display !== 'none' && cs.opacity !== '0';
  };
  const modal = document.querySelector('dialog[open]');
  const scope: ParentNode = modal ?? document;
  for (const e of opts.taps ? scope.querySelectorAll('button, a[href], input, select, summary, [role=button], [role=tab]') : []) {
    if (!visible(e) || (e as HTMLButtonElement).disabled) continue;
    if (e.closest('[inert]') || (!modal && document.querySelector('dialog[open]')?.contains(e) === false && false)) continue;
    const r = e.getBoundingClientRect();
    if (r.right < 0 || r.left > W) continue;
    if (e instanceof HTMLInputElement && (e.type === 'checkbox' || e.type === 'radio') && e.closest('label')) continue; // the label is the target
    if (Math.max(r.width, r.height) < 24 || Math.min(r.width, r.height) < 44 && Math.max(r.width, r.height) < 44) out.push({ kind: 'small-target', detail: `${name(e)} ${Math.round(r.width)}×${Math.round(r.height)}` });
    else if (r.height < 44 && r.width < 44) out.push({ kind: 'small-target', detail: `${name(e)} ${Math.round(r.width)}×${Math.round(r.height)}` });
    else if (r.height < 40) out.push({ kind: 'short-target', detail: `${name(e)} ${Math.round(r.width)}×${Math.round(r.height)}` });
  }
  for (const e of scope.querySelectorAll('*')) {
    if (!(e instanceof HTMLElement) || !visible(e) || e.closest('svg') || e.matches('.sr-only')) continue;
    const r = e.getBoundingClientRect();
    // Chip rows that scroll sideways on purpose (research branches) may extend past the screen.
    const scrolls = (() => { for (let p = e.parentElement; p; p = p.parentElement) if (/auto|scroll/.test(getComputedStyle(p).overflowX) && p.scrollWidth > p.clientWidth) return true; return false; })();
    if (r.right > W + 1 && r.left < W && !scrolls) out.push({ kind: 'beyond-screen', detail: `${name(e)} right ${Math.round(r.right)}` });
    const cs = getComputedStyle(e);
    if (e.scrollWidth > e.clientWidth + 1 && e.clientWidth > 0 && /hidden|clip/.test(cs.overflowX) && cs.textOverflow !== 'ellipsis' && !e.matches('.meter, .meter *')) {
      out.push({ kind: 'clipped-text', detail: `${name(e)} content ${e.scrollWidth} > box ${e.clientWidth}` });
    }
  }
  // Fixed bars covering the content: the HUD and the dock must not overlap each other.
  const hud = document.querySelector('.hud')?.getBoundingClientRect(), dock = document.querySelector('.dock')?.getBoundingClientRect();
  if (hud && dock && dock.height > 0 && hud.bottom > dock.top) out.push({ kind: 'hud-over-dock', detail: `hud bottom ${Math.round(hud.bottom)} > dock top ${Math.round(dock.top)}` });
  return out;
}
