// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import { cleanup, fireEvent, render, waitFor, within } from '@testing-library/preact';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { shopTexts as shopEn } from '../src/content/i18n/en/shop';
import { shopTexts as shopPl } from '../src/content/i18n/pl/shop';
import { SHOP_ITEMS } from '../src/content/shop';
import { createState } from '../src/core/state';
import { prefs, setPrefs } from '../src/ui/i18n';
import { platform } from '../src/ui/platform';
import * as shopModule from '../src/ui/shop';
import { dialog } from '../src/ui/store';
import { renderHealthyApp, setupAppRenderTests } from './uiHarness';

// jsdom has no modal dialogs: open them like a browser does (focus on [autofocus]) and blur on close.
HTMLDialogElement.prototype.showModal = function () {
  this.setAttribute('open', '');
  (this.querySelector<HTMLElement>('[autofocus]') ?? this).focus();
};
HTMLDialogElement.prototype.close = function () {
  const hadFocus = document.activeElement instanceof Node && this.contains(document.activeElement);
  this.removeAttribute('open');
  if (hadFocus && document.activeElement instanceof HTMLElement) document.activeElement.blur();
};

setupAppRenderTests();
beforeAll(() => { window.scrollTo = () => {}; });

beforeEach(() => {
  shopModule.shopAvailable.value = false;
  shopModule.owned.value = [];
});

afterEach(() => {
  dialog.value = null;
  shopModule.shopAvailable.value = false;
  shopModule.owned.value = [];
  prefs.value = { lang: 'en', mute: true };
  vi.restoreAllMocks();
});

const workshopState = () => ({ ...createState(), goal: 3, total: 250, zl: 120 });

