import { describe, expect, it } from 'vitest';
import { BAL } from '../src/content/balance';
import { createState } from '../src/core/state';
import { notifications } from '../src/ui/notifications';

describe('daily order notification', () => {
  const carried = { dord: { day: 5, n: 10, pay: 100, done: false }, dday: 5 };

  it('is hidden on a new line until the daily order is unlocked', () => {
    const s = { ...createState(), ph: 1, goal: 0, ...carried } as ReturnType<typeof createState>;
    expect(notifications(s).some(n => n.kind === 'daily')).toBe(false);
  });

  it('shows once the daily order is unlocked', () => {
    const s = { ...createState(), ph: 1, goal: BAL.dailyFromGoal, ...carried } as ReturnType<typeof createState>;
    expect(notifications(s).some(n => n.kind === 'daily')).toBe(true);
  });
});
