import { useState } from 'preact/hooks';
import { t } from '../i18n';
import { CountUp, countText } from './hud/countUp';
import { useS } from '../store';
import { Goal } from './side/goal';
import { InstallOffer } from './side/install';
import { Log } from './side/log';
import { Picture } from './side/picture';
import { PrintButton, PrintProgress } from './side/printControls';
import { Settings } from './side/settings';
import { StationReadout } from './side/station';

/** Pieces printed. Its own component, so the count changing every tick does not re-render the whole sidebar. */
function PrintedCount() {
  const total = useS(s => Math.floor(s.total));
  return <span class="num"><CountUp value={total} format={countText} /></span>;
}

export function Side() {
  const [expand, setExpand] = useState(false);
  const workshopName = useS(s => s.workshopName);
  return (
    <aside class={'side' + (expand ? ' expand' : '')}>
      <div class="brand">
        <Picture onToggleExpand={() => setExpand(!expand)} />
        <h1><bdi>{workshopName || t('title')}</bdi></h1>
        <div class="count"><PrintedCount /><small>{t('printed')}</small></div>
        <PrintProgress />
        <StationReadout />
      </div>
      <PrintButton />
      <Goal />
      <Log />
      {__PAGES_PWA__ && <InstallOffer />}
      <Settings class="settings" />
    </aside>
  );
}

export { PrintButton };
