// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import ts from 'typescript';
import { count, editDecimal, fmt, logText, money, prefs, t } from '../src/ui/i18n';
import { ACHIEVEMENTS } from '../src/content/achievements';
import { BAL } from '../src/content/balance';
import { CALENDAR } from '../src/content/calendar';
import { COLORS } from '../src/content/colors';
import { MARKET_EVENTS } from '../src/content/events';
import { GOALS } from '../src/content/goals';
import { MATERIALS } from '../src/content/materials';
import { MODELS } from '../src/content/models';
import { PATENTS } from '../src/content/patents';
import { STORY } from '../src/content/story';
import { BRANCHES, TREE } from '../src/content/tree';
import { en } from '../src/content/i18n/en';
import { pl } from '../src/content/i18n/pl';
import { createState, type GameState } from '../src/core/state';
import { PLACEMENTS } from '../src/systems/rewarded';
import { CASH_KINDS } from '../src/systems/workshopStats';
import { renderHealthyApp, setupAppRenderTests } from './uiHarness';

const placeholders = (s: string) => [...s.matchAll(/\{\d+\}/g)].map(m => m[0]).sort();
/** Every text in a dictionary by path: values can be strings, lists of strings (clients) or nested groups (log lines). */
function flatten(v: unknown, path = '', out: Record<string, unknown> = {}) {
  if (typeof v === 'string') out[path] = v;
  else if (Array.isArray(v)) v.forEach((x, i) => flatten(x, `${path}[${i}]`, out));
  else if (v && typeof v === 'object') for (const [k, x] of Object.entries(v)) flatten(x, path ? `${path}.${k}` : k, out);
  else out[path] = v;
  return out;
}
const dicts = { pl: flatten(pl) as Record<string, string>, en: flatten(en) as Record<string, string> };

