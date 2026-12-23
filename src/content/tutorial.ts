import { autoCost, spoolPrice } from '../core/formulas';
import type { GameState } from '../core/state';
import type { tutorialTexts } from './i18n/pl/tutorial';
import { NODE } from './tree';

type L = [string, string];
type TutorialTextKey = keyof typeof tutorialTexts;

/** What the tutorial may look at besides the game state: open dialog and HUD panel. */
export interface TutorialUi { dialog: string | null; pop: string | null }
/** Numbers noted when a step starts, so "done" means "changed since then". */
export interface TutorialBase { total: number; sold: number; auto: number; fil: number; materialId: string; manualWork: number; research: number }

export interface TutorialStep {
  id: string;
  /** CSS selectors for the spotlight, the first one that is on screen wins (phone dock vs desktop tabs). */
  targets: string[] | ((ui: TutorialUi) => string[]);
  title: L;
  text: L | ((ui: TutorialUi) => TutorialTextKey);
  accent?: (ui: TutorialUi) => boolean;
  /** Sets the shop up so the step can be done (money for the thing it asks for, and so on). */
  prepare?: (s: GameState) => void;
  done: (s: GameState, base: TutorialBase, ui: TutorialUi) => boolean;
}

const filamentTile = ['[data-pop=fil]'];
const spoolButton = ['.pop-fil .pop-buy button:first-child'];
const filamentOpen = (ui: TutorialUi) => ui.pop === 'fil';
const filamentGuidance = {
  targets: (ui: TutorialUi) => filamentOpen(ui) ? spoolButton : filamentTile,
  accent: filamentOpen,
};

const stockOpen = (ui: TutorialUi) => ui.pop === 'stock';
const stockSalesButton = ['.pop-stock .pop-go'];
const salesTargets = ['.workshop-production [data-tut=sales]', '.dock [data-tut=sales]', '[data-pop=stock]'];
const salesGuidance = {
  targets: (ui: TutorialUi) => stockOpen(ui) ? stockSalesButton : salesTargets,
  accent: stockOpen,
};

/** Scripted steps of the tutorial (systems/tutorial.ts runs them). Each waits for the player's own action. */
export const TUTORIAL_STEPS: TutorialStep[] = [
  {
    id: 'print', targets: ['.dock .pbtn', '.pbtn'],
    title: ['Drukuj ręcznie', 'Print by hand'],
    text: ['Naciśnij „Drukuj” (albo Spację), żeby dołożyć pracy drukarce.', 'Press Print (or Space) to add work to the printer.'],
    done: (s, b) => s.manualWork > b.manualWork,
  },
  {
    id: 'sell', ...salesGuidance,
    title: ['Sprzedaż', 'Selling'],
    text: ui => stockOpen(ui) ? 'tutOpenSales' : 'tutFindSales',
    prepare: s => { s.inv = Math.max(s.inv, 6); },
    // Opening Sales resets the sales baseline for this step.
    done: (s, b, ui) => ui.dialog === 'sales' && s.sold > b.sold,
  },
  {
    id: 'filament', ...filamentGuidance,
    title: ['Filament', 'Filament'],
    text: ui => filamentOpen(ui) ? 'tutBuySpool' : 'tutOpenFilament',
    prepare: s => { s.fil = Math.min(s.fil, 60); s.zl = Math.max(s.zl, spoolPrice(s) + 20); },
    done: (s, b) => s.fil > b.fil + 400 || s.materialId !== b.materialId,
  },
  {
    id: 'printer', targets: ['.workshop-production'],
    title: ['Pierwsza drukarka', 'Your first printer'],
    text: ['Kup dodatkową drukarkę. Będzie drukować obok pierwszej.', 'Buy an extra printer. It prints next to the first one.'],
    prepare: s => { s.zl = Math.max(s.zl, autoCost(s) + 20); },
    done: (s, b) => s.auto > b.auto,
  },
  {
    id: 'chart', targets: ['[data-pop=funds]'],
    title: ['Wykres kasy', 'The money chart'],
    text: ['Dotknij kafelka Środki (najedź na niego na komputerze). Zobaczysz wykres przychodów i wydatków.', 'Tap the Funds tile (hover it on a computer) to see your income and expenses chart.'],
    done: (_s, _b, ui) => ui.pop === 'funds',
  },
  {
    id: 'research', targets: ['.tree-detail[data-node=profil] .tree-unlock', '#n-profil', '.tree .node.ready', '.dock [data-tut=research]', '[data-tut=research]'],
    title: ['Pierwsze badanie', 'Your first research'],
    text: ['Otwórz Rozwój, wybierz pomarańczowe badanie i wydaj moc przyciskiem Odblokuj.', 'Open Research, pick an orange node and spend compute with Unlock.'],
    prepare: s => {
      s.ops = Math.max(s.ops, 320);
      s.sold = Math.max(s.sold, 55);
      s.total = Math.max(s.total, s.sold);
      s.br = NODE.profil.col;
    },
    done: (s, b) => s.done.length > b.research,
  },
  {
    id: 'out', ...filamentGuidance,
    title: ['Gdy zabraknie filamentu', 'When filament runs out'],
    text: ui => filamentOpen(ui) ? 'tutBuySpool' : 'tutOpenEmptyFilament',
    prepare: s => { s.fil = 0; s.inv = 0; s.zl = Math.max(s.zl, spoolPrice(s) + 5); },
    done: (s, b) => s.fil > b.fil + 400,
  },
  {
    id: 'menu', targets: ['.dock .menu-btn', '.chip.notif'],
    title: ['Powiadomienia i Menu', 'Notifications and the Menu'],
    text: ['Dzwonek zbiera zamówienia, wiadomości i awarie. Na telefonie Ustawienia i Zapis są w Menu. Otwórz jedno z nich.', 'The bell collects orders, messages and breakdowns. On a phone, Settings and Save are in the Menu. Open one of them.'],
    done: (_s, _b, ui) => ui.dialog === 'menu' || ui.pop === 'notif',
  },
];
