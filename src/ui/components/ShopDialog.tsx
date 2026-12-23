import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import { shopTexts as en } from '../../content/i18n/en/shop';
import { shopTexts as pl, type ShopTexts } from '../../content/i18n/pl/shop';
import { SHOP_ITEMS } from '../../content/shop';
import { PRINTER_SKIN, resolvePrinterSkin } from '../../content/printerSkins';
import { track } from '../analytics';
import { prefs, setPrefs } from '../i18n';
import { buy, owned } from '../shop';
import { dialog } from '../store';
import { useModalDialog } from './common';

type ShopItemId = (typeof SHOP_ITEMS)[number]['id'];

const ITEM_DESCRIPTIONS: Record<ShopItemId, keyof ShopTexts> = {
  supporter: 'shopDesc_supporter',
  'skin-copper': 'shopDesc_skin_copper',
};

const FALLBACK_FOCUS = [
  '.side .shop-open',
  '.mset .shop-open',
  '.title-settings .shop-open',
  '.dock .menu-btn',
  '.side > .pbtn',
  '.dock .pbtn',
] as const;

export interface ShopDialogProps {
  opener?: HTMLElement | null;
}

/** Test shop dialog: lists catalog items, clearly notes no money is charged, and runs platform purchases. */
export function ShopDialog({ opener }: ShopDialogProps) {
  const open = dialog.value === 'shop';
  const lang = prefs.value.lang;
  const text = lang === 'pl' ? pl : en;
  const ownedIds = owned.value;
  const activeSkinId = resolvePrinterSkin(prefs.value.printerSkin, ownedIds)?.id;
  const [pending, setPending] = useState<ShopItemId | null>(null);
  const [outcome, setOutcome] = useState<'cancelled' | 'failed' | null>(null);
  const modalRef = useRef<HTMLDialogElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const mountedRef = useRef(true);
  const openRef = useRef(open);
  openRef.current = open;

  useEffect(() => {
    mountedRef.current = true;
    return () => { mountedRef.current = false; };
  }, []);

  // If the first dynamic import settled after focus fell back to <body>, restore the opener before useModalDialog records it.
  useLayoutEffect(() => {
    if (open && opener?.isConnected && (!document.activeElement || document.activeElement === document.body)) {
      opener.focus({ preventScroll: true });
    }
  }, [open, opener]);

  useModalDialog(modalRef, open, () => setOutcome(null), () => setOutcome(null), FALLBACK_FOCUS);

  // Move focus inside on open (covers environments where showModal() does not honor autofocus) and keep it inside when a button disables.
  useLayoutEffect(() => {
    const modal = modalRef.current;
    if (!open || !modal) return;
    if (!modal.contains(document.activeElement)) {
      (closeRef.current ?? modal).focus({ preventScroll: true });
    }
  }, [open, pending, ownedIds]);

  useEffect(() => {
    if (!open) return;
    track('shop_open');
    for (const item of SHOP_ITEMS) track('shop_item_view', { id: item.id });
  }, [open]);

  const close = () => { dialog.value = null; };

  const handleBuy = async (id: ShopItemId) => {
    if (pending !== null || ownedIds.includes(id)) return;
    track('shop_buy_click', { id });
    setOutcome(null);
    setPending(id);
    const result = await buy(id);
    if (!mountedRef.current) return;
    setPending(null);
    if (!openRef.current) return;
    setOutcome(result === 'owned' ? null : result);
  };

  const statusText = outcome === 'cancelled' ? text.shopCancelled : outcome === 'failed' ? text.shopFailed : '';

  return (
    <dialog
      ref={modalRef}
      class="modal shop-dialog"
      aria-labelledby="shop-title"
      onCancel={e => { e.preventDefault(); close(); }}
      onKeyDown={e => { if (e.key === 'Escape') { e.preventDefault(); close(); } }}
      onClick={e => { if (e.target === e.currentTarget) close(); }}
    >
      {open && (
        <div class="modal-box">
          <div class="ch">
            <h2 id="shop-title">{text.shopTitle}</h2>
            <button ref={closeRef} type="button" autofocus class="x" onClick={close} aria-label={text.shopClose}>×</button>
          </div>
          <p class="shop-notice">{text.shopNotice}</p>
          <ul class="shop-list">
            {SHOP_ITEMS.map(item => {
              const isOwned = ownedIds.includes(item.id);
              const isBuying = pending === item.id;
              const isSkin = item.id in PRINTER_SKIN;
              const isEquipped = isSkin && activeSkinId === item.id;
              return (
                <li key={item.id} class="shop-item" data-shop-item={item.id}>
                  <div class="shop-item-info">
                    <b class="shop-name">{item.name[lang]}</b>
                    <p class="shop-desc">{text[ITEM_DESCRIPTIONS[item.id]]}</p>
                  </div>
                  <div class="shop-item-foot">
                    <span class="shop-price">{item.testPrice[lang]}</span>
                    {isOwned && isSkin ? (
                      <button
                        type="button"
                        class={'shop-buy shop-equip' + (isEquipped ? ' is-active' : ' btn-main')}
                        disabled={pending !== null}
                        aria-pressed={isEquipped}
                        onClick={() => setPrefs({ printerSkin: isEquipped ? undefined : item.id })}
                      >
                        {isEquipped ? text.shopUnequip : text.shopEquip}
                      </button>
                    ) : (
                      <button
                        type="button"
                        class={'shop-buy' + (isOwned ? ' is-owned' : ' btn-main')}
                        disabled={isOwned || pending !== null}
                        aria-busy={isBuying || undefined}
                        onClick={() => void handleBuy(item.id)}
                      >
                        {isOwned ? text.shopOwned : isBuying ? text.shopBuying : text.shopBuy}
                      </button>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
          {statusText && (
            <p class={'hint shop-status' + (outcome === 'failed' ? ' bad' : '')} role="status">{statusText}</p>
          )}
        </div>
      )}
    </dialog>
  );
}
