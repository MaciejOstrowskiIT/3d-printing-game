// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { createState } from '../src/core/state';
import { renderHealthyApp, setupAppRenderTests } from './uiHarness';

setupAppRenderTests();

const css = readFileSync('src/styles/39-hud-stability.css', 'utf8');

describe('HUD chip widths (#575)', () => {
  it('wraps the notification counter in a fixed-width tabular element', () => {
    const c = renderHealthyApp({ ...createState(), goal: 4, total: 1000 }, 'en');
    expect(c.querySelector('.hud-notif .chip.notif b .notif-count')?.textContent).toBe('0');
    expect(css).toMatch(/\.notif-count[^}]*min-width:\s*2ch/);
    expect(css).toContain('tabular-nums');
  });
});
