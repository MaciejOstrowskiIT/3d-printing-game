/** UI texts: shop. One key per line, so parallel PRs rarely collide. */
export const shopOpen = 'Sklep';

export const shopTexts = {
  shopOpen: 'Sklep',
  shopTitle: 'Sklep testowy',
  shopNotice: 'To sklep testowy — żadne pieniądze nie są pobierane.',
  shopBuy: 'Kup',
  shopBuying: 'Kupowanie…',
  shopOwned: 'Posiadane',
  shopEquip: 'Załóż',
  shopUnequip: 'Zdejmij',
  shopCancelled: 'Zakup anulowano.',
  shopFailed: 'Zakup nie powiódł się. Spróbuj ponownie.',
  shopClose: 'Zamknij',
  shopDesc_supporter: 'Wspiera grę: nagrody za reklamy bez ich oglądania.',
  shopDesc_skin_copper: 'Miedziane wykończenie obudowy drukarki.',
} as const;

export type ShopTexts = { [K in keyof typeof shopTexts]: string };