describe('ShopDialog, menu entries and analytics', () => {
  it('hides the desktop Settings and phone Menu entries when shopAvailable is false and shows both when true', async () => {
    const c = renderHealthyApp(workshopState(), 'en');
    expect(c.querySelector('.side .settings .shop-open')).toBeNull();
    expect(c.querySelector('.mset .shop-open')).toBeNull();

    fireEvent.click(c.querySelector<HTMLButtonElement>('.dock .menu-btn')!);
    expect(c.querySelector('.menu-sheet .shop-open')).toBeNull();
    dialog.value = null;

    shopModule.shopAvailable.value = true;
    await waitFor(() => expect(c.querySelector('.side .settings .shop-open')).not.toBeNull());
    const sideButtons = [...c.querySelectorAll<HTMLButtonElement>('.side .settings button')].map(b => b.textContent?.trim());
    expect(sideButtons.slice(0, 2)).toEqual(['Settings', 'Shop']);

    fireEvent.click(c.querySelector<HTMLButtonElement>('.dock .menu-btn')!);
    const menuShop = c.querySelector<HTMLButtonElement>('.menu-sheet .shop-open');
    expect(menuShop?.textContent).toBe('Shop');
  });

  it('lists all catalog items with name, description, test price and plain no-charge disclaimer in EN and PL', async () => {
    shopModule.shopAvailable.value = true;
    const c = renderHealthyApp(workshopState(), 'en');
    fireEvent.click(c.querySelector<HTMLButtonElement>('.side .settings .shop-open')!);

    const dlg = await waitFor(() => {
      const el = c.querySelector<HTMLDialogElement>('dialog.shop-dialog[open]');
      expect(el).not.toBeNull();
      return el!;
    });

    expect(dlg.textContent).toContain(shopEn.shopNotice);
    expect(dlg.textContent?.toLowerCase()).toContain('test shop');
    expect(dlg.textContent?.toLowerCase()).toContain('no money is charged');

    for (const item of SHOP_ITEMS) {
      const row = dlg.querySelector<HTMLElement>(`[data-shop-item="${item.id}"]`)!;
      expect(row).not.toBeNull();
      expect(row.textContent).toContain(item.name.en);
      expect(row.textContent).toContain(item.testPrice.en);
      expect(row.querySelector('.shop-desc')?.textContent?.trim()).toBeTruthy();
      expect(within(row).getByRole('button', { name: 'Buy' }).hasAttribute('disabled')).toBe(false);
    }

    setPrefs({ lang: 'pl', textScale: 130 });
    await waitFor(() => expect(document.documentElement.lang).toBe('pl'));
    expect(document.documentElement.dataset.textScale).toBe('130');
    expect(dlg.textContent).toContain(shopPl.shopNotice);
    expect(dlg.textContent?.toLowerCase()).toContain('sklep testowy');
    expect(dlg.textContent?.toLowerCase()).toContain('żadne pieniądze nie są pobierane');

    for (const item of SHOP_ITEMS) {
      const row = dlg.querySelector<HTMLElement>(`[data-shop-item="${item.id}"]`)!;
      expect(row.textContent).toContain(item.name.pl);
      expect(row.textContent).toContain(item.testPrice.pl);
      expect(within(row).getByRole('button', { name: 'Kup' })).toBeTruthy();
    }
  });

  it('disables buttons while pending, shows Owned after purchase, and displays cancelled and failed messages', async () => {
    shopModule.shopAvailable.value = true;
    let resolveFirst!: (result: 'owned' | 'cancelled' | 'failed') => void;
    const buySpy = vi.spyOn(shopModule, 'buy')
      .mockImplementationOnce(() => new Promise(resolve => {
        resolveFirst = result => {
          if (result === 'owned') shopModule.owned.value = ['supporter'];
          resolve(result);
        };
      }))
      .mockResolvedValueOnce('cancelled')
      .mockResolvedValueOnce('failed');

    const c = renderHealthyApp(workshopState(), 'en');
    fireEvent.click(c.querySelector<HTMLButtonElement>('.side .settings .shop-open')!);
    const dlg = await waitFor(() => {
      const el = c.querySelector<HTMLDialogElement>('dialog.shop-dialog[open]');
      expect(el).not.toBeNull();
      return el!;
    });

    const supporterRow = () => dlg.querySelector<HTMLElement>('[data-shop-item="supporter"]')!;
    const copperRow = () => dlg.querySelector<HTMLElement>('[data-shop-item="skin-copper"]')!;

    fireEvent.click(within(supporterRow()).getByRole('button', { name: 'Buy' }));
    expect(buySpy).toHaveBeenCalledExactlyOnceWith('supporter');
    await waitFor(() => {
      expect(supporterRow().querySelector<HTMLButtonElement>('.shop-buy')!.disabled).toBe(true);
      expect(copperRow().querySelector<HTMLButtonElement>('.shop-buy')!.disabled).toBe(true);
    });

    resolveFirst('owned');
    await waitFor(() => {
      const ownedBtn = within(supporterRow()).getByRole<HTMLButtonElement>('button', { name: 'Owned' });
      expect(ownedBtn.disabled).toBe(true);
      expect(within(copperRow()).getByRole<HTMLButtonElement>('button', { name: 'Buy' }).disabled).toBe(false);
    });
    expect(dlg.querySelector('[role="status"]')).toBeNull();

    // Cancelled purchase shows a message and re-enables unowned items.
    fireEvent.click(within(copperRow()).getByRole('button', { name: 'Buy' }));
    await waitFor(() => expect(within(dlg).getByRole('status').textContent).toBe(shopEn.shopCancelled));
    expect(within(copperRow()).getByRole<HTMLButtonElement>('button', { name: 'Buy' }).disabled).toBe(false);

    // Failed purchase shows a failure message and preserves existing entitlements.
    fireEvent.click(within(copperRow()).getByRole('button', { name: 'Buy' }));
    await waitFor(() => expect(within(dlg).getByRole('status').textContent).toBe(shopEn.shopFailed));
    expect(within(supporterRow()).getByRole<HTMLButtonElement>('button', { name: 'Owned' }).disabled).toBe(true);
  });

  it('moves focus in, closes on Escape, × and backdrop, and restores focus to desktop and phone triggers', async () => {
    shopModule.shopAvailable.value = true;
    const c = renderHealthyApp(workshopState(), 'en');
    const desktopTrigger = c.querySelector<HTMLButtonElement>('.side .settings .shop-open')!;

    // Close with ×
    desktopTrigger.focus();
    fireEvent.click(desktopTrigger);
    const dlg = await waitFor(() => {
      const el = c.querySelector<HTMLDialogElement>('dialog.shop-dialog[open]');
      expect(el).not.toBeNull();
      return el!;
    });
    const closeBtn = dlg.querySelector<HTMLButtonElement>('.x')!;
    expect(document.activeElement).toBe(closeBtn);
    fireEvent.click(closeBtn);
    await waitFor(() => expect(dlg.hasAttribute('open')).toBe(false));
    expect(dialog.value).toBeNull();
    expect(document.activeElement).toBe(desktopTrigger);

    // Close with Escape (native cancel and keydown)
    desktopTrigger.focus();
    fireEvent.click(desktopTrigger);
    await waitFor(() => expect(dlg.hasAttribute('open')).toBe(true));
    fireEvent(dlg, new Event('cancel', { cancelable: true }));
    await waitFor(() => expect(dlg.hasAttribute('open')).toBe(false));
    expect(document.activeElement).toBe(desktopTrigger);

    desktopTrigger.focus();
    fireEvent.click(desktopTrigger);
    await waitFor(() => expect(dlg.hasAttribute('open')).toBe(true));
    fireEvent.keyDown(dlg, { key: 'Escape' });
    await waitFor(() => expect(dlg.hasAttribute('open')).toBe(false));
    expect(document.activeElement).toBe(desktopTrigger);

    // Click inside modal-box stays open; click on backdrop closes
    desktopTrigger.focus();
    fireEvent.click(desktopTrigger);
    await waitFor(() => expect(dlg.hasAttribute('open')).toBe(true));
    fireEvent.click(dlg.querySelector('.modal-box')!);
    expect(dlg.hasAttribute('open')).toBe(true);
    fireEvent.click(dlg);
    await waitFor(() => expect(dlg.hasAttribute('open')).toBe(false));
    expect(document.activeElement).toBe(desktopTrigger);

    // Open from phone MenuSheet -> closing ShopDialog returns focus to the dock Menu button
    const menuBtn = c.querySelector<HTMLButtonElement>('.dock .menu-btn')!;
    menuBtn.focus();
    fireEvent.click(menuBtn);
    const menuShop = c.querySelector<HTMLButtonElement>('.menu-sheet .shop-open')!;
    fireEvent.click(menuShop);
    expect(c.querySelector<HTMLDialogElement>('.menu-sheet')!.open).toBe(false);
    await waitFor(() => expect(dlg.hasAttribute('open')).toBe(true));
    expect(dlg.contains(document.activeElement)).toBe(true);
    fireEvent.click(dlg.querySelector('.x')!);
    await waitFor(() => expect(dlg.hasAttribute('open')).toBe(false));
    expect(document.activeElement).toBe(menuBtn);
  });

  it('tracks shop_open, shop_item_view for each catalog item, and shop_buy_click with the item id', async () => {
    shopModule.shopAvailable.value = true;
    const trackSpy = vi.spyOn(platform, 'track');
    vi.spyOn(shopModule, 'buy').mockResolvedValue('cancelled');

    const c = renderHealthyApp(workshopState(), 'en');
    trackSpy.mockClear();

    fireEvent.click(c.querySelector<HTMLButtonElement>('.side .settings .shop-open')!);
    const dlg = await waitFor(() => {
      const el = c.querySelector<HTMLDialogElement>('dialog.shop-dialog[open]');
      expect(el).not.toBeNull();
      return el!;
    });

    await waitFor(() => {
      const shopEvents = trackSpy.mock.calls
        .filter(([name]) => name.startsWith('shop_'))
        .map(([name, data]) => [name, data?.id]);
      expect(shopEvents).toEqual([
        ['shop_open', undefined],
        ['shop_item_view', 'supporter'],
        ['shop_item_view', 'skin-copper'],
      ]);
    });

    const copperRow = dlg.querySelector<HTMLElement>('[data-shop-item="skin-copper"]')!;
    fireEvent.click(within(copperRow).getByRole('button', { name: 'Buy' }));

    await waitFor(() => {
      const buyClicks = trackSpy.mock.calls
        .filter(([name]) => name === 'shop_buy_click')
        .map(([, data]) => data?.id);
      expect(buyClicks).toEqual(['skin-copper']);
    });
  });

  it('enforces >= 44 px tap targets and wrap-safe rules for 360 px Polish at 130% text', () => {
    const shopCss = readFileSync('src/styles/47-shop.css', 'utf8');
    const modalCss = readFileSync('src/styles/08-modal.css', 'utf8');

    expect(modalCss).toMatch(/\.modal-box\s+\.x\{[^}]*min-height:44px;width:44px/);
    expect(shopCss).toMatch(/\.shop-buy\s*\{[^}]*min-height:\s*44px/);
    expect(shopCss).toMatch(/\.shop-buy\s*\{[^}]*min-width:\s*(?:4[4-9]|[5-9]\d|\d{3,})px/);
    expect(shopCss).toMatch(/\.shop-buy\s*\{[^}]*max-width:\s*100%/);
    expect(shopCss).toMatch(/\.shop-item-foot\s*\{[^}]*flex-wrap:\s*wrap/);
    expect(shopCss).toMatch(/:is\(\.settings,\s*\.mset\):has\(>\s*\.shop-open\)/);
  });

  it('loads ShopDialog on demand via dynamic import instead of at startup', async () => {
    cleanup();
    vi.resetModules();
    let dialogModuleLoaded = false;
    vi.doMock('../src/ui/components/ShopDialog', async () => {
      dialogModuleLoaded = true;
      return vi.importActual<typeof import('../src/ui/components/ShopDialog')>('../src/ui/components/ShopDialog');
    });

    try {
      const [{ App }, freshStore, freshShop, freshI18n] = await Promise.all([
        import('../src/ui/components/App'),
        import('../src/ui/store'),
        import('../src/ui/shop'),
        import('../src/ui/i18n'),
      ]);
      freshI18n.prefs.value = { lang: 'en', mute: true };
      freshShop.shopAvailable.value = true;
      freshStore.loadDebugState(workshopState());

      const { container } = render(<App />);
      expect(dialogModuleLoaded).toBe(false);
      expect(container.querySelector('dialog.shop-dialog')).toBeNull();

      const openBtn = container.querySelector<HTMLButtonElement>('.side .settings .shop-open')!;
      openBtn.focus();
      fireEvent.click(openBtn);

      await waitFor(() => expect(container.querySelector('dialog.shop-dialog[open]')).not.toBeNull());
      expect(dialogModuleLoaded).toBe(true);
      freshStore.dialog.value = null;
    } finally {
      vi.doUnmock('../src/ui/components/ShopDialog');
      cleanup();
      vi.resetModules();
    }
  });
});
