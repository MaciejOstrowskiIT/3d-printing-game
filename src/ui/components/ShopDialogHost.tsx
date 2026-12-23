import type { ComponentType } from 'preact';
import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import { t } from '../i18n';
import { dialog } from '../store';
import type { ShopDialogProps } from './ShopDialog';

/** Lazy host: loads ShopDialog only when the player opens the shop. */
export function ShopDialogHost() {
  const active = dialog.value;
  const [LoadedDialog, setLoadedDialog] = useState<ComponentType<ShopDialogProps> | null>(null);
  const [failed, setFailed] = useState(false);
  const openerRef = useRef<HTMLElement | null>(null);

  useLayoutEffect(() => {
    if (active === 'shop') {
      openerRef.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    }
  }, [active]);

  useEffect(() => {
    if (LoadedDialog || active !== 'shop') return;
    let cancelled = false;
    setFailed(false);
    void import('./ShopDialog').then(({ ShopDialog }) => {
      if (!cancelled) setLoadedDialog(() => ShopDialog);
    }, () => {
      if (cancelled) return;
      if (dialog.peek() === 'shop') dialog.value = null;
      setFailed(true);
    });
    return () => { cancelled = true; };
  }, [active, LoadedDialog]);

  if (LoadedDialog) return <LoadedDialog opener={openerRef.current} />;
  return failed ? (
    <div class="pages-update" role="alert">
      <button class="btn-main" onClick={() => location.reload()}>{t('dialogLoadFailed')}</button>
    </div>
  ) : null;
}
