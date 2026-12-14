import { describe, expect, it } from 'vitest';
import { GOALS } from '../src/content/goals';
import { hasDeepLink, matchesQuery, parseDeepLink } from '../src/ui/debug/deepLink';

describe('debug deep links', () => {
  it('reads preset, goal and speed', () => {
    expect(parseDeepLink('?debug&preset=factory&goal=12&speed=5')).toEqual({ preset: 'factory', goal: 12, speed: 5 });
    expect(parseDeepLink('?debug&speed=0')).toEqual({ speed: 0 });
  });

  it('is ignored without ?debug', () => {
    expect(parseDeepLink('?preset=factory&goal=12&speed=5')).toBeNull();
    expect(hasDeepLink(parseDeepLink('?preset=factory'))).toBe(false);
  });

  it('drops unknown or invalid values', () => {
    expect(parseDeepLink(`?debug&preset=moon&goal=${GOALS.length + 1}&speed=3`)).toEqual({});
    expect(parseDeepLink('?debug&goal=-1&speed=5.5')).toEqual({});
    expect(parseDeepLink('?debug&goal=1e3')).toEqual({});
    expect(hasDeepLink(parseDeepLink('?debug'))).toBe(false);
    expect(hasDeepLink(parseDeepLink('?debug&goal=0'))).toBe(true);
  });
});

describe('debug menu search', () => {
  it('matches every word, ignoring case and accents', () => {
    expect(matchesQuery('Resources › +1M zł', 'zl')).toBe(true);
    expect(matchesQuery('Unlocks › Go to space', 'SPACE go')).toBe(true);
    expect(matchesQuery('Unlocks › Go to space', 'space ending')).toBe(false);
    expect(matchesQuery('anything', '   ')).toBe(true);
  });
});
