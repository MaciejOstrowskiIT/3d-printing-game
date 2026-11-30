import { autoCost, spoolPrice } from '../core/formulas';
import type { GameState } from '../core/state';

type L = [string, string];

/** What the tutorial may look at besides the game state: open dialog and HUD panel. */
export interface TutorialUi { dialog: string | null; pop: string | null }
/** Numbers noted when a step starts, so "done" means "changed since then". */
export interface TutorialBase { total: number; sold: number; auto: number; fil: number; materialId: string; manualWork: number; research: number }

export interface TutorialStep {
  id: string;
  /** Workshop view on phones: production, sales. The tab is the Workshop for every step. */
  view: 'p' | 's';
  /** CSS selectors for the spotlight, the first one that is on screen wins (phone dock vs desktop tabs). */
  targets: string[];
  title: L;
  text: L;
  /** Sets the shop up so the step can be done (money for the thing it asks for, and so on). */
  prepare?: (s: GameState) => void;
  done: (s: GameState, base: TutorialBase, ui: TutorialUi) => boolean;
}

/** Scripted steps of the tutorial (systems/tutorial.ts runs them). Each waits for the player's own action. */
export const TUTORIAL_STEPS: TutorialStep[] = [
  {
    id: 'print', view: 'p', targets: ['.dock .pbtn', '.pbtn'],
    title: ['Drukuj ręcznie', 'Print by hand'],
    text: ['Naciśnij „Drukuj” (albo Spację), żeby dołożyć pracy drukarce.', 'Press Print (or Space) to add work to the printer.'],
    done: (s, b) => s.manualWork > b.manualWork,
  },
  {
    id: 'sell', view: 's', targets: ['.workshop-sales'],
    title: ['Sprzedaż', 'Selling'],
    text: ['Klienci kupują sami. Tu ustawiasz cenę: niższa cena to więcej klientów. Poczekaj na pierwszą sprzedaż.', 'Customers buy on their own. You set the price here: a lower price brings more of them. Wait for the first sale.'],
    prepare: s => { s.inv = Math.max(s.inv, 6); },
    done: (s, b) => s.sold > b.sold,
  },
  {
    id: 'filament', view: 'p', targets: ['.materials'],
    title: ['Filament', 'Filament'],
    text: ['Każda figurka zużywa filament. Kup szpulę tutaj albo przełącz materiał.', 'Every figurine uses filament. Buy a spool here, or switch the material.'],
    prepare: s => { s.fil = Math.min(s.fil, 60); s.zl = Math.max(s.zl, spoolPrice(s) + 20); },
    done: (s, b) => s.fil > b.fil + 400 || s.materialId !== b.materialId,
  },
  {
    id: 'printer', view: 'p', targets: ['.workshop-production'],
    title: ['Pierwsza drukarka', 'Your first printer'],
    text: ['Kup dodatkową drukarkę. Będzie drukować obok pierwszej.', 'Buy an extra printer. It prints next to the first one.'],
    prepare: s => { s.zl = Math.max(s.zl, autoCost(s) + 20); },
    done: (s, b) => s.auto > b.auto,
  },
  {
    id: 'chart', view: 'p', targets: ['[data-pop=funds]'],
    title: ['Wykres kasy', 'The money chart'],
    text: ['Dotknij kafelka Środki (najedź na niego na komputerze). Zobaczysz wykres przychodów i wydatków.', 'Tap the Funds tile (hover it on a computer) to see your income and expenses chart.'],
    done: (_s, _b, ui) => ui.pop === 'funds',
  },
  {
    id: 'research', view: 'p', targets: ['.tree .node.ready', '.dock [data-tut=research]', '[data-tut=research]'],
    title: ['Pierwsze badanie', 'Your first research'],
    text: ['Otwórz Rozwój i wydaj moc obliczeniową na węzeł podświetlony na pomarańczowo.', 'Open Research and spend compute on an orange node.'],
    prepare: s => { s.ops = Math.max(s.ops, 320); s.sold = Math.max(s.sold, 55); s.total = Math.max(s.total, s.sold); },
    done: (s, b) => s.done.length > b.research,
  },
  {
    id: 'out', view: 'p', targets: ['[data-pop=fil]'],
    title: ['Gdy zabraknie filamentu', 'When filament runs out'],
    text: ['Gdy filament się kończy, kafelek Filament się czerwieni, a drukarki stają. Kup szpulę w panelu Filament, żeby ruszyć dalej.', 'When filament runs out, the Filament tile turns red and the printers stop. Buy a spool from the Filament panel to get going again.'],
    prepare: s => { s.fil = 0; s.inv = 0; s.zl = Math.max(s.zl, spoolPrice(s) + 5); },
    done: (s, b) => s.fil > b.fil + 400,
  },
  {
    id: 'menu', view: 'p', targets: ['.dock .menu-btn', '.chip.notif'],
    title: ['Powiadomienia i Menu', 'Notifications and the Menu'],
    text: ['Dzwonek zbiera zamówienia, wiadomości i awarie. Na telefonie Ustawienia i Zapis są w Menu. Otwórz jedno z nich.', 'The bell collects orders, messages and breakdowns. On a phone, Settings and Save are in the Menu. Open one of them.'],
    done: (_s, _b, ui) => ui.dialog === 'menu' || ui.pop === 'notif',
  },
];
