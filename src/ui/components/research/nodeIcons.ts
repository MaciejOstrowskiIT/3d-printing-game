/** What a research node gives, as a picture (24×24 stroke paths). Every node of the tree needs an entry in NODE_ICON. */
const PATHS = {
  automation: 'M6 9h12v9H6zM12 9V5M10 5h4M9.5 13v1M14.5 13v1M3 12v3M21 12v3',
  speed: 'M4 17a8 8 0 1 1 16 0M12 17l4-6',
  filament: 'M12 4a8 8 0 1 0 0 16a8 8 0 0 0 0-16M12 9.5a2.5 2.5 0 1 0 0 5a2.5 2.5 0 0 0 0-5',
  farm: 'M4 20V10l5 3v-3l5 3V6h6v14z',
  space: 'M12 3c4 3 5 7 4 12H8C7 10 8 6 12 3zM8 13l-3 4h3M16 13l3 4h-3M11 19h2',
  demand: 'M3 17l6-6 4 4 8-8M15 7h6v6',
  price: 'M4 4h8l8 8-8 8-8-8zM8 8h.01',
  orders: 'M4 8l8-4 8 4v8l-8 4-8-4zM4 8l8 4 8-4M12 12v8',
  repair: 'M20 7.5a4.5 4.5 0 0 1-6 5.5L8 19a2.1 2.1 0 0 1-3-3l6-6a4.5 4.5 0 0 1 5.5-6L14 6.5l.5 3 3 .5z',
  design: 'M4 20l1-5L16 4l4 4L9 19z',
  compute: 'M7 7h10v10H7zM10 3v4M14 3v4M10 17v4M14 17v4M3 10h4M3 14h4M17 10h4M17 14h4',
  power: 'M13 3L5 14h6l-1 7 8-11h-6z',
  reputation: 'M12 4l2.4 5 5.6.8-4 4 1 5.6-5-2.7-5 2.7 1-5.6-4-4 5.6-.8z',
  offline: 'M19 14a8 8 0 1 1-9-10 6.5 6.5 0 0 0 9 10z',
};
export const LOCK_ICON = 'M6 11h12v9H6zM9 11V8a3 3 0 0 1 6 0v3';

const GROUPS: Record<keyof typeof PATHS, string> = {
  automation: 'b2b kamera autobuy autocena automkt autodruk autopkt zarzad autobud autooffer autodaily automodel',
  speed: 'fw shaping slicer leasing hotend corexy qstart',
  filament: 'dysza hurt recykling mieszanki kontrakt chemia granulat podpory qspeed',
  farm: 'farma prefab nocna',
  space: 'replik roje regolit nano sondy grawi stocznia rojai lustra',
  demand: 'profil tiktok sklep pudelka marka eksport marketplace franczyza parametr studio genai dronydost qdemand qtop',
  price: 'agencja negocjator',
  orders: 'kolekcja kurier magazyn crm paczkomaty hub qorders qlogi',
  repair: 'serwis czesci qpower',
  design: 'skaner licencje',
  compute: 'chlodzenie serwer chmura qcompute',
  power: 'taryfa baterie',
  reputation: 'neuro qrep',
  offline: 'offline qoffline',
};

/** Icon path by node id. */
export const NODE_ICON: Record<string, string> = Object.fromEntries(
  (Object.keys(GROUPS) as (keyof typeof PATHS)[]).flatMap(kind => GROUPS[kind].split(' ').map(id => [id, PATHS[kind]])));
