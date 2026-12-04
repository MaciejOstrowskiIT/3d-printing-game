import { has, type GameState } from '../core/state';
import { filamentWarning } from '../systems/filament';
import { dailyRescueOffered } from '../systems/rewarded/dailyRescue';
import type { NoteTarget } from './noteTargets';
import { platform } from './platform';

/** Things that want the player's attention, derived from the game state (the notification centre and its toasts).
 *  The id is stable while the same thing stays open (an order keeps its id after it is accepted), so a toast
 *  appears once, when it arrives. Informational chips (running market effects, calendar) are not notifications. */
export type NotificationKind = 'story' | 'order' | 'daily' | 'market' | 'breakdown' | 'filament';
export interface Notification { id: string; kind: NotificationKind; urgent: boolean; target?: NoteTarget }

export const NOTIFICATION_KINDS: Record<NotificationKind, { icon: string; target?: NoteTarget }> = {
  story: { icon: '✉️' },
  order: { icon: '📦', target: 'orders' },
  daily: { icon: '📅', target: 'orders' },
  market: { icon: '📈' },
  breakdown: { icon: '⚠️' },
  filament: { icon: '🧵', target: 'filament' },
};

export function notifications(s: GameState): Notification[] {
  const out: Notification[] = [];
  const add = (kind: NotificationKind, id: string, urgent: boolean) => {
    const { target } = NOTIFICATION_KINDS[kind];
    out.push({ id: `${kind}:${id}`, kind, urgent, target });
  };
  if (s.msg) add('story', s.msg, false);
  if (s.ph !== 1) return out;
  const warning = filamentWarning(s);
  if (warning) add('filament', warning, warning === 'out');
  if (s.brk > 0) add('breakdown', String(s.fails), !(has(s, 'kamera') && s.amOn.kamera));
  if (s.ord) add('order', `${s.ordDone + s.ordFail}:${s.ord.c}:${s.ord.n}`, !s.ord.acc);
  if (s.dord && s.dord.day === s.dday && (!s.dord.done || (dailyRescueOffered(s) && platform.rewardedAvailable))) {
    add('daily', String(s.dord.day), false);
  }
  if (s.mev) add('market', `${s.mev.id}:${s.mev.cost}`, true);
  return out;
}
