import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import { TUTORIAL_STEPS } from '../../../content/tutorial';
import { li, reducedMotion, t } from '../../i18n';
import { advanceTutorial, completeTutorial, dialog, exitTutorial, hudPop, pageVisible, tutorial, tutorialStepDone, useS } from '../../store';
import { uiZoomFactor } from '../../uiScale';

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
  const ui = { dialog: dialog.value, pop: hudPop.value };
  const targets = typeof def?.targets === 'function' ? def.targets(ui) : def?.targets;
  const accent = def?.accent?.(ui);
  const [box, setBox] = useState<Box | null>(null);
  const card = useRef<HTMLDivElement>(null);
  // Re-check "done" on every game change; a short pause shows the finished step before the next one.
  const finished = useS(() => tutorialStepDone());
  const done = tutorialStepDone() || finished;
  useEffect(() => {
    if (!visible || !state || !def || !done) return;
    const id = setTimeout(() => { if (pageVisible.peek()) advanceTutorial(); }, 700);
    return () => clearTimeout(id);
  }, [step, done, !!state, visible]);

  // Follow the target through layout changes and bring newly mounted controls into view.
  useLayoutEffect(() => {
    if (!targets) { setBox(null); return; }
    if (!visible) return;
    let last = '';
    let target: HTMLElement | null = null;
    const measure = () => {
      const el = findTarget(targets);
      if (!el) { last = ''; target = null; setBox(null); return; }
      const z = uiZoomFactor();
      let r = el.getBoundingClientRect();
      if (el !== target) {
        target = el;
        if (r.top < 0 || r.bottom > window.innerHeight || r.left < 0 || r.right > window.innerWidth) {
          el.scrollIntoView?.({ block: 'center', behavior: reducedMotion() ? 'auto' : 'smooth' });
          r = el.getBoundingClientRect();
        }
      }
      const b = { left: Math.round(r.left / z), top: Math.round(r.top / z), width: Math.round(r.width / z), height: Math.round(r.height / z) };
      const key = `${b.left},${b.top},${b.width},${b.height}`;
      if (key !== last) { last = key; setBox(b); }
    };
    measure();
    const id = setInterval(measure, 250);
    window.addEventListener('resize', measure);
    window.addEventListener('scroll', measure, true);
    return () => { clearInterval(id); window.removeEventListener('resize', measure); window.removeEventListener('scroll', measure, true); };
  }, [targets, visible]);

  // Move focus only on step changes so opening a HUD panel can keep its own focus.
  useEffect(() => {
    if (def) card.current?.focus({ preventScroll: true });
  }, [def]);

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
  const high = !box || (box.top + box.height / 2) * uiZoomFactor() > window.innerHeight / 2;
  const compact = !!(ui.dialog || (ui.pop && !accent));
  return (
    <div class="tut" data-step={def?.id ?? 'end'}>
      {box && !last && <div class={'tut-spot' + (accent ? ' buy' : '') + (done ? ' ok' : '')} style={{ left: box.left - 6 + 'px', top: box.top - 6 + 'px', width: box.width + 12 + 'px', height: box.height + 12 + 'px' }} />}
      <div ref={card} class={'tut-card ' + (compact ? 'bottom compact' : high ? 'top' : 'bottom')} role="dialog" aria-labelledby="tut-title" aria-describedby="tut-text" tabIndex={-1}>
        <small class="tut-count">{last ? t('tutDone') : t('tutStep', step + 1, TUTORIAL_STEPS.length)}</small>
        <h2 id="tut-title">{last ? t('tutEndTitle') : def.title[li()]}</h2>
        <p id="tut-text">{last ? t('tutEndText') : typeof def.text === 'function' ? t(def.text(ui)) : def.text[li()]}</p>
        <div class="tut-actions">
          {last
            ? <button class="pbtn" onClick={completeTutorial}>{t('tutStartReal')}</button>
            : <>
                <button onClick={advanceTutorial}>{t('tutSkipStep')}</button>
                <button class="ghost" onClick={exitTutorial}>{t('tutSkip')}</button>
              </>}
        </div>
      </div>
    </div>
  );
}
