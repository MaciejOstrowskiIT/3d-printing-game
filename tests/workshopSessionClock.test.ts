// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const serverTime = vi.hoisted(() => vi.fn<() => Promise<number | null>>());
vi.mock(import('../src/ui/workshopClock'), async importOriginal => ({
  ...await importOriginal(),
  serverTime,
}));

const epoch = 1_800_000_000_000;

function deferredSample() {
  let resolve!: (sample: number) => void;
  const promise = new Promise<number>(done => { resolve = done; });
  return { promise, resolve };
}

describe('workshop session clock', () => {
  let stopListening: () => void;

  beforeEach(() => {
    vi.resetModules();
    serverTime.mockReset().mockResolvedValue(null);
    vi.spyOn(document, 'hidden', 'get').mockReturnValue(false);
    stopListening = () => {};
  });

  afterEach(() => {
    stopListening();
    vi.clearAllTimers();
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  async function boot(serverThrough = epoch) {
    const store = await import('../src/ui/store');
    const { createState } = await import('../src/core/state');
    const { platform } = await import('../src/ui/platform');
    vi.useFakeTimers({ toFake: ['Date', 'performance', 'setInterval', 'clearInterval', 'setTimeout', 'clearTimeout'] });
    const initial = JSON.stringify({ ...createState(), ts: epoch, serverThrough, total: 25, goal: 1 });
    let stored = initial;
    vi.spyOn(platform, 'loadGame').mockImplementation(() => stored);
    const save = vi.spyOn(platform, 'saveGame').mockImplementation(json => { stored = json; });
    const catchUp = vi.spyOn(store.game, 'catchUp');
    const documentEvents = vi.spyOn(document, 'addEventListener');
    const windowEvents = vi.spyOn(window, 'addEventListener');
    store.loadSavedGame();
    store.startLoop();
    const documentListeners = [...documentEvents.mock.calls];
    const windowListeners = [...windowEvents.mock.calls];
    documentEvents.mockRestore();
    windowEvents.mockRestore();
    stopListening = () => {
      for (const args of documentListeners) document.removeEventListener(...args);
      for (const args of windowListeners) window.removeEventListener(...args);
    };
    return { store, save, catchUp, initial, readSave: () => stored, replaceSave: (json: string) => { stored = json; } };
  }

  it('keeps the original save on Title and credits waiting time once after a delayed Continue sample', async () => {
    const sample = deferredSample();
    serverTime.mockReturnValueOnce(sample.promise);
    const { store, save, catchUp, initial, readSave } = await boot();

    vi.advanceTimersByTime(6 * 60_000);
    window.dispatchEvent(new Event('online'));
    expect(store.game.s.play).toBe(0);
    expect(store.game.s.serverThrough).toBe(epoch);
    expect(serverTime).not.toHaveBeenCalled();
    expect(save).not.toHaveBeenCalled();
    expect(readSave()).toBe(initial);

    store.startGame();
    expect(serverTime).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(2000);
    expect(store.game.s.play).toBeCloseTo(2);
    const printed = store.game.s.total;
    sample.resolve(epoch + 902_000);
    await Promise.resolve();
    expect(catchUp.mock.calls).toEqual([[900]]);
    expect(store.game.s.total).toBeGreaterThan(printed);
    expect(JSON.parse(readSave()).serverThrough).toBe(epoch + 902_000);

    serverTime.mockResolvedValueOnce(epoch + 902_000);
    window.dispatchEvent(new Event('online'));
    await Promise.resolve();
    vi.advanceTimersByTime(1000);
    expect(catchUp.mock.calls).toEqual([[900]]);
    expect(store.game.s.play).toBeCloseTo(3);
  });

  it('starts locally without awarding time from the title screen or a device clock', async () => {
    const { store, catchUp, save } = await boot(0);
    vi.advanceTimersByTime(20_000);
    expect(save).not.toHaveBeenCalled();

    store.startGame();
    vi.advanceTimersByTime(3000);
    expect(serverTime).toHaveBeenCalledTimes(1);
    expect(catchUp).not.toHaveBeenCalled();
    expect(store.game.s.play).toBeCloseTo(3);
    expect(store.game.s.serverThrough).toBe(0);
  });

  it('rejects a pre-hide response and credits hidden time only once on resume', async () => {
    const stale = deferredSample();
    const fresh = deferredSample();
    serverTime.mockReturnValueOnce(stale.promise).mockReturnValueOnce(fresh.promise);
    const { store, catchUp, readSave } = await boot();
    store.startGame();
    vi.advanceTimersByTime(1000);
    window.dispatchEvent(new Event('pagehide'));
    vi.advanceTimersByTime(5000);
    window.dispatchEvent(new Event('pageshow'));
    expect(serverTime).toHaveBeenCalledTimes(2);
    expect(catchUp.mock.calls).toEqual([[5]]);

    stale.resolve(epoch + 121_000);
    await Promise.resolve();
    expect(catchUp.mock.calls).toEqual([[5]]);
    fresh.resolve(epoch + 126_000);
    await Promise.resolve();
    expect(catchUp.mock.calls).toEqual([[5], [120]]);
    expect(store.game.s.play).toBeCloseTo(1);
    expect(JSON.parse(readSave()).serverThrough).toBe(epoch + 126_000);
  });

  it('keeps tutorial and title time out of the verified main checkpoint until reentry', async () => {
    const stale = deferredSample();
    const fresh = deferredSample();
    serverTime.mockReturnValueOnce(stale.promise).mockReturnValueOnce(fresh.promise);
    const { store, save, catchUp, readSave } = await boot();
    store.startGame();
    vi.advanceTimersByTime(1000);
    store.startTutorial();
    vi.advanceTimersByTime(2000);
    store.exitTutorial();
    vi.advanceTimersByTime(3000);
    expect(store.game.s.serverThrough).toBe(epoch + 1000);
    expect(save).not.toHaveBeenCalled();

    store.startGame();
    stale.resolve(epoch + 121_000);
    await Promise.resolve();
    expect(catchUp).not.toHaveBeenCalled();
    fresh.resolve(epoch + 126_000);
    await Promise.resolve();
    expect(catchUp.mock.calls).toEqual([[125]]);
    expect(store.game.s.play).toBeCloseTo(1);
    expect(JSON.parse(readSave()).serverThrough).toBe(epoch + 126_000);
  });

  it('drops a response for a save replaced by a fresh game', async () => {
    const stale = deferredSample();
    const fresh = deferredSample();
    serverTime.mockReturnValueOnce(stale.promise).mockReturnValueOnce(fresh.promise);
    const { store, catchUp, readSave } = await boot();
    store.startGame();
    vi.advanceTimersByTime(1000);
    store.resetGame('fresh');

    stale.resolve(epoch + 120_000);
    await Promise.resolve();
    expect(store.game.s.serverThrough).toBe(0);
    expect(catchUp).not.toHaveBeenCalled();
    fresh.resolve(epoch + 121_000);
    await Promise.resolve();
    expect(JSON.parse(readSave()).serverThrough).toBe(epoch + 121_000);
    expect(catchUp).not.toHaveBeenCalled();
  });

  it('checks for a newer stored save before applying a pending server sample', async () => {
    const stale = deferredSample();
    serverTime.mockReturnValueOnce(stale.promise);
    const { store, catchUp, save, initial, replaceSave } = await boot();
    store.startGame();
    replaceSave(JSON.stringify({ ...JSON.parse(initial), total: 70, serverThrough: epoch + 5000 }));

    stale.resolve(epoch + 120_000);
    await Promise.resolve();
    expect(store.saveConflict.peek()?.incoming.total).toBe(70);
    expect(catchUp).not.toHaveBeenCalled();
    expect(save).not.toHaveBeenCalled();
  });
});
