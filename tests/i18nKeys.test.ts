import { describe, expect, it } from 'vitest';

/** The flat dictionary is built by spreading the area files into one object, so a key that appears in two files is
 *  silently overwritten by the later one (the types do not see it). `counts`, `log` and `lists` are separate objects. */
const SEPARATE = ['/counts.ts', '/log.ts', '/lists.ts'];
const files = {
  pl: import.meta.glob<string>('../src/content/i18n/pl/*.ts', { query: '?raw', import: 'default', eager: true }),
  en: import.meta.glob<string>('../src/content/i18n/en/*.ts', { query: '?raw', import: 'default', eager: true }),
};

describe('i18n area files', () => {
  for (const lang of ['pl', 'en'] as const) {
    it(`${lang}: no key is defined in two area files`, () => {
      const where = new Map<string, string[]>();
      for (const [path, source] of Object.entries(files[lang])) {
        if (SEPARATE.some(s => path.endsWith(s))) continue;
        for (const m of source.matchAll(/^ {2}([A-Za-z0-9_]+):/gm)) where.set(m[1], [...(where.get(m[1]) ?? []), path.split('/').pop()!]);
      }
      expect(where.size).toBeGreaterThan(300); // the glob found the files
      const twice = [...where].filter(([, names]) => names.length > 1).map(([key, names]) => `${key}: ${names.join(', ')}`);
      expect(twice).toEqual([]);
    });
  }
});
