import { effect, signal } from '@preact/signals';
import { massText } from '../core/units';
import { ACH } from '../content/achievements';
import { MARKET_EVENT } from '../content/events';
import { MODEL } from '../content/models';
import { CALENDAR_EVENT } from '../content/calendar';
import { STORY_MSG } from '../content/story';
import { MATERIAL } from '../content/materials';
import { COLORS } from '../content/colors';
import type { Dict } from '../content/i18n/pl';
import { NODE } from '../content/tree';
import type { LogEntry } from '../core/state';
import { platform } from './platform';
import { dictionaries, loadDictionary } from './localeDictionaries';

export type Lang = 'pl' | 'en';
export type Notation = 'short' | 'scientific' | 'full';
export type Theme = 'system' | 'light' | 'dark' | 'contrast';
export type TextScale = 100 | 115 | 130;
/** Player preferences, kept in the platform preferences (not in GameState). Missing optional fields use defaults. */
export interface Prefs {
  lang: Lang; mute: boolean; view?: 'room' | 'close';
  /** Sound volume 0–1 (default 1). */
  volume?: number;
  /** Vibration for important events on supported devices (default on). */
  vibration?: boolean;
  /** How big numbers are written (default short: 1.2 M). */
  notation?: Notation;
  /** Reduced motion; undefined follows the system setting. */
  motion?: boolean;
  /** Show the onboarding hints (default on). */
  hints?: boolean;
  /** Fold the cards in the Workshop's right column (default off). */
  workshopAccordion?: boolean;
  /** Open state of each collapsible Workshop card. */
  workshopFolds?: Record<string, boolean>;
  /** Colour scheme (default follows the system). */
  theme?: Theme;
  /** Text size percentage (default 100). */
  textScale?: TextScale;
  /** Selected printer skin cosmetic id (default none). */
  printerSkin?: string;
}

function loadPrefs(): Prefs {
  const language = globalThis.navigator?.language || 'pl';
  const base: Prefs = { lang: language.toLowerCase().startsWith('pl') ? 'pl' : 'en', mute: false };
  try {
    const saved: Partial<Prefs> | null = JSON.parse(platform.loadPrefs() || '{}');
    const theme = saved?.theme;
    const textScale = saved?.textScale;
    const printerSkin = typeof saved?.printerSkin === 'string' && saved.printerSkin ? saved.printerSkin : undefined;
    return {
      ...base,
      ...saved,
      lang: saved?.lang === 'pl' || saved?.lang === 'en' ? saved.lang : base.lang,
      theme: theme === 'light' || theme === 'dark' || theme === 'contrast' ? theme : 'system',
      textScale: textScale === 115 || textScale === 130 ? textScale : 100,
      printerSkin,
    };
  } catch { return base; }
}

export const prefs = signal<Prefs>(loadPrefs());
export const workshopAccordionEnabled = () => prefs.value.workshopAccordion ?? false;
/** Re-reads preferences once the platform is ready (a portal SDK may hold them). */
export function reloadPrefs() {
  const next = loadPrefs();
  const apply = () => { prefs.value = next; };
  if (__PAGES_PWA__ && !dictionaries[next.lang]) return loadDictionary(next.lang).then(apply);
  apply();
}

let localeRequest = 0;
export function setPrefs(p: Partial<Prefs>) {
  const apply = () => {
    prefs.value = { ...prefs.value, ...p };
    platform.savePrefs(JSON.stringify(prefs.value));
  };
  if (__PAGES_PWA__ && p.lang) {
    const request = ++localeRequest;
    if (!dictionaries[p.lang]) return loadDictionary(p.lang).then(
      () => { if (request === localeRequest) apply(); },
      error => { if (request === localeRequest) throw error; },
    );
  }
  apply();
}

// Boot and language switches load the dictionary before publishing the preference to the UI.
export const dict = () => dictionaries[prefs.value.lang]!;
export const li = () => (prefs.value.lang === 'pl' ? 0 : 1);

export type Key = { [K in keyof Dict]: Dict[K] extends string ? K : never }[keyof Dict];
const fill = (s: string, a: (string | number)[]) => a.reduce<string>((r, v, i) => r.replace('{' + i + '}', String(v)), s);
export const t = (k: Key, ...a: (string | number)[]) => fill(dict()[k], a.map(v =>
  typeof v === 'number' ? fmt(v, Math.min(3, String(v).split('.')[1]?.length ?? 0)) : v,
));

