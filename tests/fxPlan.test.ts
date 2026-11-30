import { describe, expect, it } from 'vitest';
import { allowed, BURST_SIZE, coinCount, FX_MAX_ACTIVE } from '../src/ui/fxPlan';

describe('effects plan', () => {
  it('gives small payments one coin and large ones more, never more than four', () => {
    expect(coinCount(0, 100)).toBe(0);
    expect(coinCount(-5, 100)).toBe(0);
    expect(coinCount(1, 1000)).toBe(1);
    expect(coinCount(50, 1000)).toBe(2);
    expect(coinCount(300, 1000)).toBe(3);
    expect(coinCount(1000, 0)).toBe(4);
  });

  it('caps the particles in flight', () => {
    expect(allowed(5, 0)).toBe(5);
    expect(allowed(30, 0)).toBe(FX_MAX_ACTIVE);
    expect(allowed(5, FX_MAX_ACTIVE)).toBe(0);
    expect(allowed(5, FX_MAX_ACTIVE + 3)).toBe(0);
    expect(BURST_SIZE.prestige).toBeGreaterThan(BURST_SIZE.goal);
  });
});
