// @vitest-environment jsdom
import { fireEvent, within } from '@testing-library/preact';
import { expect, it } from 'vitest';
import { rate1 } from '../src/core/formulas';
import { createState } from '../src/core/state';
import { fmt, t } from '../src/ui/i18n';
import { game } from '../src/ui/store';
import { renderHealthyApp, setupAppRenderTests } from './uiHarness';

setupAppRenderTests();

it.each([
  ['en', 'Repair', 'Breakdown (−40%)'],
  ['pl', 'Napraw', 'Awaria (−40%)'],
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

it.each(['en', 'pl'] as const)('shows reduced station and Workshop rates until repaired in %s', lang => {
  const state = {
    ...createState(), goal: 5, auto: 4, farmOn: true, farm: 1, panels: 10, total: 500,
    mdls: ['fig', 'keychain'],
  };
  const app = renderHealthyApp({ ...state, brk: 0.5 }, lang);
  const station = app.querySelector('.station-rate strong')!;
  const investment = app.querySelector('.printer-investment small')!;
  const mainRate = app.querySelector('.mtile.main .mt-rate')!;
  const perPrinter = rate1(state) - rate1({ ...state, auto: state.auto - 1 });
  expect(station.textContent).toBe(fmt(30 * rate1(state), 1) + ' ' + t('stationUnits'));
  expect(investment.textContent).toBe(t('autoSub', fmt(4), fmt(perPrinter / 2, 2)));
  expect(mainRate.textContent).toBe(t('fleetRate', fmt(30 * rate1(state), 1)));
  fireEvent.click(app.querySelector('.station-repair')!);
  expect(station.textContent).toBe(fmt(60 * rate1(state), 1) + ' ' + t('stationUnits'));
  expect(investment.textContent).toBe(t('autoSub', fmt(4), fmt(perPrinter, 2)));
  expect(mainRate.textContent).toBe(t('fleetRate', fmt(60 * rate1(state), 1)));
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
