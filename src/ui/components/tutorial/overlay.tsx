import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import { TUTORIAL_STEPS } from '../../../content/tutorial';
import { li, reducedMotion, t } from '../../i18n';
import { advanceTutorial, dialog, exitTutorial, hudPop, pageVisible, tutorial, tutorialStepDone, useS } from '../../store';

interface Box { left: number; top: number; width: number; height: number }

/** The first target that is on screen (the phone dock and the desktop tabs have different elements). */
function findTarget(selectors: string[]): HTMLElement | null {
  for (const sel of selectors) {
    for (const el of document.querySelectorAll<HTMLElement>(sel)) if (el.getClientRects().length > 0) return el;
  }
  return null;
}

/** The tutorial overlay: a spotlight on the control of the current step and a card with one sentence. The spotlight lets
 *  clicks through, so the player does the real thing. A non-modal dialog: focus moves to the card on every step and
 *  Escape skips the tutorial (unless a panel or dialog is open, where Escape closes that first). */
export function TutorialOverlay() {
  const state = tutorial.value;
  const visible = pageVisible.value;
  const step = state?.step ?? 0;
  const def = TUTORIAL_STEPS[step];
  const [box, setBox] = useState<Box | null>(null);
  const card = useRef<HTMLDivElement>(null);
  // Re-check "done" on every game change; a short pause shows the finished step before the next one.
  const finished = useS(() => tutorialStepDone());
  void dialog.value; void hudPop.value;
  const done = tutorialStepDone() || finished;
  useEffect(() => {
    if (!visible || !state || !def || !done) return;
    const id = setTimeout(() => { if (pageVisible.peek()) advanceTutorial(); }, 700);
    return () => clearTimeout(id);
  }, [step, done, !!state, visible]);

  // Follow the target through layout changes (scrolling, resize, a panel opening).
  useLayoutEffect(() => {
    if (!def) { setBox(null); return; }
    if (!visible) return;
    let last = '';
    const measure = () => {
      const el = findTarget(def.targets);
      if (!el) { if (last) { last = ''; setBox(null); } return; }
      const r = el.getBoundingClientRect();
      const b = { left: Math.round(r.left), top: Math.round(r.top), width: Math.round(r.width), height: Math.round(r.height) };
      const key = `${b.left},${b.top},${b.width},${b.height}`;
      if (key !== last) { last = key; setBox(b); }
    };
    measure();
    const id = setInterval(measure, 250);
    window.addEventListener('resize', measure);
    window.addEventListener('scroll', measure, true);
    return () => { clearInterval(id); window.removeEventListener('resize', measure); window.removeEventListener('scroll', measure, true); };
  }, [step, visible]);

  // Scroll the target into view once per step, and put the focus on the card.
  useEffect(() => {
    if (!def) return;
    const el = findTarget(def.targets);
    el?.scrollIntoView?.({ block: 'center', behavior: reducedMotion() ? 'auto' : 'smooth' });
    card.current?.focus({ preventScroll: true });
  }, [step]);

  useEffect(() => {
    if (!state) return;
    const key = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || e.defaultPrevented) return;
      if (dialog.value || document.querySelector('.hud-pop, dialog[open]')) return;
      exitTutorial();
    };
    document.addEventListener('keydown', key);
    return () => document.removeEventListener('keydown', key);
  }, [!!state]);

  if (!state) return null;
  const last = step >= TUTORIAL_STEPS.length;
  // The card sits on the half of the screen away from the spotlight.
  const high = !box || box.top + box.height / 2 > window.innerHeight / 2;
  // With a panel or dialog open the card shrinks to its title and buttons, so it never covers what the step asks for.
  const compact = !!(hudPop.value || dialog.value);
  return (
    <div class="tut" data-step={def?.id ?? 'end'}>
      {box && !last && <div class={'tut-spot' + (done ? ' ok' : '')} style={{ left: box.left - 6 + 'px', top: box.top - 6 + 'px', width: box.width + 12 + 'px', height: box.height + 12 + 'px' }} />}
      <div ref={card} class={'tut-card ' + (compact ? 'bottom compact' : high ? 'top' : 'bottom')} role="dialog" aria-labelledby="tut-title" aria-describedby="tut-text" tabIndex={-1}>
        <small class="tut-count">{last ? t('tutDone') : t('tutStep', step + 1, TUTORIAL_STEPS.length)}</small>
        <h2 id="tut-title">{last ? t('tutEndTitle') : def.title[li()]}</h2>
        <p id="tut-text">{last ? t('tutEndText') : def.text[li()]}</p>
        <div class="tut-actions">
          {last
            ? <button class="pbtn" onClick={exitTutorial}>{t('tutStartReal')}</button>
            : <>
                <button onClick={advanceTutorial}>{t('tutSkipStep')}</button>
                <button class="ghost" onClick={exitTutorial}>{t('tutSkip')}</button>
              </>}
        </div>
      </div>
    </div>
  );
}
