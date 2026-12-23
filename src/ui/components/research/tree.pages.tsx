import type { ComponentType } from 'preact';
import { useEffect, useState } from 'preact/hooks';
import { t } from '../../i18n';

/** Pages build: the tree is a file of its own, outside the initial JavaScript budget. It is fetched right after the
 *  start, so it is normally there before the player opens Research. Portal builds use tree.tsx directly. */
let Loaded: ComponentType | null = null;
const load = () => import('./tree.js').then(m => { Loaded = m.Tree; });

if (document.readyState === 'complete') load().catch(() => {});
else addEventListener('load', () => { load().catch(() => {}); }, { once: true });

export function Tree() {
  const [state, setState] = useState<'wait' | 'ready' | 'failed'>(Loaded ? 'ready' : 'wait');
  useEffect(() => {
    if (Loaded) { setState('ready'); return; }
    let cancelled = false;
    load().then(() => { if (!cancelled) setState('ready'); }, () => { if (!cancelled) setState('failed'); });
    return () => { cancelled = true; };
  }, []);
  if (Loaded) return <Loaded />;
  // The same card, so links from notifications find it and little moves when the tree arrives.
  return (
    <section class="card tree-card" data-note-destination="research" tabIndex={-1} style={{ marginTop: '14px', minHeight: '80vh' }} aria-busy={state === 'wait'}>
      {state === 'failed' && <button class="btn-main" onClick={() => location.reload()}>{t('treeLoadFailed')}</button>}
    </section>
  );
}
