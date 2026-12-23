// @vitest-environment jsdom
import { act as renderAct, cleanup, render } from '@testing-library/preact';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { BAL } from '../src/content/balance';
import { createState, type GameState } from '../src/core/state';
import { adState } from '../src/platform/Platform';
import { cooldownLeft, PLACEMENTS, placementReady } from '../src/systems/rewarded';
import { PatentBonusOffer } from '../src/ui/components/PatentBonus';
import { RewardedRow } from '../src/ui/components/RewardedOffer';
import { FreeFilament } from '../src/ui/components/hud/freeFilament';
import { Orders } from '../src/ui/components/workshop/orders';
import { notifications } from '../src/ui/notifications';
import { platform } from '../src/ui/platform';
import { owned } from '../src/ui/shop';
import { adPending, game, loadDebugState, screen, startLoop, watchRewarded } from '../src/ui/store';

vi.mock(import('../src/ui/workshopClock'), async importOriginal => ({
  ...await importOriginal(), serverTime: async () => null,
}));

const ord = { n: 20, got: 5, time: 100, left: 80, offer: 0, acc: true, c: 1, pay: 120 };
const fixtures: Record<string, Partial<GameState>> = {
  boost: { goal: 3 },
  cure: { curing: [{ id: 'miniature', w: 1, t: 10, p: 0, c: null }] },
  dailyRescue: {
    goal: BAL.dailyFromGoal, today: 10, dday: 10, dstreak: 1, dbest: 3,
    dord: { day: 10, n: 10, c: 1, pay: 50, done: true, rescueStreak: 3 },
  },
  droneBurst: { ph: 2, mat: 100 },
  filament: { total: 10, fil: 0 },
  marketRelief: { mev: { id: 'dumping', offer: 10, cost: 50 }, mfx: [{ id: 'dumping', t: 60 }] },
  offline: { offB: 500, offBT: BAL.offlineBonusClaimSeconds },
  order: { ord },
  orderExtension: { ord },
  patents: { ph: 2, total: 1e9, end: true },
  polish: { goal: BAL.qualityUnlockGoal },
  repair: { brk: 0.3, brkC: 1 },
  rush: { sold: 1, inv: BAL.adRushMinStock },
  surge: { goal: 5 },
};

beforeEach(() => {
  vi.spyOn(platform, 'rewardedAvailable', 'get').mockReturnValue(false);
  vi.spyOn(platform, 'showRewardedAd').mockResolvedValue(true);
  vi.spyOn(platform, 'track').mockImplementation(() => {});
});

