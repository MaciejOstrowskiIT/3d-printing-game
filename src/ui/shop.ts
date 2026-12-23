import { batch, signal } from '@preact/signals';
import type { Platform } from '../platform/Platform';
import { platform } from './platform';

type Store = NonNullable<Platform['store']>;

export const shopAvailable = signal(false);
export const owned = signal<readonly string[]>([]);

let activeShop: { store: Store; items: string[] } | undefined;
let purchasePending = false;

async function loadShop() {
  try {
    const store = platform.store;
    if (!store) return;
    const items = await store.items();
    const entitlements = await store.entitlements();
    activeShop = { store, items };
    batch(() => {
      owned.value = entitlements;
      shopAvailable.value = items.length > 0;
    });
  } catch {
    // Store setup is optional and runs independently of game startup.
  }
}

void loadShop();

export async function buy(id: string): ReturnType<Store['purchase']> {
  if (purchasePending) return 'cancelled';
  if (!activeShop || !activeShop.items.includes(id)) return 'failed';

  purchasePending = true;
  const { store } = activeShop;
  try {
    const result = await store.purchase(id);
    if (result === 'owned') owned.value = await store.entitlements();
    return result;
  } catch {
    // What the player already owns stays: only the store can take it back.
    return 'failed';
  } finally {
    purchasePending = false;
  }
}
