// @vitest-environment jsdom
import { fireEvent, waitFor } from '@testing-library/preact';
import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import { createState } from '../src/core/state';
import { dialog, screen } from '../src/ui/store';
import { renderHealthyApp, setupAppRenderTests } from './uiHarness';

setupAppRenderTests();
beforeAll(() => { window.scrollTo = () => {}; });
// jsdom has no modal dialogs: open/close just toggle the attribute.
HTMLDialogElement.prototype.showModal = function () { this.setAttribute('open', ''); };
HTMLDialogElement.prototype.close = function () { this.removeAttribute('open'); };
afterEach(() => { dialog.value = null; });

describe('statistics dialog', () => {
  it('opens from the dialog signal and shows this line and all-time numbers', async () => {
    const s = { ...createState(), goal: 2, total: 321, runEarned: 900, madeBy: { fig: 12 }, filUsed: { pla: 250 } };
    const c = renderHealthyApp(s, 'en');
    dialog.value = 'stats';
    await waitFor(() => expect(c.querySelector('.stats-screen .modal-box')).not.toBeNull());
    const box = c.querySelector('.stats-screen')!;
    expect(box.textContent).toContain('This line');
    expect(box.textContent).toContain('All time');
    expect(box.textContent).toContain('321');
    expect(box.textContent).toContain('Figurine');
    fireEvent.click(box.querySelector('.x')!);
    expect(dialog.value).toBeNull();
  });

  it('opens and closes directly on the title screen and restores focus', async () => {
    const s = { ...createState(), goal: 2, total: 321, runEarned: 900, madeBy: { fig: 12 }, filUsed: { pla: 250 } };
    const c = renderHealthyApp(s, 'en', 'title');
    const statsBtn = [...c.querySelectorAll('.title-settings button')].find(b => b.textContent?.trim() === 'Statistics') as HTMLButtonElement | undefined;
    expect(statsBtn).toBeDefined();
    statsBtn!.focus();
    fireEvent.click(statsBtn!);
    await waitFor(() => expect(c.querySelector('.stats-screen[open] .modal-box')).not.toBeNull());
    expect(screen.value).toBe('title');
    const box = c.querySelector('.stats-screen')!;
    expect(box.textContent).toContain('This line');
    expect(box.textContent).toContain('All time');
    expect(box.textContent).toContain('321');
    expect(box.textContent).toContain('Figurine');
    fireEvent.click(box.querySelector('.x')!);
    await waitFor(() => expect(c.querySelector('.stats-screen[open]')).toBeNull());
    expect(dialog.value).toBeNull();
    expect(c.querySelector('.stats-screen .modal-box')).toBeNull();
    expect(document.activeElement).toBe(statsBtn);
  });

  it('Play enters the game with no stale title dialog open', async () => {
    const c = renderHealthyApp(createState(), 'en', 'title');
    const playBtn = c.querySelector('.title-actions .pbtn') as HTMLButtonElement | null;
    expect(playBtn?.textContent?.trim()).toBe('Play');
    expect(document.activeElement).toBe(playBtn);
    dialog.value = 'stats';
    await waitFor(() => expect(c.querySelector('.stats-screen[open] .modal-box')).not.toBeNull());
    fireEvent.click(playBtn!);
    await waitFor(() => expect(screen.value).toBe('game'));
    expect(dialog.value).toBeNull();
    expect(c.querySelector('dialog[open]')).toBeNull();
    expect(c.querySelector('.stats-screen .modal-box')).toBeNull();
  });

  it('Continue enters the game with no stale title dialog open', async () => {
    const s = { ...createState(), total: 321 };
    const c = renderHealthyApp(s, 'en', 'title');
    const continueBtn = c.querySelector('.title-actions .pbtn') as HTMLButtonElement | null;
    expect(continueBtn?.textContent?.trim()).toBe('Continue');
    expect(document.activeElement).toBe(continueBtn);
    const statsBtn = [...c.querySelectorAll('.title-settings button')].find(b => b.textContent?.trim() === 'Statistics') as HTMLButtonElement | undefined;
    expect(statsBtn).toBeDefined();
    fireEvent.click(statsBtn!);
    await waitFor(() => expect(c.querySelector('.stats-screen[open] .modal-box')).not.toBeNull());
    fireEvent.click(continueBtn!);
    await waitFor(() => expect(screen.value).toBe('game'));
    expect(dialog.value).toBeNull();
    expect(c.querySelector('dialog[open]')).toBeNull();
    expect(c.querySelector('.stats-screen .modal-box')).toBeNull();
  });
});
