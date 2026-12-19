import { useEffect, useRef } from 'preact/hooks';
import { DEFAULT_MODEL, MODEL } from '../../../content/models';
import { printProgress } from '../../../systems/fleet';
import { printCue } from '../../../systems/hints';
import { canPrintManual } from '../../../systems/models';
import { fmt, li, prefs, reducedMotion, t } from '../../i18n';
import { game, useS } from '../../store';
import { Meter, useHold } from '../common';

/** Hotend over the bed: filament in, heater block, nozzle, a fresh line of print. The nozzle part nods on each press. */
const NozzleIcon = () => (
  <svg class="pbtn-ico" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    <g class="pbtn-head"><path d="M12 1.5V5M6.5 5h11v5h-11zM9 10h6l-2 4h-2z" /></g>
    <path d="M5 21h14M9 17.5h6" />
  </svg>
);

/** The main action: print by hand on the main printer (systems/models.ts printManual). Held, it repeats; Space does
 *  the same (App.tsx). Short form for the phone dock: "Print!" with the full name as its accessible name. Disabled,
 *  it says why (no filament) instead of just turning grey. */
export function PrintButton({ short }: { short?: boolean }) {
  const disabled = useS(s => !canPrintManual(s));
  const mdl = useS(s => s.mdl);
  const hold = useHold('print');
  // First-session cue (systems/hints.ts printCue): a pulsing ring in the tutorial's spotlight colour until the first
  // press by hand. Settings → Hints off hides it.
  const cue = useS(printCue) && prefs.value.hints !== false && !disabled;
  const cls = cue ? 'pbtn cue' : 'pbtn';
  const ref = useRef<HTMLButtonElement>(null);
  // A short nod of the nozzle for every press that printed (pointer, hold repeat or Space), next to the turbo bar.
  useEffect(() => game.on(e => {
    if (e.type !== 'printed' || !e.manual || reducedMotion()) return;
    // A small pop of the whole button; `scale` is its own property, so it never fights the turbo bar's transform.
    ref.current?.animate?.([{ scale: '1' }, { scale: '0.965' }, { scale: '1' }], { duration: 140, easing: 'ease-out' });
    ref.current?.querySelector('.pbtn-head')?.animate?.(
      [{ transform: 'none' }, { transform: 'translateY(2.5px)' }, { transform: 'none' }],
      { duration: 160, easing: 'ease-out' },
    );
  }), []);
  const model = mdl === DEFAULT_MODEL.id ? '' : MODEL[mdl]?.name[li()] ?? '';
  const full = model ? t('printBtnMA', model) : t('printBtn');
  if (short) {
    return (
      <button ref={ref} class={cls} disabled={disabled} aria-label={disabled ? t('printBtnEmptyA') : full} {...hold}>
        <NozzleIcon /><span>{disabled ? t('printBtnEmpty') : t('printBtnS')}</span>
      </button>
    );
  }
  return (
    <button ref={ref} class={cls} disabled={disabled} {...hold}>
      <NozzleIcon />
      {disabled
        ? <span>{t('printBtnEmptyA')}</span>
        : <><span>{model ? t('printBtnM', model) : t('printBtn')}</span><kbd>{t('kbd')}</kbd></>}
    </button>
  );
}

/** Progress of the piece being printed, drawn over the bottom edge of the printer picture. Only early on, while a
 *  piece takes a few seconds: once printing is fast the bar would just flicker, so it hides
 *  (BAL.printProgressMinSeconds). As an overlay it takes no layout space, so hiding it moves nothing (#575). */
export function PrintProgress() {
  const v = useS(printProgress);
  if (v === null) return null;
  return (
    <div class="print-progress" role="meter" aria-label={t('printProgress')} aria-valuenow={v} aria-valuemin={0} aria-valuemax={100}>
      <span>{t('printProgress')}</span><b>{fmt(v)}%</b>
      <Meter pct={v} tone="or" />
    </div>
  );
}
