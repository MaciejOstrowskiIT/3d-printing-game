// @vitest-environment jsdom
import { act, cleanup, render } from '@testing-library/preact';
import { afterEach, describe, expect, it } from 'vitest';
import { ACHIEVEMENTS } from '../src/content/achievements';
import {
  ACH_GROUP_MS, ACH_TOAST_MAX, ACH_TOAST_MS, addAchievementToast, expireAchievementToasts, type AchToast,
} from '../src/ui/achievementToasts';
import { Toasts } from '../src/ui/components/Achievements';
import { prefs } from '../src/ui/i18n';
import { toasts } from '../src/ui/store';

let n = 0;
const key = () => ++n;
const add = (list: AchToast[], id: string, now: number) => addAchievementToast(list, id, now, key);

describe('achievement toasts', () => {
  afterEach(cleanup);

  it('groups achievements that arrive within a moment into one toast', () => {
    let list = add([], 'a', 1000);
    list = add(list, 'b', 1000 + ACH_GROUP_MS / 2);
    list = add(list, 'c', 1000 + ACH_GROUP_MS);
    expect(list).toHaveLength(1);
    expect(list[0].ids).toEqual(['a', 'b', 'c']);
    list = add(list, 'd', 1001 + ACH_GROUP_MS); // too late: a toast of its own
    expect(list.map(x => x.ids)).toEqual([['a', 'b', 'c'], ['d']]);
  });

  it('stays ACH_TOAST_MS after its last achievement, and keeps at most ACH_TOAST_MAX', () => {
    let list = add([], 'a', 0);
    list = add(list, 'b', 1000);
    expect(expireAchievementToasts(list, ACH_TOAST_MS)).toHaveLength(1);
    expect(expireAchievementToasts(list, 1000 + ACH_TOAST_MS)).toHaveLength(0);
    for (let i = 0; i < ACH_TOAST_MAX + 2; i++) list = add(list, `x${i}`, 10_000 * (i + 1));
    expect(list).toHaveLength(ACH_TOAST_MAX);
    expect(list.at(-1)!.ids).toEqual([`x${ACH_TOAST_MAX + 1}`]);
  });

  it('a grouped toast shows the count and every name', () => {
    prefs.value = { ...prefs.value, lang: 'en' };
    const [a, b, c] = ACHIEVEMENTS;
    const view = render(<Toasts />);
    act(() => { toasts.value = [{ key: 1, ids: [a.id, b.id, c.id], at: 0, last: 0 }, { key: 2, ids: [a.id], at: 5000, last: 5000 }]; });
    const items = view.container.querySelectorAll('.toast');
    expect(items).toHaveLength(2);
    expect(items[0].classList.contains('grouped')).toBe(true);
    expect(items[0].textContent).toBe(`★Achievements unlocked: 3${a.n[1]}, ${b.n[1]}, ${c.n[1]}`);
    expect(items[1].textContent).toBe(`★Achievement unlocked${a.n[1]}`);
    act(() => { prefs.value = { ...prefs.value, lang: 'pl' }; });
    expect(view.container.querySelector('.toast small')!.textContent).toBe('Odblokowane osiągnięcia: 3');
    act(() => { toasts.value = []; });
  });
});
