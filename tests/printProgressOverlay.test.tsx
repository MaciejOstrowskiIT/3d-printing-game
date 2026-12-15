// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { createState } from '../src/core/state';
import { renderHealthyApp, setupAppRenderTests } from './uiHarness';

setupAppRenderTests();

describe('print progress overlay (#575)', () => {
  it('renders the print progress inside the printer picture, not as a row of the side card', () => {
    const c = renderHealthyApp({ ...createState(), spd: 0.25 }, 'en');
    const bar = c.querySelector('.print-progress');
    expect(bar).not.toBeNull();
    expect(bar!.closest('figure.pic')).not.toBeNull();
    expect(c.querySelector('.side .brand > .print-progress')).toBeNull();
  });

  it('takes the overlay out of the layout flow', () => {
    const css = readFileSync('src/styles/39-print-progress-overlay.css', 'utf8');
    expect(css).toMatch(/\.pic \.print-progress\s*\{[^}]*position:\s*absolute/);
  });
});
