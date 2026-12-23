import { afterEach, describe, expect, it, vi } from 'vitest';
import { SHOP_ITEMS } from '../src/content/shop';
import type { Platform } from '../src/platform/Platform';

type Store = NonNullable<Platform['store']>;

async function localAt({ hash = '#mockshop', hostname = 'printempire.eu', mode = 'production', dev = false } = {}) {
  const data = new Map<string, string>();
  vi.stubGlobal('location', { hostname, pathname: '/', hash });
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => void data.set(key, value),
  });
  vi.stubEnv('MODE', mode);
  vi.stubEnv('DEV', dev);
  vi.resetModules();
  const { localPlatform } = await import('../src/platform/local');
  return { localPlatform, data };
}

async function uiWith(store: Store) {
  vi.resetModules();
  vi.doMock('../src/ui/platform', () => ({ platform: { store } }));
  return import('../src/ui/shop');
}

afterEach(() => {
  vi.doUnmock('../src/ui/platform');
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe('mock shop', () => {
  it('keeps stable catalog IDs and explicitly marks the bilingual test prices', () => {
    expect(SHOP_ITEMS).toMatchObject([
      { id: 'supporter', kind: 'pass' },
      { id: 'skin-copper', kind: 'cosmetic', cosmetic: 'printer-skin' },
    ]);
    for (const { testPrice } of SHOP_ITEMS) {
      expect(testPrice.en).toContain('test price');
      expect(testPrice.pl).toContain('cena testowa');
    }
  });

  it('ignores #mockshop on the production host', async () => {
    const { localPlatform, data } = await localAt();
    expect(localPlatform.store).toBeUndefined();
    expect(data.size).toBe(0);
  });

  it.each([{ dev: true }, { mode: 'qa' }, { hostname: 'staging.printempire.eu' }])(
    'requires the exact opt-in hash in %j', async environment => {
      const { localPlatform } = await localAt(environment);
      await expect(localPlatform.store?.items()).resolves.toEqual(['supporter', 'skin-copper']);
      location.hash = '#mockads&mockshop';
      expect(localPlatform.store).toBeDefined();
      for (const hash of ['', '#notmockshop']) {
        location.hash = hash;
        expect(localPlatform.store).toBeUndefined();
      }
    },
  );

  it('keeps entitlements across a new line and reload in a separate staging slot', async () => {
    const { localPlatform, data } = await localAt({ hostname: 'staging.printempire.eu' });
    const { GAME_KEY } = await import('../src/platform/Platform');
    const { createGame } = await import('../src/core/game');
    const { serialize } = await import('../src/core/save');
    const game = createGame();
    game.s.ph = 2;
    game.s.total = 1e9;
    const before = serialize(game.s);
    localPlatform.saveGame(before);

    await expect(localPlatform.store?.purchase('supporter')).resolves.toBe('owned');
    await expect(localPlatform.store?.purchase('supporter')).resolves.toBe('owned');
    await expect(localPlatform.store?.purchase('unknown')).resolves.toBe('failed');
    expect(localPlatform.loadGame()).toBe(before);

    expect(game.act('prestige')).toBe(true);
    const newLine = serialize(game.s);
    expect(newLine).not.toContain('supporter');
    localPlatform.saveGame(newLine);
    expect([...data.keys()]).toEqual([`staging:${GAME_KEY}`, 'staging:drukarnia-mockshop']);
    expect(JSON.parse(data.get('staging:drukarnia-mockshop')!)).toEqual(['supporter']);

    vi.resetModules();
    const { localPlatform: reloaded } = await import('../src/platform/local');
    expect(reloaded.loadGame()).toBe(newLine);
    await expect(reloaded.store?.entitlements()).resolves.toEqual(['supporter']);
  });
});

describe('shop signals', () => {
  it('keeps the shop unavailable and ownership empty when entitlements reject during setup', async () => {
    const purchase = vi.fn<Store['purchase']>();
    const entitlements = vi.fn<Store['entitlements']>().mockRejectedValue(new Error('Store offline'));
    const shop = await uiWith({ items: async () => ['supporter'], purchase, entitlements });

    expect(entitlements).toHaveBeenCalledOnce();
    expect(shop.shopAvailable.value).toBe(false);
    expect(shop.owned.value).toEqual([]);
    await expect(shop.buy('supporter')).resolves.toBe('failed');
    expect(purchase).not.toHaveBeenCalled();
  });

  it.each(['failed', 'rejects'])('keeps what is owned and resolves safely if purchase %s', async failure => {
    const purchase = vi.fn<Store['purchase']>();
    if (failure === 'failed') purchase.mockResolvedValue('failed');
    else purchase.mockRejectedValue(new Error('Store offline'));
    const shop = await uiWith({ items: async () => ['supporter'], purchase, entitlements: async () => ['skin-copper'] });

    await vi.waitFor(() => expect(shop.shopAvailable.value).toBe(true));
    expect(shop.owned.value).toEqual(['skin-copper']);
    await expect(shop.buy('supporter')).resolves.toBe('failed');
    expect(shop.owned.value).toEqual(['skin-copper']);
  });

  it('ignores a second buy until the pending purchase finishes', async () => {
    let finishPurchase!: () => void;
    const pending = new Promise<'owned'>(resolve => { finishPurchase = () => resolve('owned'); });
    const purchase = vi.fn<Store['purchase']>().mockReturnValueOnce(pending).mockResolvedValue('cancelled');
    const entitlements = vi.fn<Store['entitlements']>().mockResolvedValueOnce([]).mockResolvedValue(['supporter']);
    const shop = await uiWith({ items: async () => ['supporter', 'skin-copper'], purchase, entitlements });
    await vi.waitFor(() => expect(shop.shopAvailable.value).toBe(true));

    const first = shop.buy('supporter');
    await expect(shop.buy('skin-copper')).resolves.toBe('cancelled');
    expect(purchase).toHaveBeenCalledExactlyOnceWith('supporter');
    finishPurchase();
    await expect(first).resolves.toBe('owned');
    expect(shop.owned.value).toEqual(['supporter']);

    await expect(shop.buy('skin-copper')).resolves.toBe('cancelled');
    expect(purchase).toHaveBeenLastCalledWith('skin-copper');
    expect(shop.owned.value).toEqual(['supporter']);
  });
});
