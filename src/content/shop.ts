export const SHOP_ITEMS = [
  {
    id: 'supporter',
    kind: 'pass',
    name: { en: 'Supporter Pass', pl: 'Karnet wspierającego' },
    testPrice: { en: '$4.99 (test price)', pl: '19,99 zł (cena testowa)' },
  },
  {
    id: 'skin-copper',
    kind: 'cosmetic',
    cosmetic: 'printer-skin',
    name: { en: 'Copper Printer Skin', pl: 'Miedziana skórka drukarki' },
    testPrice: { en: '$1.99 (test price)', pl: '7,99 zł (cena testowa)' },
  },
] as const;
