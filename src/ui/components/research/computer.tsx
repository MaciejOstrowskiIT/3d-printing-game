import { useEffect, useRef, useState } from 'preact/hooks';
import { freePts, opsCap, opsRate, repNext, repPrev } from '../../../core/formulas';
import { rackOpsRate, racksUnlocked } from '../../../systems/serverRacks';
import { count, fmt, reducedMotion, t } from '../../i18n';
import { act, useS } from '../../store';
import { CardHead, Meter } from '../common';
import { RewardedRow } from '../RewardedOffer';
import { useWide } from '../workshop/orders';

export function Computer() {
  const wide = useWide();
  const v = useS(s => ({
    fp: freePts(s), proc: s.proc, mem: s.mem, ops: s.ops, cap: opsCap(s), rate: opsRate(s), next: repNext(s),
    repPct: Math.min(100, (100 * (s.total - repPrev(s))) / (repNext(s) - repPrev(s))),
    firstResearch: s.done.length === 0,
    full: s.ops >= opsCap(s),
    racksOn: racksUnlocked(s),
    racks: s.racks,
    rackRate: rackOpsRate(s),
  }));
  // Phones (#317): a one-line power bar that opens into the upgrades, so the research tree is not pushed a screen
  // down. It opens by itself when there are reputation points to spend, and stays as it is while the player taps
  // (spending the last point does not fold it under their finger).
  const [openPick, setOpen] = useState<boolean | null>(null);
  const [openAtStart] = useState(() => v.fp >= 1);
  const open = wide || (openPick ?? openAtStart);
  const body = useRef<HTMLDivElement>(null);
  const focusUpgrade = useRef(false);
  useEffect(() => {
    if (!open || !focusUpgrade.current) return;
    focusUpgrade.current = false;
    body.current?.querySelector<HTMLButtonElement>('.pts button')?.focus();
  }, [open]);
  const noPts = v.fp < 1;
  const power = <b>{fmt(Math.floor(v.ops))} / {fmt(v.cap)}</b>;
  const goToRacks = () => {
    const el = document.querySelector<HTMLElement>('.racks');
    if (!el) return;
    el.scrollIntoView?.({ block: 'center', behavior: reducedMotion() ? 'auto' : 'smooth' });
    el.focus({ preventScroll: true });
  };
  return (
    <section class={'card' + (wide ? '' : ' comp-card')}>
      <CardHead title={t('computer')} aside={wide ? (v.full ? <span class="comp-full-tag">{t('compFull')}</span> : t('opsRate', fmt(v.rate))) : (
        // Points to spend take the place of "more" in the header: as a row of their own they pushed the tree down (#575).
        // One element for both, so a tap or the focus is not lost when a point arrives.
        <button type="button" class={!open && !noPts ? 'comp-toggle comp-pts' : 'comp-toggle'} aria-expanded={open} aria-controls="comp-body"
          onClick={() => { focusUpgrade.current = !open && !noPts; setOpen(!open); }}>
          {!open && !noPts ? t('compPts', count('points', Math.floor(v.fp))) : t(open ? 'compLess' : 'compMore')}
        </button>
      )} />
      {!wide && (
        <div class="comp-sum">
          <div class="comp-line"><span>{t('compute')} {power}</span><small class={v.full ? 'bad' : undefined}>{v.full ? t('compFull') : t('opsRate', fmt(v.rate))}</small></div>
          <Meter pct={(100 * v.ops) / v.cap} />
          {v.firstResearch && <p class="hint comp-guide">{t('compIntro')}</p>}
        </div>
      )}
      {open && (
        <div id="comp-body" ref={body}>
          <div class="comp">
            <div class="cell"><small>{t('freePts')}</small><div class="cv"><b>{fmt(v.fp)}</b></div><Meter pct={v.repPct} /></div>
            <div class="cell"><small>{t('procs')}</small><div class="cv"><b>{fmt(v.proc)}</b><span class="pts">
              <button disabled={noPts} onClick={() => act('proc1')}>+1</button><button disabled={noPts} onClick={() => act('procmax')}>{t('all')}</button></span></div></div>
            <div class="cell"><small>{t('mem')}</small><div class="cv"><b>{fmt(v.mem)}</b><span class="pts">
              <button disabled={noPts} onClick={() => act('mem1')}>+1</button><button disabled={noPts} onClick={() => act('memmax')}>{t('all')}</button></span></div></div>
            {wide && <div class="cell compute-cell"><small>{t('compute')}</small><div class="cv">{power}</div><Meter pct={(100 * v.ops) / v.cap} /></div>}
          </div>
          {wide && v.firstResearch && <p class="hint comp-guide">{t('compIntro')}</p>}
          <p class="hint">{t('repNext', count('figurinesAt', v.next))}</p>
          {!wide && v.racksOn && (
            <button type="button" class="comp-racks-link" onClick={goToRacks}>
              {v.racks ? t('compRacks', fmt(v.rackRate, 2)) : t('compRacksNone')}
            </button>
          )}
        </div>
      )}
      <RewardedRow id="surge" />
    </section>
  );
}
