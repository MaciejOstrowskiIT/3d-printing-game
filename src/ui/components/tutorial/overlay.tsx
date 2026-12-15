import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import { TUTORIAL_STEPS } from '../../../content/tutorial';
import { li, t } from '../../i18n';
import { advanceTutorial, completeTutorial, dialog, exitTutorial, hudPop, pageVisible, tutorial, tutorialStepDone, useS } from '../../store';
import { uiZoomFactor } from '../../uiScale';
import { revealFoldTarget } from '../workshop/fold';

interface Box { left: number; top: number; width: number; height: number }

/** The first target that is on screen (the phone dock and the desktop tabs have different elements). */
function findTarget(selectors: string[], visited: WeakSet<HTMLElement>): HTMLElement | null {
  for (const sel of selectors) {
    for (const el of document.querySelectorAll<HTMLElement>(sel)) {
      if (!visited.has(el) && revealFoldTarget(el)) {
        visited.add(el);
        return null; // Measure after the open card has rendered.
      }
      if (el.getClientRects().length > 0) {
        if (el.closest('.fold')) visited.add(el);
        return el;
      }
    }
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
  const [measured, setMeasured] = useState<{ step: number; box: Box | null }>({ step: -1, box: null });
  const box = measured.step === step ? measured.box : null;
  const card = useRef<HTMLDivElement>(null);
  const visited = useRef({ step, targets: new WeakSet<HTMLElement>() });
  // Re-check "done" on every game change; a short pause shows the finished step before the next one.
  const finished = useS(() => tutorialStepDone());
  const done = tutorialStepDone() || finished;
  useEffect(() => {
    if (!visible || !state || !def || !done) return;
    const id = setTimeout(() => { if (pageVisible.peek()) advanceTutorial(); }, 700);
    return () => clearTimeout(id);
  }, [step, done, !!state, visible]);

  const compact = !!(ui.dialog || (ui.pop && !accent));

  // Follow the target through layout changes and bring newly mounted controls into view.
  useLayoutEffect(() => {
    if (!targets) { setMeasured({ step, box: null }); return; }
    if (!visible) return;
    if (visited.current.step !== step) visited.current = { step, targets: new WeakSet() };
    let last = '';
    let target: HTMLElement | null = null;
    const measure = () => {
      const el = findTarget(targets, visited.current.targets);
      if (!el) { last = ''; target = null; setMeasured({ step, box: null }); return; }
      const z = uiZoomFactor();
      const vw = window.innerWidth / z;
      const vh = window.innerHeight / z;
      let r = el.getBoundingClientRect();
      if (el !== target) {
        target = el;
        if (r.top < 0 || r.bottom > window.innerHeight || r.left < 0 || r.right > window.innerWidth) {
          el.scrollIntoView?.({ block: r.height > window.innerHeight * 0.5 ? 'start' : 'center', behavior: 'auto' });
          r = el.getBoundingClientRect();
        }
      }
      const pad = 6;
      const left = Math.max(pad, r.left / z);
      const right = Math.min(vw - pad, r.right / z);
      let top = Math.max(pad, r.top / z);
      let bottom = Math.min(vh - pad, r.bottom / z);
      const cardEl = card.current;
      if (cardEl && bottom > top) {
        const cr = cardEl.getBoundingClientRect();
        const ch = cr.height / z;
        const willBeHigh = (top + bottom) / 2 > vh / 2;
        if (compact || !willBeHigh) {
          const cardTop = cardEl.classList.contains('bottom')
            ? cr.top / z
            : vh - (window.innerWidth <= 820 ? 92 : 24) - ch;
          if (bottom + pad > cardTop - 4 && top < cardTop - 24) {
            bottom = Math.min(bottom, cardTop - pad - 4);
          }
        } else {
          const cardBottom = cardEl.classList.contains('top') ? cr.bottom / z : 8 + ch;
          if (top - pad < cardBottom + 4 && bottom > cardBottom + 24) {
            top = Math.max(top, cardBottom + pad + 4);
          }
        }
      }
      const b = {
        left: Math.round(left),
        top: Math.round(top),
        width: Math.max(0, Math.round(right - left)),
        height: Math.max(0, Math.round(bottom - top)),
      };
      const box = b.width > 0 && b.height > 0 ? b : null;
      const key = box ? `${box.left},${box.top},${box.width},${box.height}` : 'empty';
      if (key !== last) { last = key; setMeasured({ step, box }); }
    };
    measure();
    const id = setInterval(measure, 250);
    window.addEventListener('resize', measure);
    window.addEventListener('scroll', measure, true);
    return () => { clearInterval(id); window.removeEventListener('resize', measure); window.removeEventListener('scroll', measure, true); };
  }, [step, targets, visible, compact]);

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
  return (
    <div class="tut" data-step={def?.id ?? 'end'}>
      {box && !last && <div key={def?.id} class={'tut-spot' + (accent ? ' buy' : '') + (done ? ' ok' : '')} style={{ left: box.left - 6 + 'px', top: box.top - 6 + 'px', width: box.width + 12 + 'px', height: box.height + 12 + 'px' }} />}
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
