import type { Pair } from './models';

/** Regular clients for special orders (systems/clients.ts): each has preferred models/material,
 *  a reputation track (0..BAL.clientMaxRep), and a short 3–4 message series between orders. */
export interface RegularClient {
  id: string;
  name: Pair;
  quote: Pair;
  models: readonly string[];
  material?: string;
  /** Minimum goal index required before this client starts ordering (0 = from the start of orders). */
  minGoal?: number;
  series: readonly Pair[];
}

export const CLIENTS: readonly RegularClient[] = [
  {
    id: 'gamer',
    name: ['Gracz bitewny', 'Tabletop gamer'],
    quote: ['Potrzebuje armii przed sobotnim turniejem.', 'Needs an army ready before Saturday’s tournament.'],
    models: ['miniature', 'fig'],
    material: 'resin',
    series: [
      ['Pierwszy oddział już pomalowany. Za tydzień potrzebuję posiłków!', 'First squad is already painted. I’ll need reinforcements next week!'],
      ['Koledzy z klubu pytają, kto ma tak ostre detale. Szykuj żywicę.', 'Club mates keep asking who prints such sharp detail. Prep the resin.'],
      ['Mistrzostwa wygrane! Masz we mnie stałego ambasadora na każdym stole.', 'Won the championship! You’ve got a lifelong ambassador at every table.'],
    ],
  },
  {
    id: 'school',
    name: ['Szkoła podstawowa', 'Local school'],
    quote: ['Zamawia breloki i nagrody na konkursy szkolne.', 'Orders keychains and prizes for school contests.'],
    models: ['keychain', 'fig'],
    material: 'pla',
    series: [
      ['Dzieciaki od razu przypięły breloki do plecaków. Będzie kolejne zamówienie!', 'The kids clipped the keychains to their backpacks right away. More soon!'],
      ['Rada rodziców chwali jakość. Teraz szykujemy nagrody na dzień sportu.', 'The PTA praised the quality. Now we’re prepping prizes for sports day.'],
      ['Jesteście naszym oficjalnym dostawcą na wszystkie gale szkolne!', 'You’re officially our go-to print shop for every school event!'],
    ],
  },
  {
    id: 'dentist',
    name: ['Gabinet dentystyczny', 'Dental clinic'],
    quote: ['Drobne figurki „dzielnego pacjenta” dla dzieci.', 'Small “brave patient” figurines for kids.'],
    models: ['fig', 'bust'],
    material: 'pla',
    series: [
      ['Mały Antek nawet nie zapłakał, kiedy zobaczył smoka w koszyku.', 'Little Leo didn’t even cry once he spotted a figurine in the basket.'],
      ['Pudełko z nagrodami znów puste — dzieci wybierają je szybciej niż naklejki.', 'The prize box is empty again — kids pick these faster than stickers.'],
      ['Poleciłam Twój warsztat trzem innym gabinetom w dzielnicy!', 'I recommended your shop to three other clinics in the neighbourhood!'],
    ],
  },
  {
    id: 'cosplay',
    name: ['Grupa cosplay', 'Cosplay group'],
    quote: ['Hełmy, rekwizyty i smoki na nadchodzący konwent.', 'Helmets, props and dragons for the upcoming convention.'],
    models: ['helmet', 'dragon'],
    material: 'petg',
    series: [
      ['Szwy prawie niewidoczne — wystarczyło lekkie szlifowanie przed malowaniem.', 'Seams are barely visible — just a quick sand before priming.'],
      ['Cała ekipa chce komplet hełmów przed jesiennym konwentem.', 'The whole crew wants a matching set of helmets before the autumn con.'],
      ['Wygraliśmy konkurs grupowy! Na scenie wszyscy pytali o nasze rekwizyty.', 'We won the group contest! Everyone backstage asked about our props.'],
    ],
  },
  {
    id: 'architect',
    name: ['Biuro architektoniczne', 'Architecture studio'],
    quote: ['Makiety i doniczki do prezentacji dla inwestorów.', 'Scale models and planters for client pitches.'],
    models: ['lunarBase', 'planter'],
    material: 'petg',
    series: [
      ['Inwestorzy oglądali makietę z każdej strony zamiast patrzeć w slajdy.', 'The investors examined the model from every angle instead of the slides.'],
      ['Kolejny przetarg wymaga dokładnej bryły w skali 1:100.', 'The next tender needs an accurate 1:100 massing model.'],
      ['Każdy nasz nowy projekt zaczyna się teraz od wydruku z Twojej farmy.', 'Every new pitch of ours now starts with a print from your farm.'],
    ],
  },
  {
    id: 'cafe',
    name: ['Kawiarnia planszówkowa', 'Board game café'],
    quote: ['Ozdoby na stoliki i elastyczne żetony do gier.', 'Tabletop decor and tough game tokens.'],
    models: ['dragon', 'bust'],
    material: 'tpu',
    series: [
      ['Goście pytają, czy mogą kupić figurki prosto ze stolika.', 'Guests keep asking if they can buy the figurines right off the table.'],
      ['Otwieramy drugą salę — potrzebujemy nowej serii figurek i podstawek.', 'We’re opening a second room — we need a fresh batch of figures and stands.'],
      ['Twoje wydruki stały się naszym znakiem rozpoznawczym w mieście!', 'Your prints have become our signature look across town!'],
    ],
  },
  {
    id: 'startup',
    name: ['Start-up kosmiczny', 'Space start-up'],
    quote: ['Precyzyjne prototypy i mechanizmy testowe.', 'Precision prototypes and test mechanisms.'],
    models: ['mechanicalOrrery', 'cableComb'],
    material: 'petg',
    minGoal: 8,
    series: [
      ['Prototyp przeszedł testy wibracyjne. Zwiększamy serię próbną.', 'The prototype passed vibration testing. Scaling up the test batch.'],
      ['Nasz zespół napędowy zamawia kolejne partie uchwytów i przekładni.', 'Our propulsion team is ordering another batch of brackets and gears.'],
      ['Z takim zapleczem produkcyjnym niedługo naprawdę polecimy na orbitę!', 'With production like this, we’ll really be heading to orbit soon!'],
    ],
  },
];

export const CLIENT: Record<string, RegularClient> = Object.fromEntries(CLIENTS.map(c => [c.id, c]));
