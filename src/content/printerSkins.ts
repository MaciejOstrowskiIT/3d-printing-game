export interface PrinterSkin {
  id: string;
  /** CSS colour value for the printer frame (`--frame`). */
  frame: string;
}

export const PRINTER_SKINS = [
  { id: 'skin-copper', frame: '#b86b38' },
] as const satisfies readonly PrinterSkin[];

export type PrinterSkinId = (typeof PRINTER_SKINS)[number]['id'];

export const PRINTER_SKIN: Record<string, PrinterSkin> = Object.fromEntries(
  PRINTER_SKINS.map(skin => [skin.id, skin]),
);

/** Returns the active printer skin only when it is known and owned; otherwise falls back to default (undefined). */
export function resolvePrinterSkin(
  chosen: string | undefined,
  ownedIds: readonly string[],
): PrinterSkin | undefined {
  if (!chosen || !ownedIds.includes(chosen)) return undefined;
  return PRINTER_SKIN[chosen];
}
