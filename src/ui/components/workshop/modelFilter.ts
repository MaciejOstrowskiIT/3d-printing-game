import { signal } from '@preact/signals';
import type { PrintModel } from '../../../content/models';
import { PRINTER_TYPES, typeOf, type PrinterType } from '../../../content/printerTypes';

/** Printer type whose models the Production line shows, or null for all of them. View state only: not saved, and a
 *  reload starts on "All". */
export const modelFilter = signal<string | null>(null);

/** One filter chip per printer type that has at least one of the given models, in the order of PRINTER_TYPES. */
export function typeChips(models: readonly PrintModel[]): { type: PrinterType; count: number }[] {
  return PRINTER_TYPES
    .map(type => ({ type, count: models.filter(m => typeOf(m) === type).length }))
    .filter(chip => chip.count > 0);
}

/** The filter in effect. A type none of the models has (another save was loaded) means all, so a filter can never
 *  leave the player with no tiles and no chip to press. */
export const activeFilter = (models: readonly PrintModel[], filter: string | null) =>
  filter && models.some(m => typeOf(m).id === filter) ? filter : null;

/** The models to show as tiles under a filter, in their given order. */
export function filterModels<M extends PrintModel>(models: readonly M[], filter: string | null): M[] {
  const type = activeFilter(models, filter);
  return type ? models.filter(m => typeOf(m).id === type) : [...models];
}
