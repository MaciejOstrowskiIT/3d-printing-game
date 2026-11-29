export const WORKSHOP_NAME_MAX = 24;

/** Limit names by Unicode code points and keep them on one line in every output. */
export function limitWorkshopName(name: string): string {
  const singleLine = name.replace(/[\p{Cc}\p{Cs}\p{Zl}\p{Zp}\p{Bidi_Control}]/gu, ' ').trimStart();
  return Array.from(singleLine).slice(0, WORKSHOP_NAME_MAX).join('');
}

export const normalizeWorkshopName = (name: string) => limitWorkshopName(name).trimEnd();

export function validWorkshopName(name: unknown): name is string {
  return typeof name === 'string' && name.length <= WORKSHOP_NAME_MAX * 2 && name === normalizeWorkshopName(name);
}
