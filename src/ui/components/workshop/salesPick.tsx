import { signal } from '@preact/signals';
import { dialog, game, prepareTutorialSales, ui } from '../../store';

/** Model shown in the Sales dialog; null means the main model. */
export const salesPick = signal<string | null>(null);

/** Opens Sales for an owned model or for the main model by default, switching to the Workshop as needed. */
export function openSales(id: string | null = null) {
  const s = game.s;
  if (s.ph !== 1 || s.goal < 1 || (id !== null && !s.mdls.includes(id))) return;
  prepareTutorialSales();
  salesPick.value = id;
  ui(st => { st.tab = 'w'; });
  dialog.value = 'sales';
}
