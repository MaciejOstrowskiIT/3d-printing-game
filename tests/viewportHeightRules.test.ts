import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
// Vite already supplies PostCSS in the lockfile.
import { parse } from 'postcss';
import { describe, expect, it } from 'vitest';

const styles = new URL('../src/styles/', import.meta.url);
const sheets = readdirSync(styles).filter(file => file.endsWith('.css')).sort().map(file => {
  const url = new URL(file, styles);
  return { file, css: parse(readFileSync(url, 'utf8'), { from: fileURLToPath(url) }) };
});

/** #591: in mobile browsers 100vh is the viewport without the address bar, so a panel capped by vh runs off-screen
 *  while the bar is shown. A vh cap stays only as the fallback before the same property in dvh. */
describe('stylesheet viewport heights', () => {
  it('follows every vh max-height with a dvh one in the same rule', () => {
    const missing: string[] = [];
    for (const { file, css } of sheets) {
      css.walkDecls('max-height', decl => {
        if (!/\d(?:\.\d+)?vh\b/.test(decl.value)) return;
        const next = decl.next();
        if (next?.type === 'decl' && next.prop === 'max-height' && /dvh\b/.test(next.value)) return;
        missing.push(`${file}:${decl.source?.start?.line} max-height: ${decl.value}`);
      });
    }
    expect(missing).toEqual([]);
  });
});
