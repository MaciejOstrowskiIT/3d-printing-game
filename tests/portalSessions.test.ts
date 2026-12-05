// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { serialize } from '../src/core/save';
import { createState, type GameState } from '../src/core/state';
import { adState, GAME_KEY } from '../src/platform/Platform';
import { crazyGamesPlatform } from '../src/platform/crazygames';
import { pokiPlatform } from '../src/platform/poki';
import { act, adPending, game, loadSavedGame, resetGame, screen, startGame, stepDebugState, watchRewarded } from '../src/ui/store';

vi.mock('../src/platform/Platform', async importOriginal => ({
  ...await importOriginal<typeof import('../src/platform/Platform')>(),
  loadScript: async () => true,
}));
vi.mock('../src/ui/platform', async () => ({ platform: (await import('../src/platform/poki')).pokiPlatform }));
vi.mock('../src/ui/workshopClock', async importOriginal => ({
  ...await importOriginal<typeof import('../src/ui/workshopClock')>(),
  serverTime: async () => null,
}));

afterEach(() => {
  screen.value = 'title';
  vi.unstubAllGlobals();
  localStorage.clear();
});

describe('CrazyGames rewarded ads', () => {
  type RequestAd = NonNullable<Window['CrazyGames']>['SDK']['ad']['requestAd'];

  async function initCrazyGames(requestAd: RequestAd) {
    const sdk = { init: async () => {}, ad: { requestAd }, game: { gameplayStart: vi.fn(), gameplayStop: vi.fn() } };
    vi.stubGlobal('CrazyGames', { SDK: sdk });
    await crazyGamesPlatform.init();
  }

  it.each([false, true])('settles a synchronous SDK error (ad started: %s)', async started => {
    await initCrazyGames((_type, callbacks) => {
      if (started) callbacks.adStarted?.();
      throw new Error('SDK unavailable');
    });

    await expect(crazyGamesPlatform.showRewardedAd()).resolves.toBe(false);
    expect(adState.playing).toBe(false);
  });

  it('resolves true and clears the ad flag when the SDK finishes the ad', async () => {
    const requestAd = vi.fn<RequestAd>();
    await initCrazyGames(requestAd);

    const result = crazyGamesPlatform.showRewardedAd();
    const [type, callbacks] = requestAd.mock.calls[0];
    expect(type).toBe('rewarded');
    callbacks.adStarted?.();
    expect(adState.playing).toBe(true);
    callbacks.adFinished?.();
    await expect(result).resolves.toBe(true);
    expect(adState.playing).toBe(false);
  });
});

describe('Poki gameplay sessions', () => {
  const calls: string[] = [];
  type RewardedBreak = NonNullable<Window['PokiSDK']>['rewardedBreak'];
  let rewardedBreak: ReturnType<typeof vi.fn<RewardedBreak>>;
  let finishAd: (watched: boolean) => void;

  function loadRun(state: Partial<GameState> = {}) {
    localStorage.setItem(GAME_KEY, serialize({ ...createState(), ...state }, 1));
    loadSavedGame();
  }

  beforeEach(async () => {
    calls.length = 0;
    rewardedBreak = vi.fn<RewardedBreak>(() => {
      calls.push('ad');
      return new Promise(resolve => { finishAd = resolve; });
    });
    const sdk = {
      init: async () => {},
      gameLoadingFinished: vi.fn(),
      gameplayStart: () => { calls.push('start'); },
      gameplayStop: () => { calls.push('stop'); },
      rewardedBreak,
    };
    vi.stubGlobal('PokiSDK', sdk);
    await pokiPlatform.init();
    loadRun({ goal: 3 });
  });

  it('stays stopped on Title, starts in the Workshop and stops on returning to Title', () => {
    resetGame();
    expect(calls).toEqual([]);
    startGame();
    startGame();
    expect(calls).toEqual(['start']);
    screen.value = 'title';
    expect(calls).toEqual(['start', 'stop']);
  });

  it('stops when the run reaches End and starts again on reset', () => {
    loadRun({ ph: 2, total: 1e9, mat: 0, ft: 0 });
    startGame();
    stepDebugState(0.25);
    expect(game.s.end).toBe(true);
    expect(calls).toEqual(['start', 'stop']);

    resetGame('again');
    expect(game.s.end).toBe(false);
    expect(calls).toEqual(['start', 'stop', 'start']);
  });

  it.each(['prestige', 'prestigeR'] as const)('starts portal gameplay on %s from a finished save', action => {
    loadRun({ ph: 2, total: 1e9, end: true });
    startGame();
    expect(calls).toEqual([]);

    expect(act(action)).toBe(true);
    expect(game.s.end).toBe(false);
    expect(calls).toEqual(['start']);
  });

  it('pauses the Workshop for a completed ad, grants the reward and resumes gameplay', async () => {
    startGame();
    const result = watchRewarded('boost');
    rewardedBreak.mock.calls[0][0]?.onStart?.();
    expect(adState.playing).toBe(true);
    expect(calls).toEqual(['start', 'stop', 'ad']);

    finishAd(true);
    await result;
    expect(game.s.boostT).toBeGreaterThan(0);
    expect(adPending.value).toBe(false);
    expect(adState.playing).toBe(false);
    expect(calls).toEqual(['start', 'stop', 'ad', 'start']);
  });

  it('grants the patent reward on End without starting gameplay', async () => {
    loadRun({ ph: 2, total: 1e9, end: true });
    startGame();
    const result = watchRewarded('patents');
    finishAd(true);
    await result;

    expect(game.s.patB).toBe(true);
    expect(calls).toEqual(['ad']);
  });

  it('stays stopped if the run reaches End while an ad is pending', async () => {
    loadRun({ ph: 2, total: 1e9, mat: 0, ft: 0 });
    startGame();
    const result = watchRewarded('patents');
    stepDebugState(0.25);
    expect(game.s.end).toBe(true);
    finishAd(true);
    await result;

    expect(calls).toEqual(['start', 'stop', 'ad']);
  });

  it('stays stopped if the player returns to Title during an ad', async () => {
    startGame();
    const result = watchRewarded('boost');
    screen.value = 'title';
    finishAd(false);
    await result;

    expect(calls).toEqual(['start', 'stop', 'ad']);
  });

  it('reports a new run once if the player resets during an ad', async () => {
    startGame();
    const result = watchRewarded('boost');
    resetGame();
    expect(calls).toEqual(['start', 'stop', 'ad']);
    finishAd(true);
    await result;

    expect(calls).toEqual(['start', 'stop', 'ad', 'start']);
  });
});
