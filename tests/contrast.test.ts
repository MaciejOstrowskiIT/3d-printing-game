import { describe, expect, it } from 'vitest';
import css from '../src/styles/01-base.css?raw';
import progressCss from '../src/styles/06-progress.css?raw';
import endCss from '../src/styles/16-end.css?raw';
import endTsx from '../src/ui/components/End.tsx?raw';

/** Colour tokens from 01-base.css, resolved for each theme (`light-dark(a,b)` → a in light, b in dark). */
const root = css.slice(css.indexOf(':root{'), css.indexOf('}', css.indexOf(':root{')));
const tokens = (theme: 0 | 1) => {
  const out: Record<string, string> = {};
  for (const [, name, value] of root.matchAll(/--([\w-]+):([^;]+?)(?=;|$)/g)) {
    const ld = value.match(/^light-dark\((#[0-9a-f]+),\s*(#[0-9a-f]+)\)$/i);
    if (ld) out[name] = ld[1 + theme];
    else if (/^#[0-9a-f]+$/i.test(value)) out[name] = value;
  }
  return out;
};

const rgb = (hex: string) => {
  const h = hex.slice(1);
  const full = h.length === 3 ? [...h].map(c => c + c).join('') : h;
  return [0, 2, 4].map(i => parseInt(full.slice(i, i + 2), 16) / 255);
};
const lum = (hex: string) => {
  const [r, g, b] = rgb(hex).map(c => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
/** WCAG 2 contrast ratio. */
const contrast = (a: string, b: string) => {
  const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
};

const contrastStart = css.indexOf(':root[data-theme=contrast]{');
const contrastBlock = css.slice(contrastStart, css.indexOf('}', contrastStart));
const contrastTokens = () => {
  const out: Record<string, string> = {};
  for (const [, name, value] of contrastBlock.matchAll(/--([\w-]+):([^;]+?)(?=;|$)/g)) {
    if (/^#[0-9a-f]+$/i.test(value)) out[name] = value;
  }
  return out;
};

/** Text colour → the surfaces it is drawn on. Body text needs 4.5:1 (WCAG 1.4.3, level AA). */
const PAIRS: [string, string[]][] = [
  ['ink', ['bg', 'card', 'sub', 'orS', 'accS', 'badS']],
  ['mute', ['bg', 'card', 'sub']],
  ['acc', ['card', 'sub', 'accS']],
  ['bad', ['card', 'sub', 'badS']],
  ['orT', ['bg', 'card', 'sub', 'orS']],
];

describe('colour contrast of text tokens', () => {
  for (const [theme, name] of [[0, 'light'], [1, 'dark']] as const) {
    const tk = tokens(theme);
    for (const [fg, bgs] of PAIRS) for (const bg of bgs) {
      it(`${name}: --${fg} on --${bg} is at least 4.5:1`, () => {
        expect(tk[fg], `--${fg}`).toBeDefined();
        expect(tk[bg], `--${bg}`).toBeDefined();
        expect(contrast(tk[fg], tk[bg])).toBeGreaterThanOrEqual(4.5);
      });
    }
    it(`${name}: text on the orange buttons (also on hover) is at least 4.5:1`, () => {
      expect(contrast(tk.onOr, tk.or)).toBeGreaterThanOrEqual(4.5);
      expect(contrast(tk.onOr, tk.orD)).toBeGreaterThanOrEqual(4.5);
    });
  }

  const hc = contrastTokens();
  for (const [fg, bgs] of PAIRS) for (const bg of bgs) {
    it(`contrast: --${fg} on --${bg} is at least 4.5:1`, () => {
      expect(hc[fg], `--${fg}`).toBeDefined();
      expect(hc[bg], `--${bg}`).toBeDefined();
      expect(contrast(hc[fg], hc[bg])).toBeGreaterThanOrEqual(4.5);
    });
  }
  it('contrast: orange buttons (4.5:1) and UI borders (3:1) pass WCAG AA', () => {
    expect(contrast(hc.onOr, hc.or)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(hc.onOr, hc.orD)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(hc.line, hc.bg)).toBeGreaterThanOrEqual(3);
    expect(contrast(hc.line, hc.card)).toBeGreaterThanOrEqual(3);
  });
  it('the contrast formula matches known values', () => {
    expect(contrast('#000000', '#ffffff')).toBeCloseTo(21, 5);
    expect(contrast('#777777', '#ffffff')).toBeCloseTo(4.48, 2);
  });
});

/** Extracts `--token` names for `background` and `color` from a single CSS rule matching `selector`. */
const ruleTokenPair = (sheet: string, selector: string) => {
  const esc = selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const m = sheet.match(new RegExp(`${esc}\\{([^}]*)\\}`));
  if (!m) return null;
  const bg = m[1].match(/(?:^|;)background:var\(--([\w-]+)\)/)?.[1];
  const fg = m[1].match(/(?:^|;)color:var\(--([\w-]+)\)/)?.[1];
  return bg && fg ? { bg, fg } : null;
};

describe('end screen prestige actions', () => {
  it('assigns distinct primary and secondary classes without mixing .btn-main', () => {
    expect(endTsx).toMatch(/<PrestigeButton\s+class="end-primary big"\s*\/>/);
    expect(endTsx).toMatch(/<PrestigeButton\s+class="end-secondary big"\s+realistic\s*\/>/);
    expect(endTsx).not.toContain('btn-main');
  });

  it('keeps .end-actions .big sizing-only so secondary actions are not forced orange', () => {
    const m = progressCss.match(/\.end-actions \.big\{([^}]*)\}/);
    expect(m).not.toBeNull();
    expect(m![1]).not.toMatch(/background:|color:/);
  });

  const primary = ruleTokenPair(endCss, '.end .end-actions .end-primary');
  const primaryHover = ruleTokenPair(endCss, '.end .end-actions .end-primary:hover:not(:disabled)');
  const secondary = ruleTokenPair(endCss, '.end .end-actions .end-secondary');
  const secondaryHover = ruleTokenPair(endCss, '.end .end-actions .end-secondary:hover:not(:disabled)');

  it('uses visually distinct surfaces for primary and secondary actions', () => {
    expect(primary).not.toBeNull();
    expect(primaryHover).not.toBeNull();
    expect(secondary).not.toBeNull();
    expect(secondaryHover).not.toBeNull();
    expect(primary!.bg).not.toBe(secondary!.bg);
    expect(primaryHover!.bg).not.toBe(secondaryHover!.bg);
  });

  for (const [name, tk] of [
    ['light', tokens(0)],
    ['dark', tokens(1)],
    ['contrast', contrastTokens()],
  ] as const) {
    it(`${name}: primary and secondary prestige actions meet 4.5:1 at rest and on hover`, () => {
      for (const pair of [primary!, primaryHover!, secondary!, secondaryHover!]) {
        expect(tk[pair.fg], `--${pair.fg}`).toBeDefined();
        expect(tk[pair.bg], `--${pair.bg}`).toBeDefined();
        expect(contrast(tk[pair.fg], tk[pair.bg])).toBeGreaterThanOrEqual(4.5);
      }
    });
  }
});
