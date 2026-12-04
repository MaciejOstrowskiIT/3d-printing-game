import { signal } from '@preact/signals';
import { dialog, game, ui } from '../../store';

/** Model requested for Sales. The main model is used when no tile was specified. */
export const salesPick = signal<string | null>(null);

export function openSales(id: string | null = null) {
  if (game.s.ph !== 1 || game.s.goal < 1 || (id && !game.s.mdls.includes(id))) return;
  salesPick.value = id;
  ui(s => { s.tab = 'w'; });
  dialog.value = 'sales';
}
