// @vitest-environment jsdom
import { cleanup, fireEvent, render, waitFor } from '@testing-library/preact';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { TUTORIAL_STEPS } from '../src/content/tutorial';
import { NODE } from '../src/content/tree';
import { createState } from '../src/core/state';
import { serialize } from '../src/core/save';
import { GAME_KEY } from '../src/platform/Platform';
import { TUTORIAL_KEY, tutorialBase, tutorialState } from '../src/systems/tutorial';
import { nodeShown, nodeStatus } from '../src/systems/research';
import { TutorialOverlay } from '../src/ui/components/tutorial/overlay';
import { Fold } from '../src/ui/components/workshop/fold';
import { openSales } from '../src/ui/components/workshop/salesPick';
import { prefs, t } from '../src/ui/i18n';
import { platform } from '../src/ui/platform';
import { act, advanceTutorial, completeTutorial, dialog, exitTutorial, game, loadSavedGame, renameWorkshop, saveConflict, screen, startTutorial, tutorial, tutorialStepDone } from '../src/ui/store';

const mainSave = () => serialize({ ...createState(), total: 777, zl: 123, workshopName: 'Main' }, 1);

beforeEach(() => {
  localStorage.clear();
  exitTutorial();
  saveConflict.value = null;
  localStorage.setItem(GAME_KEY, mainSave());
  loadSavedGame();
  screen.value = 'title';
});

afterEach(() => {
  cleanup();
  prefs.value = { lang: 'en', mute: true };
  vi.restoreAllMocks();
});

