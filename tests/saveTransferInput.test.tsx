// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen as dom, within } from '@testing-library/preact';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { serialize } from '../src/core/save';
import { createState } from '../src/core/state';
import { GAME_KEY } from '../src/platform/Platform';
import { SaveConflictDialog } from '../src/ui/components/SaveConflictDialog';
import { SaveDialog } from '../src/ui/components/SaveDialog';
import { prefs } from '../src/ui/i18n';
import { dialog, game, loadSavedGame, screen } from '../src/ui/store';
import { serverTime } from '../src/ui/workshopClock';

const { stored, redeem } = vi.hoisted(() => {
  const stored = new Map<string, string>();
  const redeem = vi.fn(async (code: string) => {
    const v = stored.get(code.toUpperCase().replace(/[^A-Z0-9]/g, ''));
    return v ? { ok: true as const, value: v } : { ok: false as const, error: 'notFound' as const };
  });
  return { stored, redeem };
});
vi.mock(import('../src/ui/transfer'), () => ({ transfer: { enabled: true, create: vi.fn(), redeem } }));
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
  stored.clear();
  redeem.mockClear();
  dialog.value = 'save';
  screen.value = 'title';
  prefs.value = { lang: 'en', mute: true };
  loadSavedGame();
});
afterEach(cleanup);

describe('a short transfer code in the long-code field', () => {
  it('fetches the save instead of calling the code invalid, whatever was pasted around it', async () => {
    stored.set('5BCETC', serialize(otherState));
    render(<><SaveDialog /><SaveConflictDialog /></>);
    const save = within(dom.getByRole('dialog', { name: 'Save & load' }));
    fireEvent.input(save.getByRole('textbox', { name: 'Import save' }), { target: { value: '5BC-ETC ──' } });
    fireEvent.click(save.getAllByRole('button', { name: 'Load' }).at(-1)!);
    const compare = within(await dom.findByRole('dialog', { name: 'Compare saves' }));
    expect(redeem).toHaveBeenCalledWith('5BC-ETC ──');
    fireEvent.click(compare.getByRole('button', { name: 'Use imported save' }));
    expect(game.s.goal).toBe(otherState.goal);
  });

  it('says when the short code is unknown or expired', async () => {
    render(<SaveDialog />);
    const save = within(dom.getByRole('dialog', { name: 'Save & load' }));
    fireEvent.input(save.getByRole('textbox', { name: 'Import save' }), { target: { value: 'zzz-zzz' } });
    fireEvent.click(save.getAllByRole('button', { name: 'Load' }).at(-1)!);
    expect(await save.findByText(/No such code/)).toBeTruthy();
  });

  it('leaves long codes and other text to the normal import', async () => {
    render(<SaveDialog />);
    const save = within(dom.getByRole('dialog', { name: 'Save & load' }));
    fireEvent.input(save.getByRole('textbox', { name: 'Import save' }), { target: { value: 'this is not a save at all' } });
    fireEvent.click(save.getAllByRole('button', { name: 'Load' }).at(-1)!);
    expect(await save.findByText('That does not look like a valid save.')).toBeTruthy();
    expect(redeem).not.toHaveBeenCalled();
  });
});
