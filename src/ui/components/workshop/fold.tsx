import { signal } from '@preact/signals';
import type { ComponentChildren, Ref } from 'preact';
import { useEffect, useState } from 'preact/hooks';
import { storageGet, storageSet } from '../../../platform/Platform';
import { AlertDot } from '../hud/tabs';

const KEY = 'drukarnia-folds';
const read = (): Record<string, boolean> => {
  try { const v = JSON.parse(storageGet(KEY) ?? '{}'); return v && typeof v === 'object' ? v : {}; } catch { return {}; }
};
/** Which cards of the Workshop's right column are open, by id. A UI preference, kept apart from the game save. */
const folds = signal<Record<string, boolean>>(read());
const remember = (id: string, open: boolean) => {
  folds.value = { ...folds.value, [id]: open };
  storageSet(KEY, JSON.stringify(folds.value));
};

interface FoldProps {
  id: string;
  title: string;
  /** One line shown next to the title, also while the card is closed. */
  summary?: ComponentChildren;
  /** Something needs the player here: shows the alert dot. */
  alert?: boolean;
  /** Open or closed the first time this card is shown. Decided once, never while the game runs: the Workshop must not move. */
  startOpen: boolean;
  class?: string;
  sectionRef?: Ref<HTMLElement>;
  note?: string;
  children: ComponentChildren;
}

/** A card of the Workshop's right column with a header that opens and closes it. After the first time the player's own
 *  clicks decide; a card that needs attention keeps the dot in its header even when closed. */
export function Fold({ id, title, summary, alert, startOpen, class: cls, sectionRef, note, children }: FoldProps) {
  const [first] = useState(startOpen);
  // The first decision is stored too, so a card keeps its state when the Workshop is rebuilt (switching tabs).
  useEffect(() => { if (folds.value[id] === undefined) remember(id, first); }, []);
  const open = folds.value[id] ?? first;
  const body = 'fold-' + id;
  return (
    <section class={'card fold ' + (cls ?? '') + (open ? '' : ' closed')} ref={sectionRef} data-note-destination={note} tabIndex={note ? -1 : undefined}
      onFocus={e => { if (note && e.target === e.currentTarget && !open) remember(id, true); }}>
      <div class="ch fold-head">
        <h2><button type="button" class="fold-btn" aria-expanded={open} aria-controls={body} onClick={() => remember(id, !open)}>{title}</button></h2>
        {alert && <AlertDot />}
        {summary !== undefined && <span class="fold-sum">{summary}</span>}
        <i class="fold-chev" aria-hidden="true" />
      </div>
      <div id={body} class="fold-body" hidden={!open}>{children}</div>
    </section>
  );
}
