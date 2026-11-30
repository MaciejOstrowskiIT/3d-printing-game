import { afterEach, describe, expect, it, vi } from 'vitest';
import type { FeedbackCue, GameEvent } from '../src/core/ctx';
import { createGame } from '../src/core/game';
import { createState } from '../src/core/state';
import { haptic, supportsHaptics } from '../src/platform/haptics';

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const success: FeedbackCue[] = ['goal', 'research', 'achievement', 'order', 'daily', 'prestige', 'phase'];
const problems: FeedbackCue[] = ['breakdown', 'filament'];

describe('haptics', () => {
  it('uses one pulse for success, two for problems, and shares a three-second cooldown', () => {
    const vibrate = vi.fn(() => true);
    vi.stubGlobal('navigator', { vibrate, maxTouchPoints: 1, userActivation: { hasBeenActive: true } });
    let now = 0;
    vi.spyOn(performance, 'now').mockImplementation(() => now);

    for (const [index, cue] of [...success, ...problems].entries()) {
      now = index * 3000;
      haptic(cue);
      now += 2999;
      haptic('breakdown');
    }
    expect(vibrate.mock.calls).toEqual([
      ...success.map(() => [35]),
      ...problems.map(() => [[35, 65, 35]]),
    ]);
  });

  it('leaves unsupported platforms and desktop devices alone', () => {
    const vibrate = vi.fn(() => true);
    vi.stubGlobal('navigator', { maxTouchPoints: 5 });
    expect(supportsHaptics()).toBe(false);
    haptic('goal');
    vi.stubGlobal('navigator', { vibrate, maxTouchPoints: 0 });
    expect(supportsHaptics()).toBe(false);
    haptic('goal');
    expect(vibrate).not.toHaveBeenCalled();
  });

  it('marks milestones while leaving ordinary printing clicks without a haptic cue', () => {
    const game = createGame({ state: { ...createState(), ach: ['first'] } });
    const events: GameEvent[] = [];
    game.on(event => events.push(event));

    expect(game.act('print')).toBe(true);
    expect(events).toContainEqual({ type: 'sfx', name: 'click', cue: undefined });
    expect(events.some(event => event.type === 'sfx' && event.cue)).toBe(false);

    game.s.total = 10;
    game.tick(1);
    expect(events).toContainEqual({ type: 'sfx', name: 'goal', cue: 'goal' });

    events.length = 0;
    game.s.fil = 0;
    game.catchUp(120);
    expect(events.some(event => event.type === 'sfx')).toBe(false);
  });
});
