// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen as dom, within } from '@testing-library/preact';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { exportSave, importSave, serialize } from '../src/core/save';
import { createState } from '../src/core/state';
import { GAME_KEY } from '../src/platform/Platform';
import { createTransfer, type Transfer } from '../src/platform/transfer';
import { SaveConflictDialog } from '../src/ui/components/SaveConflictDialog';
import { SaveDialog } from '../src/ui/components/SaveDialog';
import { SaveTransfer } from '../src/ui/components/SaveTransfer';
import { prefs } from '../src/ui/i18n';
import { dialog, game, loadSavedGame, screen } from '../src/ui/store';
import { serverTime } from '../src/ui/workshopClock';

vi.mock(import('../src/ui/workshopClock'), async importOriginal => ({
  ...await importOriginal(),
  serverTime: vi.fn(async () => null),
}));

const deviceState = { ...createState(), goal: 2, total: 100, ts: Date.UTC(2026, 0, 1) };
const otherState = { ...createState(), goal: 5, total: 900, ts: Date.UTC(2026, 0, 2) };

beforeEach(() => {
  vi.mocked(serverTime).mockResolvedValue(null);
  localStorage.clear();
  localStorage.setItem(GAME_KEY, serialize(deviceState));
  dialog.value = null;
  screen.value = 'title';
  prefs.value = { lang: 'en', mute: true };
  loadSavedGame();
});
afterEach(() => { cleanup(); vi.restoreAllMocks(); });

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });

describe('transfer client', () => {
  it('is disabled without an endpoint and sends nothing', async () => {
    const fetchFn = vi.fn();
    const c = createTransfer({ endpoint: '', fetchFn });
    expect(c.enabled).toBe(false);
    expect(await c.redeem('K7F-9QX')).toEqual({ ok: false, error: 'failed' });
    expect(fetchFn).not.toHaveBeenCalled();
  });

  it('posts the save and reads back a code, then redeems a normalized code', async () => {
    const fetchFn = vi.fn(async (url: RequestInfo | URL, init?: RequestInit) =>
      init?.method === 'POST' ? json({ code: 'K7F9QX', expiresAt: 5 }, 201) : new Response('{"total":1,"done":[]}'));
    const c = createTransfer({ endpoint: 'https://t.example.com/', fetchFn: fetchFn as typeof fetch });
    expect(await c.create('{"total":1}')).toEqual({ ok: true, value: { code: 'K7F9QX', expiresAt: 5 } });
    expect(fetchFn.mock.calls[0][0]).toBe('https://t.example.com/');
    expect(fetchFn.mock.calls[0][1]?.body).toBe('{"total":1}');
    expect(await c.redeem(' k7f-9qx ')).toEqual({ ok: true, value: '{"total":1,"done":[]}' });
    expect(fetchFn.mock.calls[1][0]).toBe('https://t.example.com/K7F9QX');
  });

  it('maps statuses and network failures to player-facing reasons', async () => {
    const at = (status: number) => createTransfer({ endpoint: 'https://t', fetchFn: (async () => new Response(null, { status })) as typeof fetch });
    expect(await at(404).redeem('K7F9QX')).toEqual({ ok: false, error: 'notFound' });
    expect(await at(429).redeem('K7F9QX')).toEqual({ ok: false, error: 'busy' });
    expect(await at(500).create('{}')).toEqual({ ok: false, error: 'failed' });
    const down = createTransfer({ endpoint: 'https://t', fetchFn: (async () => { throw new TypeError('offline'); }) as typeof fetch });
    expect(await down.create('{}')).toEqual({ ok: false, error: 'offline' });
    expect(await down.redeem('nope')).toEqual({ ok: false, error: 'badCode' });
  });

  it('gives up after the timeout', async () => {
    vi.useFakeTimers();
    const hang = ((_: unknown, init?: RequestInit) => new Promise((_r, reject) =>
      init?.signal?.addEventListener('abort', () => reject(new DOMException('aborted', 'AbortError'))))) as typeof fetch;
    const pending = createTransfer({ endpoint: 'https://t', fetchFn: hang, timeoutMs: 1000 }).redeem('K7F9QX');
    await vi.advanceTimersByTimeAsync(1000);
    expect(await pending).toEqual({ ok: false, error: 'offline' });
    vi.useRealTimers();
  });
});