afterEach(() => {
  cleanup();
  owned.value = [];
  screen.value = 'title';
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('Supporter Pass', () => {
  it.each(PLACEMENTS)('grants $id through the core with its cooldown and global limits', async p => {
    owned.value = ['supporter'];
    const action = vi.spyOn(game, 'act');
    const initial = { ...createState(), ...fixtures[p.id] };
    expect(placementReady(initial, p)).toBe(true);

    async function attempt(overrides: Partial<GameState>, granted: boolean) {
      const before = { ...initial, ...overrides };
      game.load(structuredClone(before));
      vi.clearAllMocks();
      await watchRewarded(p.id);
      expect(action).toHaveBeenCalledExactlyOnceWith(`ad:${p.id}`);
      expect(platform.showRewardedAd).not.toHaveBeenCalled();
      expect(platform.track).not.toHaveBeenCalledWith('ad', expect.anything());
      const grants = vi.mocked(platform.track).mock.calls.filter(([event]) => event === 'pass_reward');
      if (granted) {
        expect(grants).toEqual([['pass_reward', expect.objectContaining({ placement: p.id })]]);
        expect(game.s.adWin).toEqual([...before.adWin, BAL.adWindow].slice(-BAL.adPerWindow));
      } else {
        expect(grants).toEqual([]);
        expect(game.s).toEqual(before);
      }
    }

    await attempt({}, true);
    // Restore the opportunity without the shared gap so only its own cooldown can block it.
    if (p.cooldown || p.ownCooldown) {
      expect(cooldownLeft(game.s, p)).toBe(p.cooldown?.seconds() ?? BAL.boostCooldown);
      await attempt({ adCd: game.s.adCd, boostCd: game.s.boostCd }, false);
    }
    // Offline skips the gap. Patents can be claimed even at the cap on the frozen end screen.
    await attempt({ adWin: [BAL.adWindow - BAL.adMinGap + 1] }, p.id === 'offline' || p.id === 'patents');
    const full = Array.from({ length: BAL.adPerWindow }, (_, i) => 1 + i * BAL.adMinGap);
    await attempt({ adWin: full }, p.id === 'patents');
  });

  it('updates offers and the completed daily order notification when ownership changes without ads', async () => {
    game.load({ ...createState(), ...fixtures.dailyRescue, ...fixtures.filament });
    owned.value = ['skin-copper'];
    const { container } = render(<><RewardedRow id="boost" /><FreeFilament /><Orders /></>);
    const daily = () => notifications(game.s).some(n => n.kind === 'daily');
    expect(container.querySelector('[data-ad]')).toBeNull();
    expect(daily()).toBe(false);
    await watchRewarded('boost');
    expect(game.s.boostT).toBe(0);
    expect(platform.showRewardedAd).not.toHaveBeenCalled();

    renderAct(() => { owned.value = ['supporter']; });
    for (const id of ['boost', 'filament', 'dailyRescue']) {
      expect(container.querySelector(`[data-ad="${id}"]`)).not.toBeNull();
    }
    expect(daily()).toBe(true);
    renderAct(() => { owned.value = []; });
    expect(container.querySelector('[data-ad]')).toBeNull();
    expect(daily()).toBe(false);
  });

  it('offers the patent bonus without ads and prefers the pass when ads are also available', async () => {
    game.load({ ...createState(), ...fixtures.patents });
    owned.value = ['supporter'];
    const { container } = render(<PatentBonusOffer />);
    expect(container.querySelector('[data-ad="patents"]')).not.toBeNull();
    vi.spyOn(platform, 'rewardedAvailable', 'get').mockReturnValue(true);
    await watchRewarded('patents');
    expect(game.s.patB).toBe(true);
    expect(platform.showRewardedAd).not.toHaveBeenCalled();
  });
});

describe('without the pass', () => {
  it('offers an ad and logs adfail on refusal, except for quiet placements', async () => {
    vi.spyOn(platform, 'rewardedAvailable', 'get').mockReturnValue(true);
    vi.mocked(platform.showRewardedAd).mockResolvedValue(false);
    game.load({ ...createState(), ...fixtures.boost, ...fixtures.offline });
    const action = vi.spyOn(game, 'act');
    const { container } = render(<RewardedRow id="boost" />);
    expect(container.querySelector('[data-ad="boost"]')).not.toBeNull();
    await watchRewarded('boost');
    await watchRewarded('offline');
    expect(action).toHaveBeenCalledExactlyOnceWith('adfail');
    expect(game.s.log[0].k).toBe('boostFail');
    expect(game.s.adWin).toEqual([]);
    expect(platform.track).toHaveBeenCalledWith('ad', expect.objectContaining({ placement: 'boost', watched: false }));
    expect(platform.track).not.toHaveBeenCalledWith('pass_reward', expect.anything());
    expect(adPending.value).toBe(false);
  });

  it('excludes time suspended during a real ad and grants only on completion', async () => {
    vi.useFakeTimers();
    vi.spyOn(document, 'hidden', 'get').mockReturnValue(false);
    vi.spyOn(platform, 'rewardedAvailable', 'get').mockReturnValue(true);
    vi.mocked(platform.showRewardedAd).mockRestore(); // local adapter simulates a timed ad
    loadDebugState({ ...createState(), ...fixtures.boost });
    const docEvents = vi.spyOn(document, 'addEventListener');
    const winEvents = vi.spyOn(window, 'addEventListener');
    startLoop();
    try {
      const pending = watchRewarded('boost');
      expect(adState.playing).toBe(true);
      expect(adPending.value).toBe(true);
      expect(game.s.boostT).toBe(0);
      window.dispatchEvent(new Event('pagehide'));
      vi.advanceTimersByTime(30_000);
      await pending;
      window.dispatchEvent(new Event('pageshow'));
      expect(game.s.play).toBe(0);
      expect(game.s.boostT).toBe(BAL.boostSeconds);
      expect(adPending.value).toBe(false);
      expect(platform.track).toHaveBeenCalledWith('ad', expect.objectContaining({ placement: 'boost', watched: true }));
      vi.advanceTimersByTime(100);
      expect(game.s.play).toBeCloseTo(0.1);
    } finally {
      for (const args of docEvents.mock.calls) document.removeEventListener(...args);
      for (const args of winEvents.mock.calls) window.removeEventListener(...args);
    }
  });
});
