import { afterEach, describe, expect, it, vi } from 'vitest';

/** Platform.ts reads location once at import, so each case imports a fresh copy under a fake page address. */
async function platformAt(pathname: string, hostname = 'printempire.eu') {
  const data = new Map<string, string>();
  vi.stubGlobal('location', { pathname, hostname });
  vi.stubGlobal('localStorage', {
    getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => void data.set(k, v), removeItem: (k: string) => void data.delete(k),
  });
  vi.resetModules();
  return { data, ...(await import('../src/platform/Platform')) };
}

afterEach(() => vi.unstubAllGlobals());

describe('the /staging copy', () => {
  it('keeps its own save slot, apart from the live game', async () => {
    const p = await platformAt('/3d-printing-game/staging/');
    expect(p.STAGING).toBe(true);
    p.storageSet(p.GAME_KEY, 'x');
    expect([...p.data.keys()]).toEqual(['staging:' + p.GAME_KEY]);
    expect(p.storageGet(p.GAME_KEY)).toBe('x');
    p.storageDelete(p.GAME_KEY);
    expect(p.data.size).toBe(0);
  });

  it('covers the new UI preview host', async () => {
    const p = await platformAt('/', 'newui.printempire.eu');
    expect(p.NEW_UI).toBe(true);
    expect(p.STAGING).toBe(true);
    p.storageSet(p.GAME_KEY, 'save');
    expect([...p.data.keys()]).toEqual(['staging:' + p.GAME_KEY]);
  });

  it('is recognised by the staging host as well', async () => {
    const p = await platformAt('/', 'staging.printempire.eu');
    expect(p.STAGING).toBe(true);
    p.storageSet(p.GAME_KEY, 'x');
    expect([...p.data.keys()]).toEqual(['staging:' + p.GAME_KEY]);
  });

  it('leaves the live game on the plain keys', async () => {
    for (const path of ['/3d-printing-game/', '/', '/3d-printing-game/stagingx/']) {
      const p = await platformAt(path);
      expect(p.STAGING, path).toBe(false);
      p.storageSet(p.GAME_KEY, 'x');
      expect([...p.data.keys()], path).toEqual([p.GAME_KEY]);
    }
  });
});
