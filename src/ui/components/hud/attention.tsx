import { createContext, type ComponentChildren } from 'preact';
import { useContext, useLayoutEffect, useRef, useState } from 'preact/hooks';
import { useS } from '../../store';
import { t } from '../../i18n';
import { NOTE_TARGETS } from '../../noteTargets';
import { powerPercent, weakPower } from '../../notifications';
import { uiZoomFactor } from '../../uiScale';
import { FilamentAlert } from '../workshop/investments';
import { OrdersLinks } from '../workshop/orders';
import { ClientNote, MarketEffects, MarketOffer, RepairCard, StoryCard } from '../workshop/events';

/** Ties the card slots of the open panel together: `epoch` goes up when the player asks for the waiting cards, and every
 *  slot reports whether a card is waiting in it. */
export interface HoldControl { epoch: number; report: (id: string, waiting: boolean) => void }
export const HoldContext = createContext<HoldControl | null>(null);

/** One card slot of the open notification panel (#575). The cards on screen keep their place while the panel is open,
 *  so nothing moves under the pointer: a card that goes away leaves a placeholder of its height, a card that arrives
 *  is rendered hidden and waits behind the "New" button. A shown card keeps the height it had when the panel opened:
 *  what no longer fits (a second row of market effects) is cut off and waits behind the same button. Only a new width
 *  (the window or the text size changed) measures it again. The next epoch shows what is there now. */
function Hold({ id, children }: { id: string; children: ComponentChildren }) {
  const ctl = useContext(HoldContext);
  const inner = useRef<HTMLDivElement>(null);
  const height = useRef(0);
  const shown = useRef(false);
  const [held, setHeld] = useState(0);
  const [, rerender] = useState(0);
  useLayoutEffect(() => {
    const el = inner.current!;
    const has = () => el.childElementCount > 0;
    height.current = 0;
    let width = 0;
    const release = () => {
      el.style.height = '';
      el.classList.remove('cut');
    };
    release();
    shown.current = has();
    setHeld(0);
    rerender(n => n + 1);
    ctl?.report(id, false);
    const sync = () => {
      const now = has();
      if (shown.current && !now) {
        shown.current = false;
        setHeld(height.current);
      }
      const cut = shown.current && height.current > 0 && el.scrollHeight > el.clientHeight + 1;
      el.classList.toggle('cut', cut);
      ctl?.report(id, now && (!shown.current || cut));
    };
    const ro = new ResizeObserver(() => {
      if (!shown.current) return;
      const w = el.getBoundingClientRect().width;
      if (!height.current || Math.abs(w - width) > 1) {
        release();
        width = w;
        height.current = el.getBoundingClientRect().height / uiZoomFactor();
        if (height.current) el.style.height = `${height.current}px`;
      }
      sync();
    });
    // The slot itself has a fixed height, so growth shows in its cards.
    const watchCards = () => { for (const card of el.children) ro.observe(card); };
    const mo = new MutationObserver(() => { watchCards(); sync(); });
    mo.observe(el, { childList: true });
    ro.observe(el);
    watchCards();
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
