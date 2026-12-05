// @vitest-environment jsdom
import { act, fireEvent, within } from '@testing-library/preact';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { BAL, setPace } from '../src/content/balance';
import { GOALS } from '../src/content/goals';
import { rate1 } from '../src/core/formulas';
import { createGame } from '../src/core/game';
import { createState, type GameState } from '../src/core/state';
import { RECOVERY_FILAMENT_GRAMS } from '../src/systems/loan';
import { spaceSystem } from '../src/systems/space';
import { count, fmt, t } from '../src/ui/i18n';
import { game } from '../src/ui/store';
import { playthrough } from './bot';
import { renderHealthyApp, setupAppRenderTests } from './uiHarness';

const goalStages = GOALS.map((_, index) => `goal ${index + 1}`);
const stages = ['title', ...goalStages, 'liftoff', 'research', 'finished', 'after prestige', 'achievements'];
const states = new Map<string, GameState>();
setupAppRenderTests();

beforeAll(() => {
  const capture = (name: string, state: GameState) => {
    if (!states.has(name)) states.set(name, structuredClone(state));
  };
  capture('title', createState());
  capture(goalStages[0], createState());
  let nextGoal = 1;
  const run = playthrough(1, 6, 0.25, undefined, state => {
    // One tick can satisfy several goals. Use that tick's state to exercise each goal's UI.
    while (nextGoal <= state.goal && nextGoal < GOALS.length) {
      capture(goalStages[nextGoal], { ...state, goal: nextGoal });
      nextGoal++;
    }
    if (state.goal >= 5 && state.ph === 1) capture('research', { ...state, tab: 'r' });
    if (state.ph === 2) capture('liftoff', state);
    if (state.end) capture('finished', state);
  });
  expect(run.ended).toBe(true);
  const finished = states.get('finished');
  if (!finished) throw new Error('The bot did not capture the end screen');
  const game = createGame({ state: structuredClone(finished) });
  expect(game.act('prestige')).toBe(true);
  capture('after prestige', game.s);
  capture('achievements', { ...game.s, tab: 'a' });
});