describe('tutorial mode', () => {
  it('runs on its own state and leaves the main save and the main game untouched', () => {
    const before = localStorage.getItem(GAME_KEY);
    startTutorial();
    expect(tutorial.value?.step).toBe(0);
    expect(game.s.total).not.toBe(777);
    act('print');
    renameWorkshop('Tutorial shop'); // goes through the save path
    expect(localStorage.getItem(GAME_KEY)).toBe(before);
    expect(localStorage.getItem(TUTORIAL_KEY)).not.toBeNull();
    exitTutorial();
    expect(tutorial.value).toBeNull();
    expect(game.s.total).toBe(777);
    expect(game.s.workshopName).toBe('Main');
    expect(localStorage.getItem(TUTORIAL_KEY)).toBeNull();
    expect(screen.value).toBe('title');
    expect(localStorage.getItem(GAME_KEY)).toBe(before);
  });

  it('moves through the steps when the player does what each asks', () => {
    startTutorial();
    expect(tutorialStepDone()).toBe(false);
    act('print');
    expect(tutorialStepDone()).toBe(true);
    advanceTutorial();
    expect(tutorial.value?.step).toBe(1);
    openSales();
    game.s.sold += 1;
    expect(tutorialStepDone()).toBe(true);
    dialog.value = null;
    advanceTutorial();
    expect(tutorial.value?.step).toBe(2); // filament: the shop is set up so a spool is affordable
    expect(game.s.zl).toBeGreaterThan(0);
    act('spool');
    expect(tutorialStepDone()).toBe(true);
  });

  it('no step is already done when it starts', () => {
    for (let i = 0; i < TUTORIAL_STEPS.length; i++) {
      const s = tutorialState();
      TUTORIAL_STEPS[i].prepare?.(s);
      const base = tutorialBase(s);
      expect(TUTORIAL_STEPS[i].done(s, base, { dialog: null, pop: null }), TUTORIAL_STEPS[i].id).toBe(
        false,
      );
    }
  });

  it('waits for a sale with Sales open even if customers already bought the initial stock', () => {
    startTutorial();
    act('print');
    advanceTutorial();
    expect(TUTORIAL_STEPS[tutorial.value!.step].id).toBe('sell');
    game.s.sold += game.s.inv;
    game.s.inv = 0;
    expect(tutorialStepDone()).toBe(false);
    openSales();
    expect(tutorialStepDone()).toBe(false);
    expect(game.s.inv).toBeGreaterThanOrEqual(1);
    game.s.sold += 1;
    expect(tutorialStepDone()).toBe(true);
  });

  it.each(['filament', 'out'])('guides the %s step from the Filament tile to the first spool button', id => {
    const step = TUTORIAL_STEPS.find(step => step.id === id)!;
    const targets = step.targets;
    expect(typeof targets).toBe('function');
    if (typeof targets !== 'function') return;

    const hud = document.createElement('div');
    hud.innerHTML = '<button data-pop="fil"></button><div class="pop-fil"><div class="pop-buy"><button id="spool"></button><button id="bulk"></button></div></div>';
    const closed = { dialog: null, pop: null };
    const open = { dialog: null, pop: 'fil' };
    expect(hud.querySelector(targets(closed).join(','))).toBe(hud.querySelector('[data-pop=fil]'));
    expect([...hud.querySelectorAll(targets(open).join(','))]).toEqual([hud.querySelector('#spool')]);
    expect(step.accent?.(closed)).toBe(false);
    expect(step.accent?.(open)).toBe(true);
  });

  it('prioritizes the Workshop and dock Sales buttons and guides through the stock panel when open', () => {
    const step = TUTORIAL_STEPS.find(step => step.id === 'sell')!;
    const targets = step.targets;
    expect(typeof targets).toBe('function');
    if (typeof targets !== 'function') return;

    const page = document.createElement('div');
    page.innerHTML = '<section class="workshop-production"><button data-tut="sales"></button></section><nav class="dock"><button data-tut="sales"></button></nav><button data-pop="stock"></button><div class="pop-stock"><button class="pop-go"></button></div>';
    const closed = { dialog: null, pop: null };
    const stock = { dialog: null, pop: 'stock' };
    expect(targets(closed).map(sel => page.querySelector(sel))).toEqual([
      page.querySelector('.workshop-production button'),
      page.querySelector('.dock button'),
      page.querySelector('[data-pop=stock]'),
    ]);
    expect([...page.querySelectorAll(targets(stock).join(','))]).toEqual([page.querySelector('.pop-go')]);
    expect(step.accent?.(closed)).toBe(false);
    expect(step.accent?.(stock)).toBe(true);
  });

  it('opens the research branch with a visible, ready profile node', () => {
    const step = TUTORIAL_STEPS.find(step => step.id === 'research')!;
    const s = tutorialState();
    step.prepare?.(s);
    expect(s.br).toBe(NODE.profil.col);
    expect(nodeShown(s, NODE.profil)).toBe(true);
    expect(nodeStatus(s, NODE.profil)).toBe('ready');
    expect(Array.isArray(step.targets) && step.targets[0]).toBe('.tree-detail[data-node=profil] .tree-unlock');
  });

  it('reveals closed Investments for the printer tutorial step and lets the player close it again', async () => {
    prefs.value = { lang: 'en', mute: true, workshopAccordion: true, workshopFolds: { investments: false } };
    startTutorial();
    for (let i = 0; i < 3; i++) advanceTutorial();
    expect(TUTORIAL_STEPS[tutorial.value!.step].id).toBe('printer');

    const { getByRole } = render(<>
      <Fold id="investments" class="workshop-production" title="Investments" summary="0 printers" startOpen>
        <button type="button">Buy a printer</button>
      </Fold>
      <TutorialOverlay />
    </>);
    const toggle = getByRole('button', { name: 'Investments' });
    await waitFor(() => expect(toggle.getAttribute('aria-expanded')).toBe('true'));
    fireEvent.click(toggle);
    window.dispatchEvent(new Event('resize'));
    expect(toggle.getAttribute('aria-expanded')).toBe('false');
  });

  it('resumes from its own slot', () => {
    startTutorial();
    act('print');
    advanceTutorial();
    renameWorkshop('x');
    const step = tutorial.value!.step;
    exitTutorial();
    localStorage.setItem(TUTORIAL_KEY, JSON.stringify({ step, base: tutorialBase(tutorialState()), state: serialize(tutorialState()) }));
    startTutorial();
    expect(tutorial.value?.step).toBe(step);
    exitTutorial();
  });

  it('enters the Workshop directly from the completion button and keeps tutorial progress separate', () => {
    const before = localStorage.getItem(GAME_KEY);
    const gameplayStart = vi.spyOn(platform, 'gameplayStart');
    const gameplayStop = vi.spyOn(platform, 'gameplayStop');
    startTutorial();
    act('print');
    renameWorkshop('Tutorial shop');
    for (let i = 0; i < TUTORIAL_STEPS.length; i++) advanceTutorial();
    expect(tutorial.value?.step).toBe(TUTORIAL_STEPS.length);

    const { getByRole } = render(<TutorialOverlay />);
    fireEvent.click(getByRole('button', { name: t('tutStartReal') }));

    expect(tutorial.value).toBeNull();
    expect(screen.value).toBe('game');
    expect(gameplayStart).toHaveBeenCalledTimes(2);
    expect(gameplayStop).toHaveBeenCalledTimes(1);
    expect(game.s.total).toBe(777);
    expect(game.s.workshopName).toBe('Main');
    expect(localStorage.getItem(TUTORIAL_KEY)).toBeNull();
    expect(localStorage.getItem(GAME_KEY)).toBe(before);
  });

  it('returns to the title screen from the skip button without entering the Workshop', () => {
    const gameplayStart = vi.spyOn(platform, 'gameplayStart');
    const gameplayStop = vi.spyOn(platform, 'gameplayStop');
    startTutorial();
    const { getByRole } = render(<TutorialOverlay />);
    fireEvent.click(getByRole('button', { name: t('tutSkip') }));

    expect(tutorial.value).toBeNull();
    expect(screen.value).toBe('title');
    expect(gameplayStart).toHaveBeenCalledTimes(1);
    expect(gameplayStop).toHaveBeenCalledTimes(1);
    expect(game.s.total).toBe(777);
    expect(game.s.workshopName).toBe('Main');
  });

  it('preserves save conflict handoff when completing the tutorial after an external save update', () => {
    const gameplayStart = vi.spyOn(platform, 'gameplayStart');
    startTutorial();
    act('print');
    const incoming = serialize({ ...createState(), total: 999, zl: 456, workshopName: 'Other Tab' }, 2);
    localStorage.setItem(GAME_KEY, incoming);

    completeTutorial();

    expect(tutorial.value).toBeNull();
    expect(localStorage.getItem(TUTORIAL_KEY)).toBeNull();
    expect(screen.value).toBe('title');
    expect(gameplayStart).toHaveBeenCalledTimes(1);
    expect(saveConflict.value?.source).toBe('platform');
    expect(saveConflict.value?.current.total).toBe(777);
    expect(saveConflict.value?.incoming.total).toBe(999);
  });

  it('enters a fresh Workshop when completing the tutorial with no existing save', () => {
    localStorage.clear();
    game.reset();
    loadSavedGame();
    screen.value = 'title';

    startTutorial();
    act('print');
    completeTutorial();

    expect(tutorial.value).toBeNull();
    expect(screen.value).toBe('game');
    expect(game.s.total).toBe(0);
    expect(localStorage.getItem(TUTORIAL_KEY)).toBeNull();
  });
});
