import { model, spaceRate } from '../../../core/formulas';
import { has } from '../../../core/state';
import { rateOn } from '../../../systems/fleet';
import { fmt, li, t } from '../../i18n';
import { act, useS } from '../../store';

export function StationReadout() {
  const v = useS(s => {
    const m = model(s);
    const space = s.ph === 2;
    const speed = space ? spaceRate(s) : rateOn(s, s.mdl) / m.seconds;
    const out = !space && s.fil <= 0;
    const fault = s.ph === 1 && s.brk > 0;
    const status = s.end ? 'stationDone' : fault ? 'stationFault' : out ? 'stationEmpty'
      : speed > 0 ? 'stationRunning' : space ? 'stationIdle' : 'stationManual';
    const manualRepair = fault && !(has(s, 'kamera') && s.amOn.kamera);
    return {
      name: space ? t('stSpace') : m.name[li()], status,
      speed: out || s.end ? 0 : speed, space, manualRepair, loss: Math.round(s.brk * 100),
    } as const;
  });
  return (
    <div class={'station-readout' + (v.space ? '' : ' station-workshop')}>
      <div class="station-status">
        <span>{v.name}</span>
        <span class={'station-state ' + v.status}>{v.status === 'stationFault' ? t(v.status, v.loss) : t(v.status)}</span>
      </div>
      {!v.space && (
        <button type="button" class="btn-main station-repair" disabled={!v.manualRepair}
          onClick={() => act('fix')}>{t('repair')}</button>
      )}
      <div class="station-rate">
        <span>{t('stationAutoRate')}</span>
        <strong>{fmt(v.speed * 60, 1)} <small>{t('stationUnits')}</small></strong>
      </div>
    </div>
  );
}
