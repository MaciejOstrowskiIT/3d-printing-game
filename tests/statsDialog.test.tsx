// @vitest-environment jsdom
import { fireEvent, waitFor } from '@testing-library/preact';
import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import { createState } from '../src/core/state';
import { dialog } from '../src/ui/store';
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
});
