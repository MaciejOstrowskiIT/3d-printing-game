import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';

it('keeps the open journal one height on phones, so new entries do not push the HUD down (#575)', () => {
  const css = readFileSync('src/styles/39-side-stability.css', 'utf8');
  expect(css).toMatch(/@media \(max-width: 820px\)[\s\S]*\.side-journal\.open \.log\s*\{[^}]*block-size:\s*9\.5rem[^}]*overflow-y:\s*auto/);
});
