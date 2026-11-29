import { EXTRA_PRINTER_TYPE, type PrinterType } from '../../content/printerTypes';
import { gpu, rate1, typeSpeed } from '../../core/formulas';
import type { GameState } from '../../core/state';
import { dedicated, poolSize } from '../../systems/fleet';
import { materialStock } from '../../systems/materials';
import { cub, iso, pts } from './isometric';
import type { RoomActivity, RoomPool } from './roomMotion';

const RESIN = EXTRA_PRINTER_TYPE.resin;
const INDUSTRIAL = EXTRA_PRINTER_TYPE.industrial;

export const specialPrinterCount = (s: GameState) => poolSize(s, RESIN) + poolSize(s, INDUSTRIAL);

function printing(s: GameState, type: PrinterType) {
  return poolSize(s, type) > 0 && materialStock(s, type.material) > 0 && dedicated(s, type) > 0 && typeSpeed(s, type) > 0;
}

export function roomActivity(s: GameState): RoomActivity {
  return {
    fdm: s.ph === 2 || (rate1(s) > 0 && s.fil >= gpu(s)),
    resin: s.ph === 1 && printing(s, RESIN),
    industrial: s.ph === 1 && printing(s, INDUSTRIAL),
    cure: s.ph === 1 && s.curing.length > 0,
  };
}

function panel(x: number, y: number, depth: number, low: number, high: number, fill: string) {
  return `<polygon points="${pts([iso(x, y, high), iso(x, y + depth, high), iso(x, y + depth, low), iso(x, y, low)])}" fill="${fill}"/>`;
}

function lamp(pool: RoomPool, x: number, y: number, z: number, fill: string) {
  const [cx, cy] = iso(x, y, z);
  return `<circle class="bl" data-pool="${pool}" cx="${cx}" cy="${cy}" r="1.4" fill="${fill}"/>`;
}

function resin(x: number, y: number) {
  const w = 0.77, d = 0.95;
  return cub(x, y, w, d, 6, 0, '#626a7c', '#384352', '#26313f') +
    cub(x + 0.06, y + 0.05, w - 0.12, d - 0.1, 16, 6, '#ffd58a', '#d9752c', '#aa4a20') +
    panel(x + w - 0.06, y + 0.16, d - 0.32, 9, 19, '#ffc675') +
    `<g class="hd" data-pool="resin" data-dy="-6">${panel(x + w - 0.06, y + 0.26, d - 0.52, 10, 12, '#864126')}</g>` +
    lamp('resin', x + w, y + 0.72, 3.2, '#6de2ef');
}

function cure(x: number, y: number) {
  const w = 0.79, d = 0.83;
  return cub(x, y, w, d, 5, 0, '#626a7c', '#384352', '#26313f') +
    cub(x + 0.06, y + 0.06, w - 0.12, d - 0.12, 12, 5, '#c8eefe', '#5191b9', '#357293') +
    panel(x + w - 0.06, y + 0.18, d - 0.36, 7, 14, '#9dddef') +
    lamp('cure', x + w, y + 0.53, 3, '#dcf8ff');
}

function industrial(x: number, y: number) {
  const w = 1.12, d = 1.49, front = x + w;
  return cub(x, y, w, d, 43, 0, '#7e8d9e', '#4c596b', '#344254') +
    panel(front, y + 0.09, d - 0.18, 4, 36, '#172c3c') +
    panel(front, y + 0.17, d - 0.34, 7, 33, '#6393ac') +
    panel(front, y + 0.18, d - 0.36, 8, 11, '#bfcdd8') +
    `<g class="hd" data-pool="industrial" data-dx="-10" data-dy="5">${panel(front, y + 0.24, 0.29, 22, 26, '#ffc35a')}</g>` +
    panel(front, y + 0.13, d - 0.26, 37, 39, '#f2b952') +
    lamp('industrial', front, y + 1.29, 41, '#65e3b0');
}

interface ScenePrinter {
  pool: Exclude<RoomPool, 'fdm'>;
  d: number;
  markup: string;
}

/** The front bays stay clear of the FDM floor. A farm can occupy the second industrial bay. */
export function specialPrinters(s: GameState): ScenePrinter[] {
  const items: ScenePrinter[] = [];
  const resinShown = Math.min(2, poolSize(s, RESIN));
  for (let i = 0; i < resinShown; i++) {
    const x = 5.1 + i * 0.9;
    items.push({ pool: 'resin', d: x + 6.7 + 1.72, markup: resin(x, 6.7) });
  }
  if (resinShown) {
    const x = 5.1 + resinShown * 0.9;
    items.push({ pool: 'cure', d: x + 6.7 + 1.62, markup: cure(x, 6.7) });
  }

  const industrialShown = Math.min(s.farm >= 7 ? 1 : 2, poolSize(s, INDUSTRIAL));
  for (let i = 0; i < industrialShown; i++) {
    const y = 5.02 - i * 1.87;
    items.push({ pool: 'industrial', d: 6.68 + y + 2.61, markup: industrial(6.68, y) });
  }

  return items.map(item => ({
    ...item,
    markup: `<g data-printer="${item.pool}">${item.markup}</g>`,
  }));
}
