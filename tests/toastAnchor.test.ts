import { describe, expect, it } from 'vitest';
import { toastTop } from '../src/ui/components/hud/toastAnchor';

describe('toastTop (#316)', () => {
  it('stays at the top of the screen while the HUD is far below or stuck above it', () => {
    expect(toastTop({ top: 423, bottom: 532 }, 56)).toBe(116);
    expect(toastTop({ top: 0, bottom: 109 }, 56)).toBe(116);
  });
  it('hangs under the HUD while it scrolls up through the strip where the toast sits', () => {
    expect(toastTop({ top: 150, bottom: 259 }, 56)).toBe(265);
    expect(toastTop({ top: 40, bottom: 149 }, 56)).toBe(155);
  });
  it('makes room for a taller stack of toasts', () => {
    expect(toastTop({ top: 220, bottom: 329 }, 56)).toBe(116);
    expect(toastTop({ top: 220, bottom: 329 }, 120)).toBe(335);
  });
});
