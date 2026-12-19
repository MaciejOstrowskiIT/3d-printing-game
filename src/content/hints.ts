import { autoCost, gpu, spoolPrice } from '../core/formulas';
import type { GameState } from '../core/state';
import { nodeStatus, researchUnlocked } from '../systems/research';
import { TREE } from './tree';

/** Onboarding hints for the first run. `targets`: CSS selectors of the control the hint points at, the first one on
 *  screen wins (phone dock vs desktop), like the tutorial's (content/tutorial.ts). `ring: false` when the control
 *  marks itself (the Print button's own cue). */
export const HINTS = [
  {
    id: 'print', targets: ['.dock .pbtn', '.side .pbtn'], ring: false,
    text: ['Drukarka pracuje sama. Przytrzymaj „Drukuj” albo Spację, żeby dołożyć pracy ręcznie.', 'The printer runs on its own. Hold Print or Space to add work by hand.'],
    when: (s: GameState) => s.goal === 0 && s.fil > 0,
  },
  {
    id: 'sell', targets: ['.workshop-production [data-tut=sales]', '.dock [data-tut=sales]', '[data-pop=stock]'],
    text: ['Klienci kupują figurki automatycznie. Jeśli zapas rośnie, obniż cenę w panelu Sprzedaż.', 'Customers buy figurines automatically. Lower the price in Sales if stock piles up.'],
    when: (s: GameState) => s.goal === 1,
  },
  {
    id: 'spool', targets: ['[data-pop=fil]'],
    text: ['Kończy się filament. Uzupełnij zapas w panelu Materiały.', 'Filament is running low. Restock in Materials.'],
    when: (s: GameState) => s.goal >= 1 && s.fil <= 15 * gpu(s) && s.zl >= spoolPrice(s),
  },
  {
    id: 'printer', targets: ['.workshop-production'],
    text: ['Stać cię na pierwszą dodatkową drukarkę. Kup ją w panelu Inwestycje.', 'You can afford your first extra printer. Buy it in Investments.'],
    when: (s: GameState) => s.goal >= 2 && s.auto === 0 && s.zl >= autoCost(s),
  },
  {
    id: 'research', targets: ['.dock [data-tut=research]', '[data-tut=research]'],
    text: ['Otwórz zakładkę Rozwój i odblokuj pierwszy dostępny projekt.', 'Open Research and unlock your first available project.'],
    when: (s: GameState) => s.done.length === 0 && researchUnlocked(s) && TREE.some(node => nodeStatus(s, node) === 'ready'),
  },
] as const;

export type HintId = typeof HINTS[number]['id'];
