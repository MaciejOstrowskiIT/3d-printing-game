import { signal } from '@preact/signals';
import { dialog, game, ui } from '../../store';

/** Model shown in the Sales dialog; null means the main model. */
export const salesPick = signal<string | null>(null);

/** Opens the Sales dialog for an owned model, or for the main model when no model is given (phone dock, stock panel,
 *  notifications). The dialog lives in the Workshop, so this switches to it; it does nothing before Sales unlocks. */
export function openSales(id: string | null = null) {
  const s = game.s;
  if (s.ph !== 1 || s.goal < 1 || (id !== null && !s.mdls.includes(id))) return;
  salesPick.value = id;
  ui(st => { st.tab = 'w'; });
  dialog.value = 'sales';
}
