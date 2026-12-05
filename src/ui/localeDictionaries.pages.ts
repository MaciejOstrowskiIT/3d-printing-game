import type { Dict } from '../content/i18n/pl';
import type { Lang } from './i18n';

export const dictionaries: Partial<Record<Lang, Dict>> = {};
export async function loadDictionary(lang: Lang) {
  return dictionaries[lang] ??= lang === 'pl'
    ? (await import('../content/i18n/pl')).pl
    : (await import('../content/i18n/en')).en;
}
