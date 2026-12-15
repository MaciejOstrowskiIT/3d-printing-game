import type { ComponentChildren, Ref } from 'preact';
import { useLayoutEffect } from 'preact/hooks';
import { prefs, setPrefs, workshopAccordionEnabled } from '../../i18n';
import { CardHead } from '../common';
import { AlertDot } from '../hud/tabs';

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
  useLayoutEffect(() => {
    // Capture the default as soon as the accordion appears, including across tab switches.
    if (enabled && typeof prefs.peek().workshopFolds?.[id] !== 'boolean') remember(id, startOpen);
  }, [enabled, id]);

  const classes = cls ? 'card ' + cls : 'card';
  const destination = { 'data-note-destination': note, tabIndex: note ? -1 : undefined };
  if (!enabled) return (
    <section class={classes} ref={sectionRef} {...destination}>
      {plainHead ?? <CardHead title={title} aside={plainAside} />}
      {children}
    </section>
  );

  const body = 'fold-' + id;
  return (
    <section class={classes + ' fold' + (open ? '' : ' closed')} ref={sectionRef} {...destination} data-fold={id}>
      <div class="ch fold-head">
        <h2>
          <button type="button" class="fold-btn" aria-expanded={open} aria-controls={body}
            aria-labelledby={body + '-title'} aria-describedby={body + '-summary'} onClick={() => remember(id, !open)}>
            <span class="fold-title" id={body + '-title'}>{title}</span>
            <span class="fold-sum" id={body + '-summary'}>{summary}</span>
            <i class="fold-chev" aria-hidden="true" />
          </button>
        </h2>
        {alert && <AlertDot />}
        {aside !== undefined && <span class="fold-aside">{aside}</span>}
      </div>
      <div id={body} class="fold-body" hidden={!open}>{children}</div>
    </section>
  );
}