for (const lang of ['pl', 'en'] as const) {
  describe(`App renders in ${lang}`, () => {
    it.each(stages)('%s has clean text and named buttons', stage => {
      const state = states.get(stage);
      if (!state) throw new Error(`Missing bot checkpoint: ${stage}`);
      const container = renderHealthyApp(state, lang, stage === 'title' ? 'title' : 'game');
      const goalIndex = goalStages.indexOf(stage);
      if (goalIndex >= 0) expect(container.querySelector('.goal-title')?.textContent).toBe(GOALS[goalIndex].t[lang === 'pl' ? 0 : 1]);
    });

    it('can claim emergency filament from the Workshop when a loan is already open', () => {
      const state = { ...createState(), total: 500, goal: 2, zl: -BAL.loanMax, fil: 0, loan: 100, loanTaken: 100 };
      const container = renderHealthyApp(state, lang);
      const workshop = container.querySelector('.materials')!;
      const offer = workshop.querySelector('.loan-offer')!;
      expect(offer.getAttribute('aria-label')).toBe(lang === 'pl' ? 'Awaryjny filament' : 'Emergency filament');
      fireEvent.click(offer.querySelector('button')!);
      expect(game.s.fil).toBe(RECOVERY_FILAMENT_GRAMS);
      expect(game.s.loan).toBe(state.loan);
      expect(workshop.querySelector('.loan-offer')).toBeNull();
    });

    it('confirms for four seconds before Play again resets workshop and prestige progress', () => {
      const finished = states.get('finished');
      if (!finished) throw new Error('Missing bot checkpoint: finished');
      const state: GameState = {
        ...structuredClone(finished),
        meta: { patents: 5, earned: 5, runs: 2, pat: { speed: 1 } },
      };
      vi.useFakeTimers();
      try {
        const container = renderHealthyApp(state, lang);
        const endDialog = container.querySelector<HTMLElement>('dialog.end')!;
        const button = within(endDialog).getByRole('button', { name: t('again') });
        const hintId = button.getAttribute('aria-describedby');
        expect(hintId).toBeTruthy();
        expect(endDialog.querySelector(`#${hintId}`)?.textContent).toBe(t('againHint'));

        button.focus();
        expect(document.activeElement).toBe(button);

        // One click enters confirmation without resetting.
        fireEvent.click(button);
        expect(button.textContent).toBe(t('againSure'));
        expect(document.activeElement).toBe(button);
        expect(game.s.end).toBe(true);
        expect(game.s.total).toBe(state.total);
        expect(game.s.meta.patents).toBe(5);
        expect(game.s.meta.runs).toBe(2);

        // After 4 seconds, confirmation expires and the next click still preserves the run.
        act(() => { vi.advanceTimersByTime(4000); });
        expect(button.textContent).toBe(t('again'));
        fireEvent.click(button);
        expect(button.textContent).toBe(t('againSure'));
        expect(game.s.end).toBe(true);
        expect(game.s.meta.patents).toBe(5);

        // A second click within the 4-second window resets the run and prestige progress.
        act(() => { vi.advanceTimersByTime(3999); });
        expect(button.textContent).toBe(t('againSure'));
        fireEvent.click(button);
        expect(game.s.end).toBe(false);
        expect(game.s.total).toBe(0);
        expect(game.s.meta.patents).toBe(0);
        expect(game.s.meta.runs).toBe(0);
        expect(container.querySelector('dialog.end')).toBeNull();
      } finally {
        vi.useRealTimers();
      }
    });
  });

  describe(`Workshop readouts in ${lang}`, () => {
    beforeEach(() => setPace(BAL.pace));
    afterEach(() => setPace(1));

    it('shows the live work contributed by one extra printer even when power is short', () => {
      const state = {
        ...createState(), goal: 5, zl: 1e6, auto: 4, spd: 2, slow: 2, precision: true, boostT: 20, brk: 0.25,
        farmOn: true, farm: 5, done: ['hotend'], meta: { patents: 0, earned: 0, runs: 1, pat: { speed: 2 } },
      };
      const container = renderHealthyApp(state, lang);
      const perPrinter = rate1(state) - rate1({ ...state, auto: state.auto - 1 });
      expect(container.querySelector('.printer-investment small')?.textContent)
        .toBe(t('autoSub', fmt(4), fmt(perPrinter, 2)));
    });

    it('shows modified supply and every contribution to electrical draw', () => {
      const state = {
        ...createState(), goal: 5, farmOn: true, farm: 10, panels: 2, qOn: true, qLvl: 3,
        done: ['taryfa', 'baterie'], printers: { industrial: 3 },
      };
      const container = renderHealthyApp(state, lang);
      const energy = within(container.querySelector<HTMLElement>('[data-note-destination="power"]')!);
      const kw = (value: number) => fmt(value, 2) + ' kW';
      expect(energy.getByText(kw(140.4))).toBeTruthy();
      expect(energy.getByText(kw(245))).toBeTruthy();
      expect(energy.getByText(t('effT', fmt(100 * 140.4 / 245, 1)))).toBeTruthy();
      expect(energy.getByText(t('panelSub', kw(39)))).toBeTruthy();
      expect(energy.getByText(t('enSupplyBreakdown', kw(62.4), kw(78)))).toBeTruthy();
      expect(energy.getByText(t('enDrawBreakdown', kw(200), kw(15), kw(30)))).toBeTruthy();
    });

    it.each([
      { drones: 1, ft: 0, mat: 100, limit: 'spaceMiningLimit' },
      { drones: 1, ft: 10, mat: 100, limit: 'spaceFabricationLimit' },
      { drones: 20, ft: 0, mat: 100, limit: 'spaceFabricationLimit' },
      { drones: 1, ft: 10, mat: 0, limit: 'spaceFabricationLimit' },
    ] as const)('shows Space production with $drones owned drones, $ft t stored and $mat t left', ({ drones, ft, mat, limit }) => {
      const state: GameState = {
        ...createState(), ph: 2, goal: GOALS.length - 1, drones, fabs: 2, mat, ft, slow: 2, brk: 0.25,
        done: ['replik', 'rojai', 'stocznia'], boostT: 20, dMul: 1.2, fMul: 1.3,
        meta: { patents: 0, earned: 0, runs: 1, pat: { speed: 2 } },
        adCd: { droneBurst: BAL.adDroneCooldown },
      };
      const container = renderHealthyApp(state, lang);
      const card = within(container.querySelector<HTMLElement>('.space-belt')!);
      const step = 0.25;
      const next = structuredClone(state);
      spaceSystem(next, step, { rng: () => 0.5, offline: false, emit: () => {} });
      const currentOutput = (next.inv - state.inv) / step;
      expect(card.getByText(t('spacePrinting')).nextElementSibling?.textContent)
        .toBe(t('spaceFigPerSecond', fmt(currentOutput, 1)));
      expect(card.getByText(t('spaceLimit')).nextElementSibling?.textContent).toBe(t(limit));

      const common = BAL.boostMultiplier * 1.3 * 1.5 / BAL.pace;
      const perDrone = BAL.droneMining * state.dMul * common;
      const perFactory = BAL.fabThroughput * state.fMul * common;
      const tons = (value: number) => fmt(value, 3) + ' t/s';
      expect(card.getByText(t('spaceMiningCapacity')).nextElementSibling?.textContent)
        .toBe(tons(perDrone * (drones + BAL.adDroneCount)));
      expect(card.getByText(t('spaceFabricationCapacity')).nextElementSibling?.textContent)
        .toBe(tons(perFactory * state.fabs));
      expect(card.getByText(t('droneSub', count('drones', drones), tons(perDrone)))).toBeTruthy();
      expect(card.getByText(t('fabSub', count('factories', state.fabs), tons(perFactory)))).toBeTruthy();
    });
  });
}
