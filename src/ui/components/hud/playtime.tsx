import { playtime, t } from '../../i18n';
import { useS } from '../../store';
import { Chip } from './chip';

const useTotalPlaytime = () => useS(s => Math.floor(s.priorPlay + s.play));

/** Total playtime in the HUD (wide screens; phones show it in Settings to keep the bar short). */
export function PlaytimeChip() {
  const total = useTotalPlaytime();
  return <Chip class="playtime" icon="time" label={t('totalPlaytime')} value={playtime(total)} />;
}

/** Total playtime as a Settings row. */
export function PlaytimeSetting() {
  const total = useTotalPlaytime();
  return (
    <div class="set-row set-playtime">
      <b>{t('totalPlaytime')}</b>
      <span>{playtime(total)}</span>
    </div>
  );
}
