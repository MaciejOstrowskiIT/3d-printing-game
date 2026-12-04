import { hudTexts as pl } from '../content/i18n/pl/hud';
import { hudTexts as en } from '../content/i18n/en/hud';
import { openHudPanel } from './components/hud/goTo';
import { ordersShown, showOrdersCard } from './components/workshop/orders';
import { game } from './store';

export type NoteTarget = 'orders' | 'filament' | 'repair' | 'market' | 'research' | 'power' | 'achievements';

// Reserved targets fall back to the inbox until their destinations are connected.
const inboxTarget: { go(): void; label: [string, string] } = {
  go: () => openHudPanel('notif'),
  label: [pl.notifOpen, en.notifOpen],
};

export const NOTE_TARGETS: Record<NoteTarget, { go(): void; label: [string, string] }> = {
  orders: {
    go: () => ordersShown(game.s) ? showOrdersCard() : inboxTarget.go(),
    label: [pl.notifOpenOrders, en.notifOpenOrders],
  },
  filament: {
    go: () => openHudPanel(game.s.ph === 1 ? 'fil' : 'notif'),
    label: [pl.notifOpenFilament, en.notifOpenFilament],
  },
  repair: inboxTarget,
  market: inboxTarget,
  research: inboxTarget,
  power: inboxTarget,
  achievements: inboxTarget,
};
