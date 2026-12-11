import { readFileSync } from 'node:fs';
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
const lum = (color: number[]) => {
  const [r, g, b] = color.map(c => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
/** WCAG 2 contrast ratio. */
const ratio = (a: number[], b: number[]) => {
  const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
};
const contrast = (a: string, b: string) => ratio(rgb(a), rgb(b));

const themeStyles = (name: string) => readFileSync(new URL(`../src/styles/${name}.css`, import.meta.url), 'utf8');
const shellCss = themeStyles('02-shell');
const responsiveCss = themeStyles('05-responsive');
const workshopCss = themeStyles('12-workshop-line');
const extrasCss = themeStyles('13-extras');
const debugCss = themeStyles('13-debug-menu');
const notificationCss = themeStyles('15-notifications');

function rule(sheet: string, selector: string) {
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const declarations = sheet.match(new RegExp(`(?:^|[},])\\s*${escaped}\\s*\\{([^}]*)\\}`, 'm'))?.[1];
  if (!declarations) throw new Error(`Missing CSS rule for ${selector}`);
  return new Map(declarations.split(';').map(declaration => {
    const [property, value] = declaration.split(':');
    return [property.trim(), value?.trim()] as const;
  }));
}

function mix(foreground: number[], background: number[], opacity: number) {
  return foreground.map((channel, i) => channel * opacity + background[i] * (1 - opacity));
}

/** Resolves the colour forms used by the component rules below. */
function paint(value: string | undefined, tk: Record<string, string>, backdrop?: number[]): number[] {
  const token = value?.match(/^var\(--([\w-]+)\)$/)?.[1];
  const hex = token ? tk[token] : value;
  if (hex && /^#(?:[\da-f]{3}|[\da-f]{6})$/i.test(hex)) return rgb(hex);

  const overlay = value?.match(/^rgb\(\s*(\d+)\s+(\d+)\s+(\d+)\s*\/\s*([\d.]+)\s*\)$/);
  if (overlay && backdrop) {
    const channels = overlay.slice(1, 4).map(channel => Number(channel) / 255);
    return mix(channels, backdrop, Number(overlay[4]));
  }

  const blend = value?.match(/^color-mix\(in srgb,\s*(var\(--[\w-]+\))\s+([\d.]+)%,\s*(var\(--[\w-]+\)|transparent)\)$/);
  if (blend) {
    const [, foreground, percentage, background] = blend;
    const base = background === 'transparent' ? backdrop : paint(background, tk);
    if (base) return mix(paint(foreground, tk), base, Number(percentage) / 100);
  }
  throw new Error(`Unsupported or missing CSS colour: ${value}`);
}

const contrastStart = css.indexOf(':root[data-theme=contrast]{');
const contrastBlock = css.slice(contrastStart, css.indexOf('}', contrastStart));
const contrastTokens = () => {
  const out: Record<string, string> = {};
  for (const [, name, value] of contrastBlock.matchAll(/--([\w-]+):([^;]+?)(?=;|$)/g)) {
    if (/^#[0-9a-f]+$/i.test(value)) out[name] = value;
  }
  return out;
};

/** WCAG AA minimums for text (1.4.3) and non-text controls and indicators (1.4.11). */
const AA_PAIRS = [
  // Body, cards, inset tiles and tinted panels.
  ['Body, card and panel text', 'ink', ['bg', 'card', 'sub', 'orS', 'accS', 'badS'], 4.5],
  ['Muted labels, including on selected and warning chips', 'mute', ['bg', 'card', 'sub', 'orS', 'accS', 'badS'], 4.5],
  ['Print and prestige labels, research counts and tab badges', 'onOr', ['or', 'orD'], 4.5],
  ['Primary actions and affordable purchase labels', 'card', ['ink'], 4.5],
  ['Help text, completed chips and the Racks shortcut', 'acc', ['card', 'sub', 'accS'], 4.5],
  ['Warnings, errors and warning chips', 'bad', ['card', 'sub', 'badS'], 4.5],
  ['Orange labels, active dock shortcut and secret rarity badges', 'orT', ['bg', 'card', 'sub', 'orS'], 4.5],
  ['Large side counter and keyboard focus rings', 'acc', ['bg', 'card', 'sub', 'accS', 'orS', 'badS'], 3],
  ['Neutral button outlines', 'control-line', ['bg', 'card', 'sub'], 3],
  ['Print button, unread dot, selected chip border and meter fill', 'or', ['bg', 'card', 'sub', 'orS', 'line'], 3],
  ['Print button on hover', 'orD', ['bg', 'card'], 3],
  ['Success meter fill', 'acc', ['line'], 3],
  ['Warning meter fill', 'bad', ['line'], 3],
] as const;

for (const [theme, name] of [[0, 'light'], [1, 'dark']] as const) {
  const tk = tokens(theme);

  describe(`${name} theme contrast`, () => {
    for (const [label, fg, backgrounds, minimum] of AA_PAIRS) {
      for (const bg of backgrounds) {
        it(`${label}: --${fg} on --${bg} meets ${minimum}:1`, () => {
          expect(ratio(paint(`var(--${fg})`, tk), paint(`var(--${bg})`, tk))).toBeGreaterThanOrEqual(minimum);
        });
      }
    }

    it('keeps disabled buttons readable, including their composited colours', () => {
      // Inactive controls are WCAG-exempt. Apply the same text target for readability here.
      const standard = rule(css, 'button');
      const disabled = rule(css, 'button:disabled');
      const primary = rule(workshopCss, '.btn-main');
      const opacity = Number(disabled.get('opacity'));
      for (const [label, button] of [['neutral', standard], ['primary', primary]] as const) {
        for (const surface of ['bg', 'card', 'sub']) {
          const backdrop = rgb(tk[surface]);
          const fg = mix(paint(button.get('color'), tk), backdrop, opacity);
          const bg = mix(paint(button.get('background'), tk), backdrop, opacity);
          expect(ratio(fg, bg), `${label} on --${surface}`).toBeGreaterThanOrEqual(4.5);
        }
      }

      for (const [label, button] of [
        ['desktop Print', rule(shellCss, '.pbtn:disabled')],
        ['mobile Print', rule(responsiveCss, '.dock .pbtn:disabled')],
      ] as const) {
        expect(Number(button.get('opacity')), label).toBe(1);
        expect(ratio(paint(button.get('color'), tk), paint(button.get('background'), tk)), label).toBeGreaterThanOrEqual(4.5);
      }

      const dock = rule(responsiveCss, '.dock');
      const tab = rule(workshopCss, '.dock.nav4 .tab');
      const disabledTab = rule(workshopCss, '.dock.nav4 .tab:disabled');
      for (const surface of ['bg', 'card', 'sub']) {
        const dockSurface = paint(dock.get('background'), tk, rgb(tk[surface]));
        const label = paint(tab.get('color'), tk);
        const muted = mix(paint(disabledTab.get('color'), tk), dockSurface, Number(disabledTab.get('opacity')));
        expect(ratio(label, dockSurface), `mobile tab over --${surface}`).toBeGreaterThanOrEqual(4.5);
        expect(ratio(muted, dockSurface), `disabled mobile tab over --${surface}`).toBeGreaterThanOrEqual(4.5);
      }
    });

    it('keeps the affordable purchase subtitle on the same ink colour as the label', () => {
      const buy = rule(workshopCss, '.buy.ok');
      expect(rule(workshopCss, '.buy.ok small').get('color')).toBe('inherit');
      const fg = paint(buy.get('color'), tk);
      const bg = paint(buy.get('background'), tk);
      expect(ratio(fg, bg)).toBeGreaterThanOrEqual(4.5);
      const hover = rule(workshopCss, '.buy.ok:hover:not(:disabled)');
      expect(ratio(fg, paint(hover.get('background'), tk))).toBeGreaterThanOrEqual(4.5);
    });

    it('keeps the ALPHA, debug and STAGING badges readable on their own backdrops', () => {
      const alpha = rule(extrasCss, '.alpha-badge');
      const debug = rule(debugCss, '.alpha-badge.debug');
      const staging = rule(extrasCss, '.staging-tag');
      for (const [label, badge] of [['ALPHA', alpha], ['debug', debug], ['STAGING', staging]] as const) {
        const bg = paint(badge.get('background') ?? alpha.get('background'), tk);
        const fg = mix(paint(badge.get('color'), tk), bg, Number(badge.get('opacity') ?? alpha.get('opacity') ?? 1));
        expect(ratio(fg, bg), label).toBeGreaterThanOrEqual(4.5);
      }
    });

    it('keeps achievement and notification toast titles and subtitles readable', () => {
      const achievement = rule(progressCss, '.toast');
      const notification = rule(notificationCss, '.note-toast');
      const hover = rule(notificationCss, '.note-toast:has(.note-toast-open:hover)');
      for (const [label, toast, background, subtitle] of [
        ['achievement', achievement, achievement, rule(progressCss, '.toast small')],
        ['notification', notification, notification, rule(notificationCss, '.note-toast small')],
        ['notification on hover', notification, hover, rule(notificationCss, '.note-toast small')],
      ] as const) {
        const bg = paint(background.get('background'), tk);
        const fg = paint(toast.get('color'), tk);
        expect(ratio(fg, bg), label).toBeGreaterThanOrEqual(4.5);
        expect(ratio(mix(fg, bg, Number(subtitle.get('opacity'))), bg), `${label} subtitle`).toBeGreaterThanOrEqual(4.5);
      }
    });

    it('keeps the notification toast shortcut and dismiss icon visible', () => {
      const rest = paint(rule(notificationCss, '.note-toast').get('background'), tk);
      const hover = paint(rule(notificationCss, '.note-toast:has(.note-toast-open:hover)').get('background'), tk);
      const shortcut = rule(notificationCss, '.note-toast-go');
      const active = rule(notificationCss, '.note-toast-open:focus-visible .note-toast-go');
      for (const [label, state, backdrop] of [
        ['rest', shortcut, rest],
        ['hover', active, hover],
        ['focus', active, rest],
      ] as const) {
        const bg = paint(state.get('background'), tk, backdrop);
        expect(ratio(paint(shortcut.get('color'), tk), bg), label).toBeGreaterThanOrEqual(4.5);
      }

      const dismiss = rule(notificationCss, '.note-toast-dismiss');
      const dismissHover = rule(notificationCss, '.note-toast-dismiss:hover:not(:disabled)');
      expect(ratio(paint(dismiss.get('color'), tk), rest)).toBeGreaterThanOrEqual(3);
      expect(ratio(paint(dismissHover.get('color'), tk), paint(dismissHover.get('background'), tk, rest)))
        .toBeGreaterThanOrEqual(3);
    });
  });
}

describe('high-contrast theme', () => {
  const hc = contrastTokens();
  for (const [label, fg, backgrounds, minimum] of AA_PAIRS) {
    if (minimum !== 4.5) continue;
    for (const bg of backgrounds) {
      it(`${label}: --${fg} on --${bg} meets 4.5:1`, () => {
        expect(ratio(paint(`var(--${fg})`, hc), paint(`var(--${bg})`, hc))).toBeGreaterThanOrEqual(4.5);
      });
    }
  }
  it('keeps UI borders at or above 3:1', () => {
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
