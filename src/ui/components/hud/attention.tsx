import { createContext, type ComponentChildren } from 'preact';
import { useContext, useLayoutEffect, useRef, useState } from 'preact/hooks';
import { useS } from '../../store';
import { t } from '../../i18n';
import { NOTE_TARGETS } from '../../noteTargets';
import { powerPercent, weakPower } from '../../notifications';
import { FilamentAlert } from '../workshop/investments';
import { OrdersLinks } from '../workshop/orders';
import { ClientNote, MarketEffects, MarketOffer, RepairCard, StoryCard } from '../workshop/events';

/** Ties the card slots of the open panel together: `epoch` goes up when the player asks for the waiting cards, and every
 *  slot reports whether a card is waiting in it. */
export interface HoldControl { epoch: number; report: (id: string, waiting: boolean) => void }
export const HoldContext = createContext<HoldControl | null>(null);

/** One card slot of the open notification panel (#575). The cards on screen keep their place while the panel is open,
 *  so nothing moves under the pointer: a card that goes away leaves a placeholder of its height, a card that arrives
 *  is rendered hidden and waits behind the "New" button. Its height only grows while it is shown (a card whose text
 *  gets shorter keeps its size). The next epoch shows what is there now. */
function Hold({ id, children }: { id: string; children: ComponentChildren }) {
  const ctl = useContext(HoldContext);
  const inner = useRef<HTMLDivElement>(null);
  const tallest = useRef(0);
  const shown = useRef(false);
  const [held, setHeld] = useState(0);
  const [, rerender] = useState(0);
  useLayoutEffect(() => {
    const el = inner.current!;
    const has = () => el.childElementCount > 0;
    tallest.current = 0;
    el.style.minHeight = '';
    shown.current = has();
    setHeld(0);
    rerender(n => n + 1);
    ctl?.report(id, false);
    const sync = () => {
      const now = has();
      if (shown.current && !now) {
        shown.current = false;
        setHeld(tallest.current);
      }
      ctl?.report(id, now && !shown.current);
    };
    const mo = new MutationObserver(sync);
    mo.observe(el, { childList: true });
    const ro = new ResizeObserver(() => {
      if (!shown.current) return;
      const h = el.getBoundingClientRect().height;
      if (h > tallest.current) {
        tallest.current = h;
        el.style.minHeight = `${h}px`;
      }
    });
    ro.observe(el);
    return () => { mo.disconnect(); ro.disconnect(); };
  }, [ctl?.epoch]);
  const on = shown.current;
  return (
    <div class="hold" hidden={!on && !held}>
      {!on && held > 0 && <div class="ev ev-held" style={{ height: `${held}px` }}><p>{t('notifHeld')}</p></div>}
      <div ref={inner} class="hold-in" hidden={!on}>{children}</div>
    </div>
  );
}

/** Weak power: a shortcut to the power card. */
function PowerCard({ close }: { close: () => void }) {
  const power = useS(s => (weakPower(s) ? powerPercent(s) : null));
  if (power === null) return null;
  return (
    <div class="ev bad">
      <div class="evt"><b>{t('power')}</b><p>{t('enLow', power)}</p></div>
      <div class="evb"><button onClick={() => { close(); NOTE_TARGETS.power.go(); }}>{t('notifOpenPower')}</button></div>
    </div>
  );
}

/** "Needs attention" in the notification panel: one slot per kind of card, in a fixed order. */
export function AttentionCards({ close, hidden }: { close: () => void; hidden: boolean }) {
  return (
    <div class="events" aria-label={t('workshopNotices')} role="region" hidden={hidden}>
      <Hold id="filament"><FilamentAlert /></Hold>
      <Hold id="repair"><RepairCard panel /></Hold>
      <Hold id="orders"><OrdersLinks /></Hold>
      <Hold id="story"><StoryCard /></Hold>
      <Hold id="client"><ClientNote /></Hold>
      <Hold id="offer"><MarketOffer /></Hold>
      <Hold id="effects"><MarketEffects /></Hold>
      <Hold id="power"><PowerCard close={close} /></Hold>
    </div>
  );
}
