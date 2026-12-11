import type { ComponentChildren, Ref } from 'preact';
import { useEffect } from 'preact/hooks';
import { prefs, setPrefs, t } from '../../i18n';
import { CardHead } from '../common';
import { AlertDot } from '../hud/tabs';

/** Collapsible Workshop cards are a Settings option (#359); off keeps every card open with a plain header. */
export const foldsOn = () => prefs.value.foldCards === true;

const remember = (id: string, open: boolean) => setPrefs({ folds: { ...prefs.peek().folds, [id]: open } });

/** Opens the collapsed card that hides `el`, so a "go to" or the tutorial spotlight can reach it. Returns true when a
 *  card was opened (the caller waits a frame for it to render). A control in the card's header needs no opening. */
export function revealFold(el: Element): boolean {
  const card = el.closest<HTMLElement>('.fold.closed[data-fold]');
  if (!card || card.querySelector('.fold-head')?.contains(el)) return false;
  remember(card.dataset.fold!, true);
  return true;
}

interface FoldProps {
  id: string;
  title: string;
  /** Next to the title in both modes (a count, a status or a header button). */
  aside?: ComponentChildren;
  /** One line shown in the collapsible header instead of `aside`, also while the card is closed. */
  summary?: ComponentChildren;
  /** Something needs the player here: shows the alert dot in the collapsible header. */
  alert?: boolean;
  /** Open or closed the first time this card is shown collapsible. Decided once, never while the game runs: the
   *  Workshop must not move (e2e/layout.spec, CLS). */
  startOpen: boolean;
  class?: string;
  sectionRef?: Ref<HTMLElement>;
  /** Notification "go to" destination (noteTargets.ts). */
  note?: string;
  children: ComponentChildren;
}

/** A card of the Workshop's right column. With the setting on, its header opens and closes it; after the first time
 *  only the player's own clicks decide. With the setting off it is the plain card the Workshop always had. */
export function Fold({ id, title, aside, summary, alert, startOpen, class: cls, sectionRef, note, children }: FoldProps) {
  const on = foldsOn();
  const stored = prefs.value.folds?.[id];
  const open = stored ?? startOpen;
  // The first decision is stored at once, so it never follows the game afterwards, and a card keeps its state when
  // the Workshop is rebuilt or the page reloads.
  useEffect(() => { if (on && stored === undefined) remember(id, open); }, [on, stored === undefined]);
  const base = cls ? 'card ' + cls : 'card';
  const section = { ref: sectionRef, 'data-note-destination': note, tabIndex: note ? -1 : undefined };
  if (!on) return (
    <section class={base} {...section}>
      <CardHead title={title} aside={aside} />
      {children}
    </section>
  );
  const body = 'fold-' + id;
  const line = summary ?? aside;
  return (
    <section class={base + ' fold' + (open ? '' : ' closed')} data-fold={id} {...section}>
      <div class="ch fold-head">
        <h2><button type="button" class="fold-btn" aria-expanded={open} aria-controls={body} onClick={() => remember(id, !open)}>{title}</button></h2>
        {alert && <AlertDot />}
        {line !== undefined && line !== false && <span class="fold-sum">{line}</span>}
        <i class="fold-chev" aria-hidden="true" />
      </div>
      <div id={body} class="fold-body" hidden={!open}>{children}</div>
    </section>
  );
}

/** Settings row: switches the Workshop's right column between plain and collapsible cards. */
export function FoldSetting() {
  return (
    <div class="set-row set-folds">
      <label class="set-check">
        <input type="checkbox" checked={foldsOn()} onChange={e => setPrefs({ foldCards: e.currentTarget.checked })} />
        {t('setFoldCards')}
      </label>
    </div>
  );
}
