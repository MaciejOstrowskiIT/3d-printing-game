import { en } from '../content/i18n/en';
import { pl, type Dict } from '../content/i18n/pl';
import type { Lang } from './i18n';

export const dictionaries: Partial<Record<Lang, Dict>> = { pl, en };
export const loadDictionary = (lang: Lang) => Promise.resolve(dictionaries[lang]!);