const LOCALES = { pl: 'pl-PL', en: 'en-US' } as const;
const FORMATS = new Map<string, Intl.NumberFormat>();
function number(n: number, digits: number, grouping = true) {
  const locale = LOCALES[prefs.value.lang], key = `${locale}:${digits}:${grouping}`;
  let format = FORMATS.get(key);
  if (!format) FORMATS.set(key, format = new Intl.NumberFormat(locale, {
    minimumFractionDigits: digits, maximumFractionDigits: digits, useGrouping: grouping ? undefined : false,
  }));
  return format.format(n);
}

/** A focused decimal input needs ungrouped digits for its parser. */
export const editDecimal = (n: number) => number(n, 2, false);

const TIMES = new Map<Lang, Intl.DateTimeFormat>();
const DATE_TIMES = new Map<Lang, Intl.DateTimeFormat>();
export function localTime(at: number) {
  const lang = prefs.value.lang;
  let format = TIMES.get(lang);
  if (!format) TIMES.set(lang, format = new Intl.DateTimeFormat(LOCALES[lang], { hour: '2-digit', minute: '2-digit' }));
  return format.format(at);
}

export function localDateTime(at: number) {
  const lang = prefs.value.lang;
  let format = DATE_TIMES.get(lang);
  if (!format) DATE_TIMES.set(lang, format = new Intl.DateTimeFormat(LOCALES[lang], { dateStyle: 'medium', timeStyle: 'short' }));
  return format.format(at);
}

const UNITS = {
  pl: [[1e18, ' trln'], [1e15, ' bld'], [1e12, ' bln'], [1e9, ' mld'], [1e6, ' mln'], [1e3, ' tys.']],
  en: [[1e18, 'Qi'], [1e15, 'Qa'], [1e12, 'T'], [1e9, 'B'], [1e6, 'M'], [1e3, 'K']],
} as const;

/** Numbers in a given notation: short (below 10k in full, then tys., mln / K, M), scientific (1.23e6) or full. */
export function fmtAs(n: number, notation: Notation, d = 0): string {
  if (!Number.isFinite(n)) return number(n, d);
  if (n < 0) return '−' + fmtAs(-n, notation, d);
  if (n < 1e4 || notation === 'full') return number(n, d);
  if (notation === 'scientific' || n >= 1e21) {
    const [mantissa, exponent] = n.toExponential(2).split('e');
    return number(Number(mantissa), 2, false) + 'e' + exponent;
  }
  const units = UNITS[prefs.value.lang];
  for (let i = 0; i < units.length; i++) {
    const [v, u] = units[i];
    if (n < v) continue;
    // 999 999 would round to "1000.00K": show it in the next unit up as "1.00M", as the player would read it.
    if (i > 0 && Math.round((n / v) * 100) >= 100_000) return number(n / units[i - 1][0], 2) + units[i - 1][1];
    return number(n / v, 2) + u;
  }
  return number(n, d);
}

/** Numbers as the player chose to read them (Settings → Number notation). Every number in the UI goes through here. */
export const fmt = (n: number, d = 0): string => fmtAs(n, prefs.value.notation ?? 'short', d);

const PLURALS = { pl: new Intl.PluralRules('pl-PL'), en: new Intl.PluralRules('en-US') };
const PLURAL_INDEX = { one: 0, few: 1, many: 2, other: 3, zero: 3, two: 3 } as const;
type CountNoun = keyof Dict['counts'];

export function noun(key: CountNoun, amount: number, digits = 0): string {
  const lang = prefs.value.lang;
  const displayed = Math.round(amount * 10 ** digits) / 10 ** digits;
  // A compact magnitude acts like a quantity noun in Polish, for example “1 mln figurek”.
  const scaled = displayed >= 1e4 && prefs.value.notation !== 'full';
  const forms = dict().counts[key];
  if (scaled) return forms[4] ?? forms[2];
  return forms[PLURAL_INDEX[PLURALS[lang].select(displayed)]];
}

export const count = (key: CountNoun, amount: number, digits = 0) => `${fmt(amount, digits)} ${noun(key, amount, digits)}`;

/** Reduced motion: the player's choice, or the system setting until they choose. */
export const reducedMotion = (): boolean => prefs.value.motion ?? reducedMotionQuery()?.matches ?? false;

