/* Release Manager layout probe — dependency-free, idempotent.
 * Load with Playwright `page.addInitScript({ path })` or paste into a browser console / javascript tool.
 * Exposes window.__rmProbe: start(), shifts(), snapshot(selectors?), diff(a, b, opts?), invariants(opts?).
 * All outputs are plain JSON so they can cross the page/test boundary.
 */
(function () {
  if (typeof window === 'undefined' || window.__rmProbe) return;

  const INTERACTIVE = 'a[href],button,input,select,textarea,summary,[role=button],[role=link],[role=tab],[role=menuitem],[tabindex]:not([tabindex="-1"])';
  const recorded = [];
  let observer = null;

  function describe(el) {
    if (!el || el.nodeType !== 1) return null;
    if (el.id) return '#' + el.id;
    const testId = el.getAttribute('data-testid');
    if (testId) return '[data-testid="' + testId + '"]';
    const parts = [];
    let node = el;
    while (node && node.nodeType === 1 && parts.length < 4) {
      let part = node.tagName.toLowerCase();
      if (node.classList.length) part += '.' + Array.from(node.classList).slice(0, 2).join('.');
      const parent = node.parentElement;
      if (parent) {
        const same = Array.from(parent.children).filter((c) => c.tagName === node.tagName);
        if (same.length > 1) part += ':nth-of-type(' + (same.indexOf(node) + 1) + ')';
      }
      parts.unshift(part);
      if (node.id) break;
      node = parent;
    }
    return parts.join(' > ');
  }

  function label(el) {
    const text = (el.getAttribute('aria-label') || el.textContent || el.getAttribute('title') || '').trim();
    return text.replace(/\s+/g, ' ').slice(0, 40);
  }

  function visible(el) {
    const r = el.getBoundingClientRect();
    if (r.width === 0 && r.height === 0) return false;
    const cs = getComputedStyle(el);
    return cs.visibility !== 'hidden' && cs.display !== 'none' && Number(cs.opacity) > 0;
  }

  function box(el) {
    const r = el.getBoundingClientRect();
    return { x: Math.round(r.x * 10) / 10, y: Math.round(r.y * 10) / 10, w: Math.round(r.width * 10) / 10, h: Math.round(r.height * 10) / 10 };
  }

  function elements(selectors) {
    const list = selectors && selectors.length ? selectors.flatMap((s) => Array.from(document.querySelectorAll(s))) : Array.from(document.querySelectorAll(INTERACTIVE));
    return Array.from(new Set(list)).filter(visible);
  }

  const api = {
    start() {
      if (observer || typeof PerformanceObserver === 'undefined') return !!observer;
      try {
        observer = new PerformanceObserver((list) => {
          for (const e of list.getEntries()) {
            recorded.push({
              value: Math.round(e.value * 10000) / 10000,
              hadRecentInput: e.hadRecentInput,
              time: Math.round(e.startTime),
              sources: (e.sources || []).map((s) => ({ node: describe(s.node), from: s.previousRect && { y: s.previousRect.y, h: s.previousRect.height }, to: s.currentRect && { y: s.currentRect.y, h: s.currentRect.height } })),
            });
          }
        });
        observer.observe({ type: 'layout-shift', buffered: true });
        return true;
      } catch (_) {
        return false; // layout-shift entries are Chromium-only
      }
    },

    shifts(opts) {
      const min = (opts && opts.min) || 0;
      return recorded.filter((s) => s.value >= min);
    },

    snapshot(selectors) {
      const out = {};
      const seen = {};
      for (const el of elements(selectors)) {
        let key = describe(el) + ' "' + label(el) + '"';
        seen[key] = (seen[key] || 0) + 1;
        if (seen[key] > 1) key += ' #' + seen[key];
        out[key] = box(el);
      }
      return out;
    },

    diff(a, b, opts) {
      const tol = (opts && opts.tolerancePx) != null ? opts.tolerancePx : 2;
      const changes = [];
      for (const key of Object.keys(a)) {
        const p = a[key];
        const q = b[key];
        if (!q) { changes.push({ element: key, change: 'disappeared' }); continue; }
        const d = { dx: q.x - p.x, dy: q.y - p.y, dw: q.w - p.w, dh: q.h - p.h };
        if (Object.values(d).some((v) => Math.abs(v) > tol)) changes.push(Object.assign({ element: key, change: 'moved' }, d));
      }
      for (const key of Object.keys(b)) if (!a[key]) changes.push({ element: key, change: 'appeared' });
      return changes;
    },

    invariants(opts) {
      const o = Object.assign({ minTarget: 24, clipTolerancePx: 1, ignoreOverlap: [] }, opts || {});
      const doc = document.documentElement;
      const result = { viewport: { w: innerWidth, h: innerHeight }, overflowX: [], clippedText: [], overlaps: [], offscreen: [], smallTargets: [] };

      if (doc.scrollWidth > doc.clientWidth + o.clipTolerancePx) {
        for (const el of document.body.querySelectorAll('*')) {
          const r = el.getBoundingClientRect();
          if (r.right > doc.clientWidth + o.clipTolerancePx && visible(el) && getComputedStyle(el).position !== 'fixed') {
            result.overflowX.push({ element: describe(el), right: Math.round(r.right) });
            if (result.overflowX.length >= 10) break;
          }
        }
      }

      for (const el of document.body.querySelectorAll('*')) {
        if (!visible(el) || !el.childNodes.length) continue;
        const hasText = Array.from(el.childNodes).some((n) => n.nodeType === 3 && n.textContent.trim());
        if (!hasText) continue;
        const cs = getComputedStyle(el);
        const clipsX = cs.overflowX !== 'visible' && el.scrollWidth > el.clientWidth + o.clipTolerancePx;
        const clipsY = cs.overflowY !== 'visible' && cs.overflowY !== 'auto' && cs.overflowY !== 'scroll' && el.scrollHeight > el.clientHeight + o.clipTolerancePx;
        if (clipsX || clipsY) {
          const ellipsis = cs.textOverflow === 'ellipsis';
          result.clippedText.push({ element: describe(el), text: label(el), axis: clipsX ? 'x' : 'y', intentionalEllipsis: ellipsis });
          if (result.clippedText.length >= 20) break;
        }
      }

      const inter = elements().filter((el) => !o.ignoreOverlap.some((s) => el.closest(s)));
      const boxes = inter.map((el) => ({ el, r: el.getBoundingClientRect() }));
      for (let i = 0; i < boxes.length; i++) {
        const { el, r } = boxes[i];
        if (r.right < 0 || r.bottom < 0 || r.left > innerWidth || r.top > doc.scrollHeight) result.offscreen.push(describe(el));
        if ((r.width < o.minTarget || r.height < o.minTarget) && !el.closest('p,li')) result.smallTargets.push({ element: describe(el), w: Math.round(r.width), h: Math.round(r.height) });
        for (let j = i + 1; j < boxes.length; j++) {
          const s = boxes[j].r;
          if (el.contains(boxes[j].el) || boxes[j].el.contains(el)) continue;
          const ox = Math.min(r.right, s.right) - Math.max(r.left, s.left);
          const oy = Math.min(r.bottom, s.bottom) - Math.max(r.top, s.top);
          if (ox > 2 && oy > 2) {
            const cx = Math.max(r.left, s.left) + ox / 2, cy = Math.max(r.top, s.top) + oy / 2;
            const top = document.elementFromPoint(cx, cy);
            result.overlaps.push({ a: describe(el), b: describe(boxes[j].el), area: Math.round(ox * oy), onTop: top ? describe(top) : null });
            if (result.overlaps.length >= 20) break;
          }
        }
      }
      return result;
    },
  };

  window.__rmProbe = api;
})();
