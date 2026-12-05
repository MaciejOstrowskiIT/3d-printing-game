import type { ComponentType } from 'preact';
import { useEffect, useState } from 'preact/hooks';
import { t } from '../i18n';
import { dialog } from '../store';

export function PlayerDialogs() {
  const active = dialog.value;
  const [LoadedDialogs, setLoadedDialogs] = useState<ComponentType | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (LoadedDialogs || (active !== 'save' && active !== 'settings' && active !== 'stats' && active !== 'report')) return;
    let cancelled = false;
    setFailed(false);
    void import('./PlayerDialogs.js').then(({ PlayerDialogs }) => {
      if (!cancelled) setLoadedDialogs(() => PlayerDialogs);
    }, () => {
      if (cancelled) return;
      dialog.value = null;
      setFailed(true);
    });
    return () => { cancelled = true; };
  }, [active, LoadedDialogs]);

  if (LoadedDialogs) return <LoadedDialogs />;
  return failed && (
    <div class="pages-update" role="alert">
      <button class="btn-main" onClick={() => location.reload()}>{t('dialogLoadFailed')}</button>
    </div>
  );
}
