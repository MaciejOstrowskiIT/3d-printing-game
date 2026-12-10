import type { ComponentChildren } from 'preact';
import type { GameState } from '../../core/state';
import { cooldownLeft, PLACEMENT, placementGateLeft, placementReady, placementShown, PLACEMENTS, type RewardedPlacement } from '../../systems/rewarded';
import { clock, fmt, t, type Key } from '../i18n';
import { platform } from '../platform';
import { adPending, useS, watchRewarded } from '../store';

/** Rewarded placements in the UI (systems/rewarded.ts). Everything here hides where the platform cannot serve rewarded
 *  ads, and the reward runs only after the platform reports a completed ad (`watchRewarded`). */

const view = (p: RewardedPlacement) => (s: GameState) => ({
  shown: placementShown(s, p), ready: placementReady(s, p), cd: cooldownLeft(s, p), gate: placementGateLeft(s, p), active: p.active?.(s) ?? 0,
});

type OfferView = ReturnType<ReturnType<typeof view>>;

/** What the row says under the title: a running effect, the cooldown, the global limit, or what it gives. */
function status(p: RewardedPlacement, v: OfferView) {
  if (v.active > 0) return t(`${p.text}On` as Key, p.count ? fmt(v.active) : clock(v.active));
  if (v.cd > 0) return t('boostCd', clock(v.cd));
  if (v.gate > 0) return t('adGate', clock(v.gate));
  return t(`${p.text}Sub` as Key);
}

/** One row (title, status, "Watch an ad"), styled like Overtime. */
export function RewardedRow({ id }: { id: string }) {
  const p = PLACEMENT[id];
  const v = useS(view(p));
  // A breakdown can start and end during play. Reserve the repair row and its full description in Investments.
  const reserveRepair = useS(s => id === 'repair' && s.ph === 1);
  if (!platform.rewardedAvailable || (!v.shown && !reserveRepair)) return null;
  const pending = adPending.value;
  const description = status(p, v);
  return (
    <div class={'item boost' + (v.active > 0 ? ' active' : '')} data-ad={p.id} data-reserved={!v.shown}>
      <div class="it">
        <b>{t(`${p.text}Item` as Key)}</b>
        {reserveRepair ? (
          <div class="repair-ad-status">
            <small aria-hidden="true">{t('adRepairSub')}</small>
            <small>{description}</small>
          </div>
        ) : <small>{description}</small>}
      </div>
      <button class={'buy ok' + (pending ? ' is-loading' : '')} aria-busy={pending} disabled={!v.ready || pending} onClick={() => void watchRewarded(p.id)}>
        {pending ? t('boostWait') : t('boostBtn')}
      </button>
    </div>
  );
}

/** The rows of a slot (Overtime and its neighbours in the main production card), in registry order. */
export function RewardedRows({ slot = 'workshop' }: { slot?: RewardedPlacement['slot'] }) {
  return <>{PLACEMENTS.filter(p => p.slot === slot).map(p => <RewardedRow key={p.id} id={p.id} />)}</>;
}

/** A bare button for a placement shown anywhere else (a dialog, another card). `children` is its label; while the
 *  global limit holds it says when the next ad is allowed instead. */
export function RewardedButton({ id, class: cls = 'btn-main', children }: { id: string; class?: string; children: ComponentChildren }) {
  const p = PLACEMENT[id];
  const v = useS(view(p));
  if (!platform.rewardedAvailable || !v.shown) return null;
  const pending = adPending.value;
  return (
    <button class={cls + (pending ? ' is-loading' : '')} aria-busy={pending} data-ad={p.id} disabled={!v.ready || pending} onClick={() => void watchRewarded(p.id)}>
      {pending ? t('boostWait') : v.gate > 0 && v.cd <= 0 ? t('adGate', clock(v.gate)) : children}
    </button>
  );
}