function fakeClient(stored: Map<string, string>): Transfer {
  return {
    enabled: true,
    create: vi.fn(async (saveJson: string) => { stored.set('K7F9QX', saveJson); return { ok: true as const, value: { code: 'K7F9QX', expiresAt: Date.now() + 1800_000 } }; }),
    redeem: vi.fn(async (code: string) => {
      const v = stored.get(code.toUpperCase().replace(/[^A-Z0-9]/g, ''));
      return v ? { ok: true as const, value: v } : { ok: false as const, error: 'notFound' as const };
    }),
  };
}

describe('quick transfer in the Save dialog', () => {
  it('is hidden in builds without the worker', () => {
    dialog.value = 'save';
    render(<SaveDialog />);
    expect(dom.queryByText('Move to another device')).toBeNull();
  });

  it('shows a short code for the current save and loads a code through the compare dialog', async () => {
    const stored = new Map<string, string>();
    const client = fakeClient(stored);
    render(<><SaveTransfer open save={game.s} client={client} /><SaveConflictDialog /></>);
    fireEvent.click(dom.getByRole('button', { name: 'Get a code' }));
    expect((await dom.findByText('K7F-9QX')).tagName).toBe('OUTPUT');
    expect(dom.getByText(/^Valid until /)).toBeTruthy();
    expect(importSave(stored.get('K7F9QX')!)?.goal).toBe(deviceState.goal);

    stored.set('K7F9QX', serialize(otherState));
    const box = dom.getByRole('textbox', { name: 'Code from another device' });
    fireEvent.input(box, { target: { value: 'k7f-9qx' } });
    fireEvent.click(dom.getByRole('button', { name: 'Load' }));
    const compare = within(await dom.findByRole('dialog', { name: 'Compare saves' }));
    expect(game.s.goal).toBe(deviceState.goal);
    fireEvent.click(compare.getByRole('button', { name: 'Use imported save' }));
    expect(game.s.goal).toBe(otherState.goal);
    expect(await dom.findByText('Save loaded.')).toBeTruthy();
  });

  it('explains an unknown code and a failed upload', async () => {
    const client: Transfer = { enabled: true, create: async () => ({ ok: false, error: 'offline' }), redeem: async () => ({ ok: false, error: 'notFound' }) };
    render(<SaveTransfer open save={game.s} client={client} />);
    fireEvent.click(dom.getByRole('button', { name: 'Get a code' }));
    expect((await dom.findByRole('status')).textContent).toMatch(/^No connection/);
    fireEvent.input(dom.getByRole('textbox', { name: 'Code from another device' }), { target: { value: 'AAA-AAA' } });
    fireEvent.click(dom.getByRole('button', { name: 'Load' }));
    expect(await dom.findByText(/No such code/)).toBeTruthy();
  });
});

describe('long save code', () => {
  it('says a cut-off code is incomplete instead of invalid', async () => {
    dialog.value = 'save';
    render(<SaveDialog />);
    const save = within(dom.getByRole('dialog', { name: 'Save & load' }));
    const box = save.getByRole('textbox', { name: 'Import save' });
    fireEvent.input(box, { target: { value: exportSave(otherState).slice(0, 400) } });
    fireEvent.click(save.getByRole('button', { name: 'Load' }));
    expect((await save.findByRole('status')).textContent).toMatch(/incomplete/);
    fireEvent.input(box, { target: { value: 'hello' } });
    fireEvent.click(save.getByRole('button', { name: 'Load' }));
    expect((await save.findByRole('status')).textContent).toBe('That does not look like a valid save.');
  });

  it('tells the player when copying is blocked', async () => {
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: () => Promise.reject(new Error('blocked')) } });
    dialog.value = 'save';
    render(<SaveDialog />);
    fireEvent.click(dom.getByRole('button', { name: 'Copy' }));
    expect((await dom.findByRole('status')).textContent).toMatch(/^Could not copy/);
  });
});
