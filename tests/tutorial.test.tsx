// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest';
import { TUTORIAL_STEPS } from '../src/content/tutorial';
import { NODE } from '../src/content/tree';
import { createState } from '../src/core/state';
import { serialize } from '../src/core/save';
import { GAME_KEY } from '../src/platform/Platform';
import { TUTORIAL_KEY, tutorialBase, tutorialState } from '../src/systems/tutorial';
import { nodeShown, nodeStatus } from '../src/systems/research';
import { act, advanceTutorial, exitTutorial, game, loadSavedGame, renameWorkshop, screen, startTutorial, tutorial, tutorialStepDone } from '../src/ui/store';

const mainSave = () => serialize({ ...createState(), total: 777, zl: 123, workshopName: 'Main' }, 1);

beforeEach(() => {
  localStorage.clear();
  exitTutorial();
  localStorage.setItem(GAME_KEY, mainSave());
  loadSavedGame();
  screen.value = 'title';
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
    game.s.sold += 1;
    expect(tutorialStepDone()).toBe(false);
    tutorial.value = { ...tutorial.value!, salesSeen: true };
    expect(tutorialStepDone()).toBe(true);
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

  it('opens the research branch with a visible, ready profile node', () => {
    const step = TUTORIAL_STEPS.find(step => step.id === 'research')!;
    const s = tutorialState();
    step.prepare?.(s);
    expect(s.br).toBe(NODE.profil.col);
    expect(nodeShown(s, NODE.profil)).toBe(true);
    expect(nodeStatus(s, NODE.profil)).toBe('ready');
    expect(Array.isArray(step.targets) && step.targets[0]).toBe('#n-profil');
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
});
