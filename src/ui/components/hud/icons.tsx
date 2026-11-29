/** Small line icons for the HUD tiles. Decoration only: the tile's label says what it is. */
const PATHS = {
  funds: 'M12 2v20M17 6H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6',
  filament: 'M12 3a9 9 0 1 0 0 18 9 9 0 1 0 0-18M12 9a3 3 0 1 0 0 6 3 3 0 1 0 0-6',
  stock: 'M3 7l9-4 9 4v10l-9 4-9-4zM3 7l9 4 9-4M12 11v10',
  compute: 'M7 7h10v10H7zM10 3v4M14 3v4M10 17v4M14 17v4M3 10h4M3 14h4M17 10h4M17 14h4',
  power: 'M13 2 4 14h7l-1 8 9-12h-7z',
  matter: 'M12 4a8 8 0 1 0 0 16 8 8 0 1 0 0-16M9 10h.01M14 14h.01M14 8.5h.01',
  time: 'M12 3a9 9 0 1 0 0 18 9 9 0 1 0 0-18M12 7v5l3 2',
  real: 'M12 3a9 9 0 1 0 0 18 9 9 0 1 0 0-18M12 8v4M12 16h.01',
  /** Opens a panel. */
  more: 'M6 9l6 6 6-6',
  /** Goes to another view. */
  go: 'M9 6l6 6-6 6',
} as const;

export type IconName = keyof typeof PATHS;

export const HudIcon = ({ name, class: cls = 'chip-icon' }: { name: IconName; class?: string }) => (
  <svg class={cls} width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"
    stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d={PATHS[name]} /></svg>
);
