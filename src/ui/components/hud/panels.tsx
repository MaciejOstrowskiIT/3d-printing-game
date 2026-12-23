import { useState } from 'preact/hooks';
import { MODELS } from '../../../content/models';
import { piecesInStock } from '../../../systems/inventory';
import { fmt, li, t } from '../../i18n';
import { game, useS } from '../../store';
import { SalesShortcut } from './salesShortcut';

export function StockPanel({ close }: { close: () => void }) {
  // A design bought while the panel is open waits for the next opening: its row would push the button below the list.
  const [shown] = useState(() => game.s.mdls);
  const rows = useS(s => MODELS.filter(m => shown.includes(m.id) && s.mdls.includes(m.id)).map(m => m.id + ':' + piecesInStock(s, m.id)).join(','));
  const list = rows.split(',').filter(Boolean).map(r => r.split(':')).map(([id, n]) => ({ m: MODELS.find(m => m.id === id)!, n: Number(n) }));
  return (
    <section class="pop-body">
      <h2>{t('popStock')}</h2>
      <ul class="pop-list">
        {list.map(({ m, n }) => <li key={m.id} class={n > 0 ? '' : 'zero'}><span>{m.name[li()]}</span><b>{fmt(Math.floor(n))}</b></li>)}
      </ul>
      {/* Below the list, so the rows above never move when the last piece sells. */}
      {list.every(({ n }) => n < 1) && <p class="hint empty-hint">{t('popStockNone')}</p>}
      <SalesShortcut close={close} />
    </section>
  );
}
