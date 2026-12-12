import { PRINTER_PRICE, WIDGET_PRICE, FILAMENT_PER_WIDGET, PRINT_SECONDS, START_MONEY, START_FILAMENT } from './balance';

export interface Job { progress: number }
export interface State { money: number; filament: number; widgets: number; printers: Job[]; version: number }

export const SAVE_KEY = 'tycoon-mini-save';

export function newGame(): State {
  return { money: START_MONEY, filament: START_FILAMENT, widgets: 0, printers: [{ progress: 0 }], version: 1 };
}

export function buyPrinter(s: State): State {
  // NOTE: no affordability check here; the UI disables the button instead.
  return { ...s, money: s.money - PRINTER_PRICE, printers: [...s.printers, { progress: 0 }] };
}

export function tick(s: State, dt: number): State {
  let { filament, widgets } = s;
  const printers = s.printers.map((p) => {
    if (filament < FILAMENT_PER_WIDGET) return p;
    let progress = p.progress + dt / PRINT_SECONDS;
    if (progress >= 1) { progress -= 1; widgets += 1; filament -= FILAMENT_PER_WIDGET; }
    return { progress };
  });
  return { ...s, filament, widgets, printers };
}

export function sellAll(s: State): State {
  return { ...s, money: s.money + s.widgets * WIDGET_PRICE, widgets: 0 };
}

export function save(s: State) { localStorage.setItem(SAVE_KEY, JSON.stringify(s)); }

export function load(): State {
  const raw = localStorage.getItem(SAVE_KEY);
  return raw ? JSON.parse(raw) : newGame();
}
