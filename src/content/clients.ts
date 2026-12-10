import type { Pair } from './models';

/** Regular clients have preferred models, a reputation track, and a short series of notes. */
export interface RegularClient {
  id: string;
  name: Pair;
  /** Name after "od" / "from" in offers and logs. */
  orderName: Pair;
  models: readonly string[];
  /** Minimum goal index required before this client starts ordering (0 = from the start of orders). */
  minGoal?: number;
  series: readonly Pair[];
}

/** Saved orders and # log arguments use these indices. Keep existing clients in place. */
export const CLIENTS: readonly RegularClient[] = [
  {
    id: 'gamer',
    name: ['Gracz bitewny', 'Tabletop gamer'],
    orderName: ['gracza bitewnego', 'a tabletop gamer'],
    models: ['miniature', 'fig'],
    series: [
      ['Pierwszy oddział już pomalowany. Za tydzień potrzebuję posiłków!', 'First squad is already painted. I’ll need reinforcements next week!'],
      ['Koledzy z klubu pytają, kto ma tak ostre detale. Szykuj żywicę.', 'Club mates keep asking who prints such sharp detail. Prep the resin.'],
      ['Mistrzostwa wygrane! Masz we mnie stałego ambasadora na każdym stole.', 'Won the championship! You’ve got a lifelong ambassador at every table.'],
    ],
  },
  {
    id: 'school',
    name: ['Szkoła podstawowa', 'Local school'],
    orderName: ['szkoły podstawowej', 'a local school'],
    models: ['keychain', 'fig'],
    series: [
      ['Dzieciaki od razu przypięły breloki do plecaków. Będzie kolejne zamówienie!', 'The kids clipped the keychains to their backpacks right away. More soon!'],
      ['Rada rodziców chwali jakość. Teraz szykujemy nagrody na dzień sportu.', 'The PTA praised the quality. Now we’re prepping prizes for sports day.'],
      ['Jesteście naszym oficjalnym dostawcą na wszystkie gale szkolne!', 'You’re officially our go-to print shop for every school event!'],
    ],
  },
  {
    id: 'dentist',
    name: ['Gabinet dentystyczny', 'Dental clinic'],
    orderName: ['gabinetu dentystycznego', 'a dental clinic'],
    models: ['fig', 'bust'],
    series: [
      ['Mały Antek nawet nie zapłakał, kiedy zobaczył smoka w koszyku.', 'Little Leo didn’t even cry once he spotted a figurine in the basket.'],
      ['Pudełko z nagrodami znów puste — dzieci wybierają je szybciej niż naklejki.', 'The prize box is empty again — kids pick these faster than stickers.'],
      ['Poleciłam Twój warsztat trzem innym gabinetom w dzielnicy!', 'I recommended your shop to three other clinics in the neighbourhood!'],
    ],
  },
  {
    id: 'cosplay',
    name: ['Grupa cosplay', 'Cosplay group'],
    orderName: ['grupy cosplay', 'a cosplay group'],
    models: ['helmet', 'dragon'],
    series: [
      ['Szwy prawie niewidoczne — wystarczyło lekkie szlifowanie przed malowaniem.', 'Seams are barely visible — just a quick sand before priming.'],
      ['Cała ekipa chce komplet hełmów przed jesiennym konwentem.', 'The whole crew wants a matching set of helmets before the autumn con.'],
      ['Wygraliśmy konkurs grupowy! Na scenie wszyscy pytali o nasze rekwizyty.', 'We won the group contest! Everyone backstage asked about our props.'],
    ],
  },
  {
    id: 'architect',
    name: ['Biuro architektoniczne', 'Architecture studio'],
    orderName: ['biura architektonicznego', 'an architecture studio'],
    models: ['lunarBase', 'planter'],
    series: [
      ['Inwestorzy oglądali makietę z każdej strony zamiast patrzeć w slajdy.', 'The investors examined the model from every angle instead of the slides.'],
      ['Kolejny przetarg wymaga dokładnej bryły w skali 1:100.', 'The next tender needs an accurate 1:100 massing model.'],
      ['Każdy nasz nowy projekt zaczyna się teraz od wydruku z Twojej farmy.', 'Every new pitch of ours now starts with a print from your farm.'],
    ],
  },
  {
    id: 'cafe',
    name: ['Kawiarnia planszówkowa', 'Board game café'],
    orderName: ['kawiarni planszówkowej', 'a board game café'],
    models: ['dragon', 'bust'],
    series: [
      ['Goście pytają, czy mogą kupić figurki prosto ze stolika.', 'Guests keep asking if they can buy the figurines right off the table.'],
      ['Otwieramy drugą salę — potrzebujemy nowej serii figurek i podstawek.', 'We’re opening a second room — we need a fresh batch of figures and stands.'],
      ['Twoje wydruki stały się naszym znakiem rozpoznawczym w mieście!', 'Your prints have become our signature look across town!'],
    ],
  },
  {
    id: 'startup',
    name: ['Start-up kosmiczny', 'Space start-up'],
    orderName: ['start-upu kosmicznego', 'a space start-up'],
    models: ['mechanicalOrrery', 'cableComb'],
    minGoal: 8,
    series: [
      ['Prototyp przeszedł testy wibracyjne. Zwiększamy serię próbną.', 'The prototype passed vibration testing. Scaling up the test batch.'],
      ['Nasz zespół napędowy zamawia kolejne partie uchwytów i przekładni.', 'Our propulsion team is ordering another batch of brackets and gears.'],
      ['Z takim zapleczem produkcyjnym niedługo naprawdę polecimy na orbitę!', 'With production like this, we’ll really be heading to orbit soon!'],
    ],
  },
];

export const CLIENT: Record<string, RegularClient> = Object.fromEntries(CLIENTS.map(c => [c.id, c]));
