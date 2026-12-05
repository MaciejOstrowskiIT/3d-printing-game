import { hudTexts as pl } from '../content/i18n/pl/hud';
import { hudTexts as en } from '../content/i18n/en/hud';
import { surveysUnlocked } from '../systems/beltSurvey';
import { researchUnlocked } from '../systems/research';
import { racksUnlocked } from '../systems/serverRacks';
import { openHudPanel } from './components/hud/goTo';
import { openSales } from './components/workshop/salesPick';
import { ordersShown, showOrdersCard } from './components/workshop/orders';
import { reducedMotion } from './i18n';
import { game, ui } from './store';
import { MAIN_PANEL_ID } from './tablist';

export type NoteTarget =
  | 'orders' | 'filament' | 'repair' | 'market' | 'story' | 'power' | 'achievements'
  | 'sales' | 'printers' | 'marketing' | 'research' | 'racks' | 'space' | 'surveys';

const inboxTarget: { go(): void; label: [string, string] } = {
  go: () => openHudPanel('notif'),
  label: [pl.notifOpen, en.notifOpen],
};

function goToCard(selector: string, tab: 'w' | 'r' = 'w', controls = 'button:enabled:not(.fold-btn)') {
  ui(s => { s.tab = tab; });
  // Give the tab and phone view time to render before looking for the card.
  requestAnimationFrame(() => {
    const card = document.getElementById(MAIN_PANEL_ID)?.querySelector<HTMLElement>(selector);
    if (!card) {
      inboxTarget.go();
      return;
    }
    const focus = () => {
      const body = card.querySelector<HTMLElement>('.fold-body') ?? card;
      const destination = body.querySelector<HTMLElement>(controls) ?? card;
      destination.scrollIntoView?.({ block: 'center', behavior: reducedMotion() ? 'auto' : 'smooth' });
      destination.focus({ preventScroll: true });
    };
    const toggle = card.closest('.fold')?.querySelector<HTMLButtonElement>('.fold-btn[aria-expanded="false"]');
    if (toggle) {
      toggle.click();
      requestAnimationFrame(focus);
    } else focus();
  });
}

/** Breakdowns, market offers and story messages live as cards in the notification panel, so the Workshop page never
 *  moves when they arrive (e2e/layout.spec). Open the panel and focus the card's action. */
function goToPanelCard(destination: string) {
  openHudPanel('notif');
  const focus = (tries = 0) => {
    const card = document.querySelector<HTMLElement>(`.hud-pop [data-note-destination="${destination}"]`);
    if (!card) { if (tries < 8) requestAnimationFrame(() => focus(tries + 1)); return; }
    (card.querySelector<HTMLElement>('button:enabled') ?? card).focus();
  };
  requestAnimationFrame(() => focus());
}

export const NOTE_TARGETS: Record<NoteTarget, { go(): void; label: [string, string] }> = {
  orders: {
    go: () => ordersShown(game.s) ? showOrdersCard() : inboxTarget.go(),
    label: [pl.notifOpenOrders, en.notifOpenOrders],
  },
  filament: {
    go: () => openHudPanel(game.s.ph === 1 ? 'fil' : 'notif'),
    label: [pl.notifOpenFilament, en.notifOpenFilament],
  },
  repair: {
    go: () => game.s.ph === 1 && game.s.brk > 0 ? goToPanelCard('repair') : inboxTarget.go(),
    label: [pl.notifOpenRepair, en.notifOpenRepair],
  },
  market: {
    go: () => game.s.ph === 1 && game.s.mev ? goToPanelCard('market') : inboxTarget.go(),
    label: [pl.notifOpenMarket, en.notifOpenMarket],
  },
  story: {
    go: () => game.s.msg ? goToPanelCard('story') : inboxTarget.go(),
    label: [pl.notifOpenStory, en.notifOpenStory],
  },
  power: {
    go: () => game.s.ph === 1 && game.s.farmOn ? goToCard('[data-note-destination="power"]') : inboxTarget.go(),
    label: [pl.notifOpenPower, en.notifOpenPower],
  },
  sales: {
    go: () => game.s.ph === 1 && game.s.goal >= 1
      ? openSales()
      : inboxTarget.go(),
    label: [pl.notifOpenSales, en.notifOpenSales],
  },
  printers: {
    go: () => game.s.ph === 1 && game.s.goal >= 2 ? goToCard('.printer-investment') : inboxTarget.go(),
    label: [pl.notifOpenPrinters, en.notifOpenPrinters],
  },
  marketing: {
    go: () => game.s.ph === 1 && game.s.goal >= 4 ? goToCard('.marketing-investment') : inboxTarget.go(),
    label: [pl.notifOpenMarketing, en.notifOpenMarketing],
  },
  research: {
    go: () => researchUnlocked(game.s) ? goToCard('[data-note-destination="research"]', 'r') : inboxTarget.go(),
    label: [pl.notifOpenResearch, en.notifOpenResearch],
  },
  racks: {
    go: () => racksUnlocked(game.s) ? goToCard('.racks', 'r') : inboxTarget.go(),
    label: [pl.notifOpenRacks, en.notifOpenRacks],
  },
  space: {
    go: () => game.s.ph === 2 ? goToCard('.space-belt', 'w', '.buy:enabled') : inboxTarget.go(),
    label: [pl.notifOpenSpace, en.notifOpenSpace],
  },
  surveys: {
    go: () => surveysUnlocked(game.s) ? goToCard('.belt-survey') : inboxTarget.go(),
    label: [pl.notifOpenSurveys, en.notifOpenSurveys],
  },
  achievements: inboxTarget,
};
