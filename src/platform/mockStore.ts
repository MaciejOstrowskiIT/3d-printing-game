import { SHOP_ITEMS } from '../content/shop';
import { storageGet, storageSet, type Platform } from './Platform';

const STORAGE_KEY = 'drukarnia-mockshop';
const itemIds = SHOP_ITEMS.map<string>(item => item.id);

function readEntitlements(): string[] {
  const raw = storageGet(STORAGE_KEY);
  if (raw === null) return [];

  try {
    const saved: unknown = JSON.parse(raw);
    return Array.isArray(saved) ? itemIds.filter(id => saved.includes(id)) : [];
  } catch {
    return [];
  }
}

export const mockStore: NonNullable<Platform['store']> = {
  items: async () => [...itemIds],
  entitlements: async () => readEntitlements(),
  async purchase(id) {
    if (!itemIds.includes(id)) return 'failed';
    const owned = readEntitlements();
    if (owned.includes(id)) return 'owned';

    storageSet(STORAGE_KEY, JSON.stringify([...owned, id]));
    return readEntitlements().includes(id) ? 'owned' : 'failed';
  },
};
