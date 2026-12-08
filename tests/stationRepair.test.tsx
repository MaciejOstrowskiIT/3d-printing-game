// @vitest-environment jsdom
import { fireEvent, within } from '@testing-library/preact';
import { expect, it } from 'vitest';
import { createState } from '../src/core/state';
import { game } from '../src/ui/store';
import { renderHealthyApp, setupAppRenderTests } from './uiHarness';

setupAppRenderTests();

it.each([
  ['en', 'Repair', 'Breakdown'],
  ['pl', 'Napraw', 'Awaria'],
] as const)('repairs from the station in %s even with no filament', (lang, label, fault) => {
  const app = renderHealthyApp({ ...createState(), auto: 3, brk: 0.4, fil: 0 }, lang);
  const station = app.querySelector<HTMLElement>('.station-readout')!;
  expect(station.querySelector('.station-state')?.textContent).toBe(fault);
  const repair = within(station).getByRole<HTMLButtonElement>('button', { name: label });
  expect(repair.disabled).toBe(false);
  fireEvent.click(repair);
  expect(game.s.brk).toBe(0);
  expect(repair.disabled).toBe(true);
});

it('disables manual repair while the camera automation is active', () => {
  const state = createState();
  const app = renderHealthyApp({
    ...state, auto: 3, brk: 0.4, done: ['kamera'], amOn: { ...state.amOn, kamera: true },
  }, 'en');
  expect(app.querySelector<HTMLButtonElement>('.station-repair')?.disabled).toBe(true);
  expect(game.s.brk).toBe(0.4);
});

it('omits manual repair in the space phase', () => {
  const app = renderHealthyApp({ ...createState(), ph: 2, brk: 0.4 }, 'en');
  expect(app.querySelector('.station-repair')).toBeNull();
});
