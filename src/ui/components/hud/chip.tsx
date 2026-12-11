import type { ComponentChildren } from 'preact';
import { HudIcon, type IconName } from './icons';

export type PopId = 'funds' | 'stock' | 'fil' | 'notif' | 'weekly';

/** Chip that can open a panel on hover (mouse), tap or Enter (touch and keyboard). */
export interface PopControl { open: PopId | null; toggle: (id: PopId, el: HTMLElement) => void; show: (id: PopId, el: HTMLElement) => void; hideSoon: () => void }

/** The pointer type of the last press on a chip. The click that follows a tap cannot be trusted for this: WebKit (iOS
 *  Safari) sends it as a PointerEvent whose pointerType is "mouse". A click with no press before it (screen reader) is
 *  not a mouse either. */
let pressedWith = '';

/** On a phone-width layout a panel is a sheet that covers the tile. Opening it on hover would make it flicker for a still
 *  mouse (the tile loses the pointer, the panel closes, the tile gets it back and opens it again), so there a click
 *  toggles it like a tap. */
const hoverPanels = () => !(typeof matchMedia === 'function' && matchMedia('(max-width: 820px)').matches);

/** Pointer, tap and keyboard wiring that makes an element open its HUD panel. */
export const popHandlers = (pop: PopControl, popId: PopId) => ({
  role: 'button' as const, tabIndex: 0, 'aria-haspopup': 'dialog' as const, 'aria-expanded': pop.open === popId,
  onPointerEnter: (e: PointerEvent) => { if (e.pointerType === 'mouse' && hoverPanels()) pop.show(popId, e.currentTarget as HTMLElement); },
  onPointerLeave: (e: PointerEvent) => { if (e.pointerType === 'mouse' && hoverPanels()) pop.hideSoon(); },
  onPointerDown: (e: PointerEvent) => { pressedWith = e.pointerType; },
  // A mouse already opened the panel on hover; a tap, pen or assistive click toggles it.
  onClick: (e: MouseEvent) => {
    const mouse = pressedWith === 'mouse' && hoverPanels();
    pressedWith = '';
    if (!mouse) pop.toggle(popId, e.currentTarget as HTMLElement);
  },
  // Enter or Space, like a real button. A panel opened from the keyboard takes the focus, so Tab walks through it.
  onKeyDown: (e: KeyboardEvent) => {
    if (e.key !== 'Enter' && e.key !== ' ') return;
    e.preventDefault();
    const opening = pop.open !== popId;
    pop.toggle(popId, e.currentTarget as HTMLElement);
    if (opening) requestAnimationFrame(() => document.querySelector<HTMLElement>('.hud-pop')?.focus());
  },
});

interface ChipProps {
  label: string; value: ComponentChildren; warn?: boolean; show?: boolean; sub?: ComponentChildren; meter?: number; big?: boolean;
  pop?: PopControl; popId?: PopId; children?: ComponentChildren; icon?: IconName; class?: string;
  /** A tile that goes somewhere instead of opening a panel (Compute → Research): a real button; `actHint` is read after the value. */
  onAct?: () => void; actHint?: string;
}

/** A HUD tile: icon and label, the value, an optional sub line and meter. A chevron marks a tile that opens a panel
 *  (down) or goes to another view (right). */
export function Chip({ label, value, warn, show = true, sub, meter, big, pop, popId, children, icon, class: cls, onAct, actHint }: ChipProps) {
  if (!show) return null;
  const opens = !!(pop && popId);
  const className = 'chip' + (warn ? ' warn' : '') + (big ? ' big' : '') + (opens ? ' has-pop' : '') + (onAct ? ' has-act' : '') + (cls ? ' ' + cls : '');
  const body = <>
    <span class="chip-head">{icon && <HudIcon name={icon} />}<small>{label}</small>{(opens || onAct) && <HudIcon name={onAct ? 'go' : 'more'} class="chip-chev" />}</span>
    <b>{value}</b>
    {sub && <small class="chip-sub">{sub}</small>}
    {meter !== undefined && <span class="chip-meter"><i style={{ width: Math.max(0, Math.min(100, meter)) + '%' }} /></span>}
    {children}
  </>;
  if (onAct) return <button type="button" class={className} onClick={onAct}>{body}{actHint && <span class="sr-only">{actHint}</span>}</button>;
  return <div class={className} data-pop={opens ? popId : undefined} {...(opens ? popHandlers(pop!, popId!) : {})}>{body}</div>;
}