describe('dictionaries', () => {
  it('PL and EN have exactly the same keys, including list lengths and nested groups', () => {
    expect(Object.keys(dicts.en).sort()).toEqual(Object.keys(dicts.pl).sort());
  });

  it('no value is empty', () => {
    for (const [lang, d] of Object.entries(dicts)) for (const [k, v] of Object.entries(d)) expect(typeof v === 'string' && v.trim() !== '', `${lang}.${k}`).toBe(true);
  });

  it('both languages use the same {placeholders}', () => {
    for (const k of Object.keys(dicts.pl)) expect(placeholders(dicts.en[k] ?? ''), `placeholders of ${k}`).toEqual(placeholders(dicts.pl[k]));
  });

  it('every key used via t(\'...\') in src/ exists', () => {
    const sources = import.meta.glob<string>('../src/**/*.{ts,tsx}', { query: '?raw', import: 'default', eager: true });
    const used = new Map<string, string>();
    for (const [f, text] of Object.entries(sources)) for (const m of text.matchAll(/(?<![\w.$])t\('([A-Za-z0-9_]+)'/g)) used.set(m[1], f);
    expect(used.size).toBeGreaterThan(100);
    for (const [k, f] of used) expect(k in (pl as object), `${k} (used in ${f})`).toBe(true);
  });

  it('omits the entries verified unused in #398', () => {
    const retired = [
      'saved', 'modelPrinted', 'modelPiecePrice', 'mdlTitle', 'mdlPay', 'mdlMkt', 'mdlMat',
      'loanOne', 'first', 'firstSpace', 'trfBranchReady', 'workshopNoticeFilament', 'workshopNoticeOrder',
      'workshopNoticeMessage', 'vClose', 'vRoom', 'perFigS', 'statsSold', 'printersS', 'perFig', 'autoPr', 'rate',
      'inStock', 'buyRate', 'unitCost', 'cheaper', 'pricier', 'mktLvl', 'supply', 'draw', 'panels', 'buyPr', 'buyFarm',
      'buyPanel', 'campaign', 'hSlow', 'drone', 'fab', 'perPiece', 'pieceProg', 'msgTitle', 'awRevenue', 'oOffer',
    ];
    for (const [lang, entries] of Object.entries({ pl, en })) {
      for (const key of retired) expect(Object.hasOwn(entries, key), `${lang}.${key}`).toBe(false);
      expect(Object.hasOwn(entries.counts, 'qubitLevels'), `${lang}.counts.qubitLevels`).toBe(false);
    }
  });

  it('contains the labels assembled by rewarded rows and workshop statistics', () => {
    const placements = PLACEMENTS.filter(p => p.text);
    expect(placements.length).toBeGreaterThan(0);
    const keys = [
      ...placements.flatMap(p => (p.active ? ['Item', 'Sub', 'On'] : ['Item', 'Sub']).map(suffix => `${p.text}${suffix}`)),
      ...CASH_KINDS.map(kind => `statsDetail_${kind}`),
    ];
    for (const [lang, entries] of Object.entries(dicts)) {
      for (const key of keys) expect(Object.hasOwn(entries, key), `${lang}.${key}`).toBe(true);
    }
  });

  it.each(['pl', 'en'] as const)('renders log entries from historical saves in %s', lang => {
    const saves = import.meta.glob<Pick<GameState, 'log'>>('./fixtures/saves/*.json', { import: 'default', eager: true });
    const entries = Object.entries(saves).flatMap(([path, save]) => save.log.map(entry => ({ path, entry })));
    expect(entries.length).toBeGreaterThan(0);

    const previous = prefs.value;
    try {
      prefs.value = { ...previous, lang };
      for (const { path, entry } of entries) {
        const rendered = logText(entry);
        expect(rendered, `${path}: ${entry.k}`).not.toBe(entry.k);
        expect(placeholders(rendered), `${path}: ${entry.k}`).toEqual([]);
      }
    } finally {
      prefs.value = previous;
    }
  });
});

describe('player-facing locale and number formatting', () => {
  it('inflects Polish counts including zero, teens, compound numbers and decimals', () => {
    const previous = prefs.value;
    try {
      prefs.value = { lang: 'pl', mute: true, notation: 'full' };
      expect([0, 1, 2, 4, 5, 11, 12, 14, 21, 22, 104, 112].map(n => count('racks', n))).toEqual([
        '0 szaf', '1 szafa', '2 szafy', '4 szafy', '5 szaf', '11 szaf', '12 szaf', '14 szaf', '21 szaf', '22 szafy', '104 szafy', '112 szaf',
      ]);
      expect(count('figurines', 1.5, 1)).toBe('1,5 figurki');
      expect(logText({ k: 'repN', a: [2] })).toContain('+2 punkty');
      prefs.value = { lang: 'en', mute: true };
      expect([0, 1, 2].map(n => count('printers', n))).toEqual(['0 printers', '1 printer', '2 printers']);
    } finally {
      prefs.value = previous;
    }
  });

  it('applies notation to money and counts while keeping decimal input ungrouped', () => {
    const previous = prefs.value;
    try {
      prefs.value = { lang: 'pl', mute: true, notation: 'short' };
      expect(count('figurines', 1_000_002)).toBe('1,00\u00a0mln figurek');
      expect(count('figurinesAt', 1_000_002)).toBe('1,00\u00a0mln figurek');
      expect(money(1_000_002)).toBe('1,00\u00a0mln\u00a0zł');
      expect(editDecimal(12345.5)).toBe('12345,50');
      prefs.value = { lang: 'en', mute: true, notation: 'scientific' };
      expect(fmt(12345, 2)).toBe('1.23e+4');
      expect(money(12345)).toBe('$1.23e+4');
      expect(editDecimal(12345.5)).toBe('12345.50');
    } finally {
      prefs.value = previous;
    }
  });

  it('keeps UI words and accessible labels in the dictionaries', () => {
    const sources = import.meta.glob<string>('../src/ui/**/*.tsx', { query: '?raw', import: 'default', eager: true });
    const attrs = new Set(['aria-label', 'aria-description', 'aria-valuetext', 'title', 'placeholder', 'alt']);
    const violations: string[] = [];
    for (const [path, text] of Object.entries(sources)) {
      const source = ts.createSourceFile(path, text, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
      function visit(node: ts.Node) {
        const raw = ts.isJsxAttribute(node) && attrs.has(node.name.getText(source)) ? node.initializer : node;
        const value = raw && ts.isJsxExpression(raw) ? raw.expression : raw;
        if (value && (ts.isJsxText(value) || (raw !== node && ts.isStringLiteralLike(value))) && /\p{L}/u.test(value.text)) {
          violations.push(`${path}:${source.getLineAndCharacterOfPosition(node.getStart(source)).line + 1} ${value.text.trim()}`);
        }
        ts.forEachChild(node, visit);
      }
      visit(source);
    }
    expect(violations).toEqual([]);
  });

  it('keeps raw display number and date formatting out of components', () => {
    const sources = import.meta.glob<string>('../src/ui/components/**/*.tsx', { query: '?raw', import: 'default', eager: true });
    expect(Object.keys(sources).length).toBeGreaterThan(0);
    for (const [path, text] of Object.entries(sources)) {
      expect(text, path).not.toMatch(/\.(?:toFixed|toLocale(?:String|DateString|TimeString))\(/);
      expect(text, path).not.toMatch(/new Intl\./);
    }
  });
});

describe('mechanics and navigation copy', () => {
  setupAppRenderTests();

  it.each(['pl', 'en'] as const)('uses the workshop panel names and renders saved log arguments in %s', lang => {
    const previous = prefs.value;
    try {
      prefs.value = { lang, mute: true };
      const dict = lang === 'pl' ? pl : en;
      const index = lang === 'pl' ? 0 : 1;
      const printerUnlock = GOALS.find(goal => goal.go === 'printers');
      expect(printerUnlock?.u?.[index]).toContain(dict.investTitle);
      expect(GOALS.find(goal => goal.go === 'orders')?.h[index]).toContain(dict.investTitle);
      expect(printerUnlock?.u?.[index]).toContain(lang === 'pl' ? 'kolor filamentu' : 'filament colour');

      const legacyHint = logText({ k: 'matHint', a: ['/petg', 200] });
      expect(legacyHint).toContain(dict.materialsTitle);
      expect(legacyHint).toContain('PETG (200 g');
      const currentHint = logText({ k: 'matHintM', a: ['/petg', '(1500'] });
      expect(currentHint).toContain(dict.materialsTitle);
      expect(currentHint).toContain(lang === 'pl' ? 'PETG (1,5 kg)' : 'PETG (1.5 kg in stock)');
      expect(logText({ k: 'trend', a: ['&2'] })).toBe(lang === 'pl'
        ? 'Modny kolor filamentu: czerwony.'
        : 'Trending filament colour: red.');
      expect(logText({ k: 'prestigeR', a: [17] })).toContain(lang === 'pl'
        ? 'Patenty za poprzednią linię: 17.'
        : 'Patents earned from the previous line: 17.');
      expect(logText({ k: 'qUpgraded', a: [2] })).toBe(lang === 'pl'
        ? 'Nowy poziom kubitów komputera kwantowego: 2.'
        : 'Quantum computer upgraded to qubit level 2.');
    } finally {
      prefs.value = previous;
    }
  });

  it('uses compute for the Research filter and Rozwój for the Polish HUD link', () => {
    const previous = prefs.value;
    try {
      prefs.value = { lang: 'en', mute: true };
      expect(t('trfOverCap', 160, 100)).toContain('costs 160 compute, limit 100');
      prefs.value = { lang: 'pl', mute: true };
      expect(t('tabR')).toBe('Rozwój');
      expect(t('hudGoResearch')).toContain(t('tabR'));
    } finally {
      prefs.value = previous;
    }
  });

  it.each(['pl', 'en'] as const)('shows Realistic mode speed, offline duration and patent multipliers in %s', lang => {
    const app = renderHealthyApp({ ...createState(), ph: 2, total: 1e9 }, lang);
    const offer = app.querySelector('.real-offer p')?.textContent;
    const printerReduction = Math.round((1 - BAL.realisticSpeedMul) * 100);
    expect(offer).toContain(`1/${BAL.realisticSlow}`);
    expect(offer).toContain(lang === 'pl' ? `o kolejne ${printerReduction}%` : `a further ${printerReduction}%`);
    expect(offer).toContain(`${BAL.realisticOfflineMax / 3600} h`);
    expect(offer).toContain(lang === 'pl'
      ? `${BAL.realisticPatentMult}× tyle patentów`
      : `${BAL.realisticPatentMult}× the usual patents`);
  });

  it.each(['pl', 'en'] as const)('labels quantum power draw in kW in %s', lang => {
    const qLvl = 2;
    const app = renderHealthyApp({ ...createState(), goal: 5, tab: 'r', qOn: true, qLvl }, lang);
    const prefix = lang === 'pl' ? 'Pobór mocy' : 'Power draw';
    expect(app.textContent).toContain(`${prefix}: ${qLvl * BAL.quantumDraw} kW`);
  });
});

/** Every [pl, en] text pair found anywhere inside a content entry (name, description, hint, label, ...). */
function pairs(v: unknown, path: string, out: [string, [string, string]][] = []) {
  if (Array.isArray(v)) {
    if (v.length === 2 && v.every(x => typeof x === 'string')) out.push([path, v as [string, string]]);
    else v.forEach((x, i) => pairs(x, `${path}[${i}]`, out));
  } else if (v && typeof v === 'object') for (const [k, x] of Object.entries(v)) pairs(x, `${path}.${k}`, out);
  return out;
}

describe('content texts', () => {
  const lists: Record<string, { id?: string }[]> = {
    goals: GOALS.map((g, i) => ({ id: String(i), ...g })), achievements: ACHIEVEMENTS, tree: TREE, models: MODELS, materials: [...MATERIALS],
    events: MARKET_EVENTS, calendar: CALENDAR, patents: PATENTS, story: STORY, colors: COLORS.map((c, i) => ({ id: String(i), ...c })),
  };
  for (const [name, list] of Object.entries(lists)) {
    it(`every ${name} entry has non-empty texts in both languages with matching placeholders`, () => {
      expect(list.length).toBeGreaterThan(0);
      let found = 0;
      list.forEach((e, i) => {
        for (const [path, [a, b]] of pairs(e, `${name}[${e.id ?? i}]`)) {
          found++;
          expect(a.trim(), `${path} PL`).not.toBe('');
          expect(b.trim(), `${path} EN`).not.toBe('');
          expect(placeholders(a), `${path} placeholders`).toEqual(placeholders(b));
        }
      });
      expect(found).toBeGreaterThanOrEqual(list.length);
    });
  }

  it('every branch has a name and a subtitle in both languages', () => {
    for (const [i, b] of BRANCHES.entries()) for (const lang of b) { expect(lang, `branch ${i}`).toHaveLength(2); lang.forEach(x => expect(x.trim()).not.toBe('')); }
  });
});
