import type { ComponentChildren, Ref } from 'preact';
import { useLayoutEffect, useRef } from 'preact/hooks';
import { prefs, setPrefs, t, workshopAccordionEnabled } from '../../i18n';
import { CardHead } from '../common';
import { AlertDot } from '../hud/tabs';

/** Card open/close motion (#586). Off with Settings → Reduce motion or the system setting (App sets data-motion). */
export const foldMotion = () => typeof document !== 'undefined' && document.documentElement.dataset.motion === 'full';
const OPEN_MS = 220;
const CLOSE_MS = 180;

/** Run a height + fade animation on a card body; overflow is clipped only while it runs. */
function slide(el: HTMLElement, from: number, to: number, ms: number, done?: () => void) {
  if (typeof el.animate !== 'function') { done?.(); return; }
  el.getAnimations().forEach(a => a.cancel());
  el.style.overflow = 'clip';
  const a = el.animate(
    [{ height: `${from}px`, opacity: from ? 1 : 0 }, { height: `${to}px`, opacity: to ? 1 : 0 }],
    { duration: ms, easing: to ? 'cubic-bezier(.2,.7,.3,1)' : 'cubic-bezier(.4,0,1,1)', fill: done ? 'forwards' : 'none' },
  );
  const end = () => { el.style.overflow = ''; done?.(); };
  a.onfinish = end;
  a.oncancel = () => { el.style.overflow = ''; };
}

function remember(id: string, open: boolean) {
  setPrefs({ workshopFolds: { ...prefs.peek().workshopFolds, [id]: open } });
}

/** Reveal a card destination or a control in its hidden body before scrolling or focusing it. */
export function revealFoldTarget(target: HTMLElement) {
  const section = target.matches('.fold.closed') ? target : target.closest('.fold-body[hidden]')?.parentElement;
  const id = section?.dataset.fold;
  if (!id) return false;
  remember(id, true);
  return true;
}

interface FoldProps {
  id: string;
  title: string;
  summary: string;
  alert?: boolean;
  startOpen: boolean;
  aside?: ComponentChildren;
  plainAside?: ComponentChildren;
  plainHead?: ComponentChildren;
  collapsible?: boolean;
  class?: string;
  sectionRef?: Ref<HTMLElement>;
  note?: string;
  children: ComponentChildren;
}

export function Fold({
  id, title, summary, alert, startOpen, aside, plainAside = aside, plainHead,
  collapsible = true, class: cls, sectionRef, note, children,
}: FoldProps) {
  const enabled = collapsible && workshopAccordionEnabled();
  const saved = enabled ? prefs.value.workshopFolds?.[id] : undefined;
  const open = typeof saved === 'boolean' ? saved : startOpen;
  const bodyRef = useRef<HTMLDivElement>(null);
  const wasOpen = useRef(open);
  useLayoutEffect(() => {
    const el = bodyRef.current;
    if (el && open && !wasOpen.current) {
      if (foldMotion()) slide(el, 0, el.scrollHeight, OPEN_MS);
      else el.getAnimations?.().forEach(a => a.cancel());
    }
    // The closing slide holds its last frame until the body is hidden; drop it now.
    if (el && !open && wasOpen.current) el.getAnimations?.().forEach(a => a.cancel());
    wasOpen.current = open;
  }, [open]);
  const toggle = () => {
    const el = bodyRef.current;
    // Closing: slide the body up first, then hide it, so the cards below glide instead of jumping.
    if (open && el && foldMotion()) slide(el, el.offsetHeight, 0, CLOSE_MS, () => remember(id, false));
    else remember(id, !open);
  };
  useLayoutEffect(() => {
    // Capture the default as soon as the accordion appears, including across tab switches.
    if (enabled && typeof prefs.peek().workshopFolds?.[id] !== 'boolean') remember(id, startOpen);
  }, [enabled, id]);

  const classes = cls ? 'card ' + cls : 'card';
  const destination = { 'data-note-destination': note, tabIndex: note ? -1 : undefined };
  if (!enabled) return (
    <section class={classes} ref={sectionRef} {...destination} data-card={id}>
      {plainHead ?? <CardHead title={title} aside={plainAside} />}
      {children}
    </section>
  );

  const body = 'fold-' + id;
  return (
    <section class={classes + ' fold' + (open ? '' : ' closed')} ref={sectionRef} {...destination} data-fold={id} data-card={id}>
      <div class="ch fold-head">
        <h2>
          <button type="button" class="fold-btn" aria-expanded={open} aria-controls={body}
            aria-labelledby={body + '-title'} aria-describedby={body + '-summary'} onClick={toggle}>
            <span class="fold-title" id={body + '-title'}>{title}</span>
            <span class="fold-sum" id={body + '-summary'}>{summary}</span>
            <i class="fold-chev" aria-hidden="true" />
          </button>
        </h2>
        {alert && <AlertDot />}
        {aside !== undefined && <span class="fold-aside">{aside}</span>}
      </div>
      <div id={body} class="fold-body" hidden={!open} ref={bodyRef}>{children}</div>
    </section>
  );
}

type ViewTransitionDoc = Document & { startViewTransition?: (update: () => Promise<void>) => { finished: Promise<void> } };

/** Name each Workshop card for the view transition only while it runs, so the cards glide to their new size. */
function nameCards(on: boolean) {
  for (const el of document.querySelectorAll<HTMLElement>('.workshop-tools [data-card]')) {
    el.style.viewTransitionName = on ? `card-${el.dataset.card}` : '';
  }
}

/** Top of the Workshop's right column (#586): switch collapsible cards on or off without opening Settings.
 *  It is the same preference as Settings → Collapsible Workshop cards. */
export function FoldModeToggle() {
  const on = workshopAccordionEnabled();
  const flip = () => {
    const apply = () => setPrefs({ workshopAccordion: !on });
    const doc = document as ViewTransitionDoc;
    if (!foldMotion() || typeof doc.startViewTransition !== 'function') { apply(); return; }
    nameCards(true);
    const vt = doc.startViewTransition(async () => {
      apply();
      await new Promise<void>(resolve => setTimeout(resolve, 0)); // Preact renders the new layout
      nameCards(true);
    });
    vt.finished.finally(() => nameCards(false));
  };
  return (
    <div class="fold-mode">
      <button type="button" class="fold-mode-btn" title={t('foldModeTip')} onClick={flip}>
        <i class={'fold-mode-icon' + (on ? ' on' : '')} aria-hidden="true" />
        {on ? t('foldModeOff') : t('foldModeOn')}
      </button>
    </div>
  );
}
