import { AUTOMATIONS, NODE } from './tree';
import { COLORS } from './colors';
import { MODELS } from './models';
import { has, type GameState } from '../core/state';

type L = [string, string];
export type AchievementRarity = 'common' | 'rare' | 'secret';
export interface Achievement {
  id: string;
  n: L;
  d: L;
  icon: string;
  /** Secret achievements hide their name, icon and description until unlocked. */
  rarity: AchievementRarity;
  progress?: { target: number; value: (s: GameState) => number };
  check: (s: GameState) => boolean;
}

const earthAutomations = AUTOMATIONS.filter(id => id !== 'autobud');

/** Use the same counter and threshold for the display and unlock check. */
const counted = (target: number, value: (s: GameState) => number) => ({
  progress: { target, value }, check: (s: GameState) => value(s) >= target,
});

/** Achievements. Order = display order; ids are stored in saves, so never rename them. */
export const ACHIEVEMENTS: Achievement[] = [
  { id: 'first', icon: '🧵', rarity: 'common', n: ['Pierwsza warstwa', 'First layer'], d: ['Wydrukuj pierwszą figurkę.', 'Print your first figurine.'], ...counted(1, s => s.total) },
  { id: 'k1', icon: '📦', rarity: 'common', n: ['Seria próbna', 'Test batch'], d: ['Wydrukuj 1000 figurek.', 'Print 1,000 figurines.'], ...counted(1e3, s => s.total) },
  { id: 'clicker', icon: '👆', rarity: 'rare', n: ['Klikacz', 'Clicker'], d: ['Wydrukuj ręcznie równowartość 1000 figurek.', 'Manually print the equivalent of 1,000 figurines.'], ...counted(1e3, s => s.manualWork + 1e-9) },
  { id: 'm1', icon: '🏗️', rarity: 'common', n: ['Milion warstw', 'A million layers'], d: ['Wydrukuj milion figurek.', 'Print a million figurines.'], ...counted(1e6, s => s.total) },
  { id: 'b1', icon: '🏙️', rarity: 'rare', n: ['Masowa produkcja', 'Mass production'], d: ['Wydrukuj miliard figurek.', 'Print a billion figurines.'], ...counted(1e9, s => s.total) },
  { id: 'auto1', icon: '🖨️', rarity: 'common', n: ['Druga drukarka', 'Second printer'], d: ['Kup pierwszą dodatkową drukarkę.', 'Buy your first extra printer.'], ...counted(1, s => s.auto) },
  { id: 'auto50', icon: '🧱', rarity: 'rare', n: ['Ściana drukarek', 'Wall of printers'], d: ['Miej 50 dodatkowych drukarek.', 'Own 50 extra printers.'], ...counted(50, s => s.auto) },
  { id: 'farm1', icon: '🏭', rarity: 'common', n: ['Rolnik', 'Farmer'], d: ['Zbuduj pierwszą farmę drukarek.', 'Build your first printer farm.'], ...counted(1, s => s.farm) },
  { id: 'farm10', icon: '⚙️', rarity: 'rare', n: ['Agroholding', 'Agribusiness'], d: ['Miej 10 farm drukarek.', 'Own 10 printer farms.'], ...counted(10, s => s.farm) },
  { id: 'order1', icon: '🤝', rarity: 'common', n: ['Pierwszy klient biznesowy', 'First business client'], d: ['Zrealizuj zamówienie specjalne.', 'Deliver a special order.'], ...counted(1, s => s.ordDone) },
  { id: 'order10', icon: '📋', rarity: 'rare', n: ['Solidny dostawca', 'Reliable supplier'], d: ['Zrealizuj 10 zamówień bez żadnej wpadki.', 'Deliver 10 orders without a single failure.'], ...counted(10, s => s.ordFail ? 0 : s.ordDone) },
  { id: 'rich', icon: '💰', rarity: 'rare', n: ['Milioner z garażu', 'Garage millionaire'], d: ['Miej milion na koncie.', 'Have a million in the bank.'], ...counted(1e6, s => s.zl) },
  { id: 'rainbow', icon: '🌈', rarity: 'rare', n: ['Tęcza', 'Rainbow'], d: ['Drukuj w każdym kolorze filamentu.', 'Print in every filament colour.'], ...counted(COLORS.length, s => COLORS.filter((_, i) => s.colorsUsed & (1 << i)).length) },
  { id: 'designs', icon: '🗂️', rarity: 'rare', n: ['Pełny katalog', 'Full catalogue'], d: ['Kup projekty wszystkich modeli.', 'Buy the designs of every model.'], ...counted(MODELS.length, s => MODELS.filter(m => s.mdls?.includes(m.id)).length) },
  { id: 'realist', icon: '🛰️', rarity: 'rare', n: ['Prawdziwy drukarz', 'Real printer'], d: ['Doleć do pasa asteroid na linii realistycznej.', 'Reach the asteroid belt on a realistic line.'], check: s => (s.slow || 1) > 1 && s.ph === 2 },
  { id: 'streak7', icon: '📅', rarity: 'rare', n: ['Stały klient', 'Regular'], d: ['Wyślij zamówienie dnia 7 dni z rzędu.', 'Ship the order of the day 7 days in a row.'], ...counted(7, s => s.dbest ?? 0) },
  { id: 'trendy', icon: '🎨', rarity: 'common', n: ['Na czasie', 'On trend'], d: ['Drukuj w modnym kolorze.', 'Print in the trending colour.'], check: s => s.goal >= 2 && s.col === s.trend && s.total > 0 },
  { id: 'fixer', icon: '🔧', rarity: 'rare', n: ['Złota rączka', 'Handyman'], d: ['Przetrwaj 10 awarii.', 'Survive 10 breakdowns.'], ...counted(10, s => s.fails) },
  { id: 'robots', icon: '🤖', rarity: 'rare', n: ['Firma bez ludzi', 'Nobody at the wheel'], d: ['Odblokuj wszystkie automatyzacje na Ziemi.', 'Unlock every automation on Earth.'], ...counted(earthAutomations.length, s => earthAutomations.filter(id => has(s, id)).length) },
  { id: 'liftoff', icon: '🚀', rarity: 'common', n: ['Houston, drukujemy', 'Houston, we are printing'], d: ['Wyślij drukarnię w kosmos.', 'Send the print shop into space.'], check: s => s.ph === 2 },
  { id: 'half', icon: '🌗', rarity: 'common', n: ['Połowa pasa', 'Half the belt'], d: ['Przetwórz połowę pasa asteroid.', 'Process half of the asteroid belt.'], check: s => s.ph === 2 && s.mat <= s.mat0 / 2 },
  { id: 'sisyphus', icon: '🪨', rarity: 'rare', n: ['Syzyf', 'Sisyphus'], d: ['Ukończ grę bez budowania dronów wydobywczych przez Samoreplikację.', 'Finish the game without Self-replication building any mining drones.'], check: s => s.end && !s.autoDroneBuilt },
  { id: 'line2', icon: '🔁', rarity: 'common', n: ['Druga linia', 'Second line'], d: ['Zacznij nową linię produkcyjną.', 'Start a new production line.'], ...counted(1, s => s.meta.runs) },
  { id: 'threeCrowns', icon: '👑', rarity: 'rare', n: ['Trzy Korony', 'Three Crowns'], d: ['Ukończ grę trzy razy.', 'Finish the game three times.'], ...counted(3, s => s.priorCompletions + Number(s.end)) },
  { id: 'patents20', icon: '📜', rarity: 'rare', n: ['Kancelaria patentowa', 'Patent office'], d: ['Zdobądź łącznie 20 patentów.', 'Earn 20 patents in total.'], ...counted(20, s => s.meta.earned) },
  { id: 'qspent', icon: '⚛️', rarity: 'rare', n: ['Kwantowy inwestor', 'Quantum investor'], d: ['Wydaj punkty kwantowe na pierwszy węzeł badań.', 'Spend quantum points on your first research node.'], check: s => s.done.some(id => !!NODE[id]?.qp) },
  { id: 'skywalker', icon: '⏱️', rarity: 'rare', n: ['SkyWalker', 'SkyWalker'], d: ['Ukończ grę w mniej niż 30 minut aktywnej gry.', 'Finish the game in under 30 minutes of active play.'], check: s => s.end && s.play > 0 && s.play < 30 * 60 },
  { id: 'end', icon: '🌌', rarity: 'secret', n: ['Wszystko jest figurką', 'Everything is a figurine'], d: ['Ukończ grę.', 'Finish the game.'], check: s => s.end },
  { id: 'firstDesign', icon: '📐', rarity: 'common', n: ['Nowy wzór', 'New design'], d: ['Kup pierwszy projekt modelu.', 'Buy your first model design.'], ...counted(1, s => MODELS.filter(model => model.design > 0 && s.mdls.includes(model.id)).length) },
  { id: 'toolbox', icon: '🧰', rarity: 'common', n: ['Wyposażony warsztat', 'Fully stocked toolbox'], d: ['Ulepsz narzędzia warsztatowe do poziomu 5.', 'Upgrade workshop tools to level 5.'], ...counted(5, s => s.clk) },
  { id: 'sales1000', icon: '🛒', rarity: 'common', n: ['Towar schodzi', 'Flying off the shelves'], d: ['Sprzedaj 1000 sztuk w sprzedaży detalicznej.', 'Sell 1,000 pieces through retail.'], ...counted(1000, s => s.sold) },
  { id: 'splitFleet', icon: '🔀', rarity: 'common', n: ['Druga kolejka druku', 'Second print queue'], d: ['Przydziel dodatkową drukarkę do dodatkowego modelu.', 'Assign an extra printer to a secondary model.'], check: s => Object.values(s.fleet).some(count => count > 0) },
  { id: 'solar5', icon: '☀️', rarity: 'common', n: ['Słoneczny dach', 'Solar rooftop'], d: ['Zbuduj 5 paneli słonecznych.', 'Build 5 solar panels.'], ...counted(5, s => s.panels) },
  { id: 'research10', icon: '🔬', rarity: 'common', n: ['Dział rozwoju', 'Research department'], d: ['Odblokuj 10 projektów badawczych.', 'Unlock 10 research projects.'], ...counted(10, s => s.done.length) },
  { id: 'quantumBoot', icon: '💡', rarity: 'rare', n: ['Pierwszy kubit', 'First qubit'], d: ['Włącz komputer kwantowy.', 'Switch on the quantum computer.'], check: s => s.qOn },
  { id: 'miningFleet', icon: '🛸', rarity: 'common', n: ['Flotylla wydobywcza', 'Mining flotilla'], d: ['Zgromadź 25 dronów wydobywczych.', 'Assemble 25 mining drones.'], ...counted(25, s => s.drones) },
  { id: 'orbital10', icon: '🪐', rarity: 'rare', n: ['Przemysł na orbicie', 'Orbital industry'], d: ['Zbuduj 10 fabryk orbitalnych.', 'Build 10 orbital factories.'], ...counted(10, s => s.fabs) },
  { id: 'beltPercent', icon: '☄️', rarity: 'common', n: ['Pierwsza setna pasa', 'One percent of the belt'], d: ['Wydobądź 1% materii pasa asteroid.', 'Mine 1% of the asteroid belt’s matter.'], check: s => s.ph === 2 && s.mat <= s.mat0 * 0.99 },
];

export const ACH: Record<string, Achievement> = Object.fromEntries(ACHIEVEMENTS.map(a => [a.id, a]));
