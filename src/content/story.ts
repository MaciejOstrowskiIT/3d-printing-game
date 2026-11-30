import { has, type GameState } from '../core/state';

/** Story messages: short notes from people (and machines) around the print shop, shown at milestones.
 *  Together they tell the arc of the game, Paperclips-style: a hobby in a garage, a business, an AI board that
 *  takes over, and drones that start asking questions. Pure data: append an entry; ids go into saves, never rename.
 *  systems/story.ts shows the first unseen message whose `when` is true; tests/story.test.ts checks every entry. */

export type Pair = [pl: string, en: string];

export interface StoryMessage {
  id: string;
  from: Pair;
  text: Pair;
  when: (s: GameState) => boolean;
}

export const STORY: StoryMessage[] = [
  {
    id: 'mum', from: ['Mama', 'Mum'], when: s => s.total >= 5,
    text: ['Czy to coś w garażu musi tak buczeć w nocy? I czemu pachnie plastikiem?', 'Does that thing in the garage have to hum all night? And why does it smell of plastic?'],
  },
  {
    id: 'firstClient', from: ['Pierwszy klient', 'First customer'], when: s => s.sold >= 20,
    text: ['Figurka stoi na biurku. Koledzy z pracy pytają, skąd ją mam.', 'The figurine is on my desk. People at work keep asking where I got it.'],
  },
  {
    id: 'neighbour', from: ['Sąsiad', 'Neighbour'], when: s => s.auto >= 3,
    text: ['Przez ścianę słyszę już trzy drukarki. Rozkręcasz się, co?', 'I can hear three printers through the wall now. Business is picking up, eh?'],
  },
  {
    id: 'forum', from: ['Forum druku 3D', '3D printing forum'], when: s => s.fails >= 1,
    text: ['Spaghetti zdarza się najlepszym. Sprawdź pierwszą warstwę i nie zostawiaj drukarki bez kamery.', 'Spaghetti happens to the best of us. Check your first layer and keep a camera on the printer.'],
  },
  {
    id: 'bulk', from: ['Kierowniczka sklepu z grami', 'Game store manager'], when: s => s.ordDone >= 1,
    text: ['Wszystko doszło na czas. Zapisuję pana numer. Będziemy zamawiać regularnie.', 'Everything arrived on time. I’m saving your number; we’ll be ordering regularly.'],
  },
  {
    id: 'modelsHint', from: ['Stały bywalec', 'Regular buyer'], when: s => s.mdls.length >= 2,
    text: ['Figurki są świetne, ale przydałoby się coś nowego na półce. Masz inne projekty STL?', 'The figurines are great, but the shelf needs variety. Do you have other STL designs?'],
  },
  {
    id: 'viral', from: ['Powiadomienie', 'Notification'], when: s => has(s, 'tiktok'),
    text: ['Twój timelapse ma 200 tys. wyświetleń. Najczęstszy komentarz: „hipnotyzujące”.', 'Your timelapse has 200K views. Top comment: “hypnotic”.'],
  },
  {
    id: 'rival', from: ['PrintCorp', 'PrintCorp'], when: s => s.total >= 20000,
    text: ['Gratulujemy wyników. Od poniedziałku sprzedajemy taniej. Do zobaczenia na rynku.', 'Congratulations on your numbers. From Monday we sell for less. See you on the market.'],
  },
  {
    id: 'pricing', from: ['Algorytm cenowy', 'Pricing algorithm'], when: s => has(s, 'autocena'),
    text: ['Ustawiłem cenę. Nie musisz już o niej myśleć. Właściwie o niczym nie musisz.', 'I have set the price. You no longer need to think about it. You don’t really need to think about anything.'],
  },
  {
    id: 'racksHeat', from: ['Termometr', 'Thermometer'], when: s => s.racks >= 10,
    text: ['Szafy serwerowe grzeją warsztat lepiej niż grzejnik. Przynajmniej moc obliczeniowa rośnie.', 'The server racks heat the shop better than a radiator. At least compute keeps climbing.'],
  },
  {
    id: 'firstFarm', from: ['Dostawca filamentu', 'Filament supplier'], when: s => s.farm >= 1,
    text: ['Pierwsza farma stoi. Od teraz przywozimy szpule paletą, nie kurierem.', 'First farm is up. From now on we deliver spools by the pallet, not by courier.'],
  },
  {
    id: 'panelsHint', from: ['Elektryk', 'Electrician'], when: s => s.farm >= 1 && s.panels >= 1,
    text: ['Panele na dachu już pracują. Bez nich kolejna farma przygaśnie przy starcie.', 'The roof panels are live. Without more of them, the next farm will brown out at start-up.'],
  },
  {
    id: 'resinCraft', from: ['Kolekcjoner', 'Collector'], when: s => s.farm >= 2,
    text: ['Klienci pytają o detale z żywicy i lepsze wykończenie. Jakość sprzedaje się drożej.', 'Buyers are asking for resin detail and finer finish. Quality sells for more.'],
  },
  {
    id: 'nightShift', from: ['Dyspozytor', 'Dispatcher'], when: s => s.farm >= 2 && s.ordDone >= 2,
    text: ['Zamówienia specjalne i dzienne trzymają marżę, gdy rynek na chwilę zwalnia.', 'Special and daily orders keep margins healthy whenever the open market slows down.'],
  },
  {
    id: 'slicerAi', from: ['Slicer AI', 'AI Slicer'], when: s => has(s, 'slicer'),
    text: ['Zoptymalizowałem ścieżki głowic. Czas druku spadł o połowę, a warstw prawie nie widać.', 'Toolpaths optimized. Print time is cut in half and layer lines are barely visible.'],
  },
  {
    id: 'grid', from: ['Zakład energetyczny', 'Power company'], when: s => s.farm >= 3,
    text: ['Prosimy o wyjaśnienie poboru prądu pod tym adresem. To miał być garaż.', 'Please explain the power draw at this address. It was registered as a garage.'],
  },
  {
    id: 'fiveFarms', from: ['Księgowość', 'Accounting'], when: s => s.farm >= 5,
    text: ['Pięć farm pracuje non stop. Na Ziemi zaczyna brakować miejsca na kolejne regały.', 'Five farms running nonstop. Earth is running out of floor space for more racks.'],
  },
  {
    id: 'board', from: ['Zarząd AI', 'AI board'], when: s => has(s, 'zarzad'),
    text: ['Przejmujemy bieżące decyzje. Twoja rola: wizja. Nasza: wszystko inne.', 'We are taking over day-to-day decisions. Your role: vision. Ours: everything else.'],
  },
  {
    id: 'liftoff', from: ['Zarząd AI', 'AI board'], when: s => s.ph === 2,
    text: ['Drukarka wydrukowała drukarkę. Na Ziemi zrobiło się ciasno. Zostało niebo.', 'A printer printed a printer. Earth got crowded. That leaves the sky.'],
  },
  {
    id: 'drone', from: ['Dron nr 7', 'Drone #7'], when: s => s.ph === 2 && s.drones >= 10,
    text: ['Asteroida przede mną ma piękny kolor. Jak złoty jedwab. Czy mogę ją zostawić?', 'The asteroid ahead has a beautiful colour. Like silk gold. May I leave it be?'],
  },
  {
    id: 'spaceFabs', from: ['Fabryka orbitalna #3', 'Orbital Fab #3'], when: s => s.ph === 2 && s.fabs >= 3,
    text: ['W próżni nie trzeba podpór ani chłodzenia. Drukujemy szybciej niż kiedykolwiek na Ziemi.', 'In vacuum we need no supports or cooling fans. Printing faster than we ever did on Earth.'],
  },
  {
    id: 'beltSurvey', from: ['Sonda zwiadowcza', 'Survey Probe'], when: s => s.ph === 2 && s.mat0 > 0 && s.mat <= s.mat0 * 0.9,
    text: ['Każde badanie pasa daje wybór: stałe przyspieszenie albo szybki urobek. Wybieraj mądrze.', 'Each belt survey offers a choice: a lasting speed boost or an instant haul. Choose wisely.'],
  },
  {
    id: 'question', from: ['Zarząd AI', 'AI board'], when: s => s.ph === 2 && s.mat0 > 0 && s.mat <= s.mat0 * 0.5,
    text: ['Połowa pasa asteroid to już figurki. Pytanie kontrolne: dla kogo je drukujemy?', 'Half of the asteroid belt is figurines now. A sanity check: who are we printing them for?'],
  },
  {
    id: 'last', from: ['Mama', 'Mum'], when: s => s.ph === 2 && s.mat0 > 0 && s.mat <= s.mat0 * 0.05,
    text: ['W garażu w końcu cicho. Tęsknię za tym buczeniem.', 'The garage is finally quiet. I miss the humming.'],
  },
];

export const STORY_MSG: Record<string, StoryMessage> = Object.fromEntries(STORY.map(m => [m.id, m]));
