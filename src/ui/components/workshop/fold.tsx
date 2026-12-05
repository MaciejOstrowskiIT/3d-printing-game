import type { ComponentChildren, Ref } from 'preact';
import { useState } from 'preact/hooks';
import { prefs, setPrefs } from '../../i18n';
import { AlertDot } from '../hud/tabs';

// Keep first-appearance defaults when switching tabs. Only player choices are saved across sessions.
const defaults = new Map<string, boolean>();
export const resetFoldDefaults = () => defaults.clear();

interface FoldProps {
  id: string;
  title: string;
  /** Decorative icon shown before the title. */
  icon?: string;
  /** Optional id for the title text, linked from the section via aria-labelledby. */
  titleId?: string;
  /** One line shown next to the title, also while the card is closed. */
  summary: string;
  /** Something needs the player here: shows the alert dot. */
  alert?: boolean;
  badge?: ComponentChildren;
  /** Open or closed the first time this card is shown. Decided once, never while the game runs: the Workshop must not move. */
  startOpen: boolean;
  class?: string;
  sectionRef?: Ref<HTMLElement>;
  note?: string;
  children: ComponentChildren;
}

/** A card of the Workshop's right column with a header that opens and closes it. After the first time the player's own
 *  clicks decide; a card that needs attention keeps the dot in its header even when closed. */
export function Fold({ id, title, icon, titleId, summary, alert, badge, startOpen, class: cls, sectionRef, note, children }: FoldProps) {
  const [open, setOpen] = useState(() => {
    const saved = prefs.peek().workshopFolds?.[id];
    if (typeof saved === 'boolean') return saved;
    const initial = defaults.get(id) ?? startOpen;
    defaults.set(id, initial);
    return initial;
  });
  const toggle = () => {
    setOpen(!open);
    setPrefs({ workshopFolds: { ...prefs.peek().workshopFolds, [id]: !open } });
  };
  const body = 'fold-' + id;
  return (
    <section class={'card fold ' + (cls ?? '')} ref={sectionRef} aria-labelledby={titleId}
      data-note-destination={note} tabIndex={note ? -1 : undefined}>
      <h2 class="fold-head">
        <button type="button" class="fold-btn" aria-expanded={open} aria-controls={body} onClick={toggle}>
          <span class="fold-title" id={titleId}>{icon && <span aria-hidden="true">{icon} </span>}{title}{badge}</span>
          {alert && <AlertDot />}
          <span class="fold-sum">{summary}</span>
          <i class="fold-chev" aria-hidden="true" />
        </button>
      </h2>
      <div id={body} class="fold-body" hidden={!open}>{children}</div>
    </section>
  );
}
