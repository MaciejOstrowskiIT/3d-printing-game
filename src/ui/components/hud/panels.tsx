import { MODELS } from '../../../content/models';
import { piecesInStock } from '../../../systems/inventory';
import { fmt, li, t } from '../../i18n';
import { useS } from '../../store';
import { SalesShortcut } from './salesShortcut';

export function StockPanel({ close }: { close: () => void }) {
  const rows = useS(s => MODELS.filter(m => s.mdls.includes(m.id)).map(m => m.id + ':' + piecesInStock(s, m.id)).join(','));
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