// The media query list is live, so it is created once (per matchMedia implementation) and read on every call.
let motionQuery: { fn: typeof matchMedia; list: MediaQueryList } | undefined;
function reducedMotionQuery() {
  if (typeof matchMedia !== 'function') return;
  if (motionQuery?.fn !== matchMedia) motionQuery = { fn: matchMedia, list: matchMedia('(prefers-reduced-motion: reduce)') };
  return motionQuery.list;
}

/** Run a reactive effect with the effective motion preference, including live system changes. */
export function motionEffect(fn: (reduced: boolean) => void) {
  const query = reducedMotionQuery();
  const system = signal(query?.matches ?? false);
  const change = (event: MediaQueryListEvent) => { system.value = event.matches; };
  query?.addEventListener?.('change', change);
  const dispose = effect(() => fn(prefs.value.motion ?? system.value));
  return () => {
    dispose();
    query?.removeEventListener?.('change', change);
  };
}

/** Mass from grams in the largest sensible unit (850 g, 10 kg, 1.5 t). */
export const mass = (g: number) => massText(g, prefs.value.lang, fmt);

export function money(n: number): string {
  const m = n < 0 ? '−' : '', a = Math.abs(n);
  return prefs.value.lang === 'pl' ? m + fmt(a, a < 1e4 ? 2 : 0) + ' zł' : m + '$' + fmt(a, a < 1e4 ? 2 : 0);
}

export const dur = (s: number) =>
  s >= 3600 ? fmt(Math.floor(s / 3600)) + ' h ' + fmt(Math.floor((s % 3600) / 60)) + ' min'
    : s < 60 ? fmt(Math.max(1, Math.round(s))) + ' s' // short spans (filament runway) in seconds, not "1 min"
    : fmt(Math.floor(s / 60)) + ' min';

/** Countdown as m:ss. */
export const clock = (s: number) => { const t = Math.max(0, Math.ceil(s)); return Math.floor(t / 60) + ':' + String(t % 60).padStart(2, '0'); };

/** Elapsed play time as m:ss, or h:mm:ss after the first hour. */
export function playtime(seconds: number): string {
  const elapsed = Math.floor(seconds);
  const hours = Math.floor(elapsed / 3600);
  const remainder = clock(elapsed % 3600);
  return hours ? hours + ':' + remainder.padStart(5, '0') : remainder;
}

export const nodeName = (id: string) => NODE[id]?.n[li()] ?? id;
export const colorName = (i: number) => COLORS[i]?.n[li()] ?? '';

const LOG_COUNTS: Partial<Record<keyof Dict['L'], { index: number; noun: CountNoun }>> = {
  off: { index: 1, noun: 'figurines' },
  off2: { index: 1, noun: 'figurines' },
  offx2f: { index: 0, noun: 'figurines' },
  repN: { index: 0, noun: 'points' },
};

/** Renders a log entry in the current language (argument prefixes are documented in core/state.ts). */
export function logText(e: LogEntry): string {
  const D = dict();
  if (e.k === 'goal') return fill(D.L.goal, [String(e.a[0]).split('|')[li()]]);
  const counted = LOG_COUNTS[e.k as keyof Dict['L']];
  const args = e.a.map((x, index) => {
    if (typeof x === 'number') return counted?.index === index ? count(counted.noun, x) : fmt(x);
    switch (x[0]) {
      case '@': return nodeName(x.slice(1));
      case '$': return money(+x.slice(1));
      case '#': return D.clients[+x.slice(1)];
      case '%': return D.causes[+x.slice(1)];
      case '~': return dur(+x.slice(1));
      case '(': return mass(+x.slice(1));
      case '&': return colorName(+x.slice(1));
      case '!': return ACH[x.slice(1)]?.n[li()] ?? x;
      case '^': return MARKET_EVENT[x.slice(1)]?.name[li()] ?? x;
      case '*': return MODEL[x.slice(1)]?.name[li()] ?? x;
      case '+': return CALENDAR_EVENT[x.slice(1)]?.name[li()] ?? x;
      case '=': return STORY_MSG[x.slice(1)]?.from[li()] ?? x;
      case '/': return MATERIAL[x.slice(1)]?.name[li()] ?? x;
      default: return x;
    }
  });
  // Abbreviated numbers end with a dot ("12 tys."); do not double it at the end of a sentence.
  return fill((D.L as Record<string, string>)[e.k] ?? e.k, args).replace(/\.\.(?=\s|$)/g, '.');
}
