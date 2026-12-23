import type { ComponentChildren } from 'preact';
import type { GameState } from '../../core/state';
import { cooldownLeft, PLACEMENT, placementGateLeft, placementReady, placementShown, PLACEMENTS, type RewardedPlacement } from '../../systems/rewarded';
import { clock, dict, fmt, t, type Key } from '../i18n';
import { adPending, rewardSource, useS, watchRewarded } from '../store';

const view = (p: RewardedPlacement) => (s: GameState) => ({
  shown: placementShown(s, p), ready: placementReady(s, p), cd: cooldownLeft(s, p), gate: placementGateLeft(s, p), active: p.active?.(s) ?? 0,
});

type OfferView = ReturnType<ReturnType<typeof view>>;

function subKey(p: RewardedPlacement, pass: boolean): Key {
  const passKey = `${p.text}PassSub`;
  return (pass && passKey in dict() ? passKey : `${p.text}Sub`) as Key;
}

/** What the row says under the title: a running effect, the cooldown, the global limit, or what it gives. */
function status(p: RewardedPlacement, v: OfferView, pass: boolean) {
  if (v.active > 0) return t(`${p.text}On` as Key, p.count ? fmt(v.active) : clock(v.active));
  if (v.cd > 0) return t('boostCd', clock(v.cd));
  if (v.gate > 0) return t(pass ? 'passGate' : 'adGate', clock(v.gate));
  return t(subKey(p, pass));
}

/** One row (title, status, "Watch an ad" / "Claim"), styled like Overtime. */
export function RewardedRow({ id }: { id: string }) {
  const p = PLACEMENT[id];
  const v = useS(view(p));
  const source = rewardSource();
  // A breakdown can start and end during play. Reserve the repair row and its full description in Investments.
  const reserveRepair = useS(s => id === 'repair' && s.ph === 1);
  if (!source || (!v.shown && !reserveRepair)) return null;
  const pass = source === 'pass';
  const pending = adPending.value;
  const description = status(p, v, pass);
  return (
    <div class={'item boost' + (v.active > 0 ? ' active' : '')} data-ad={p.id} data-reserved={!v.shown}>
      <div class="it">
        <b>{t(`${p.text}Item` as Key)}</b>
        {reserveRepair ? (
          <div class="repair-ad-status">
            <small aria-hidden="true">{t(pass ? 'adRepairPassSub' : 'adRepairSub')}</small>
            <small>{description}</small>
          </div>
        ) : <small>{description}</small>}
      </div>
      <button class={'buy ok' + (pending ? ' is-loading' : '')} aria-busy={pending} disabled={!v.ready || pending} onClick={() => void watchRewarded(p.id)}>
        {t(pass ? 'claimBtn' : pending ? 'boostWait' : 'boostBtn')}
      </button>
    </div>
  );
}

/** The rows of a slot (Overtime and its neighbours in the main production card), in registry order. */
export function RewardedRows({ slot = 'workshop' }: { slot?: RewardedPlacement['slot'] }) {
  return <>{PLACEMENTS.filter(p => p.slot === slot).map(p => <RewardedRow key={p.id} id={p.id} />)}</>;
}

/** A bare button for a placement shown anywhere else (a dialog, another card). `children` is its ad label (and
 *  `passLabel` its pass-owner label when different); while the global limit holds it says when the next reward is allowed. */
export function RewardedButton({
  id, class: cls = 'btn-main', passLabel, children,
}: { id: string; class?: string; passLabel?: string; children: ComponentChildren }) {
  const p = PLACEMENT[id];
  const v = useS(view(p));
  const source = rewardSource();
  if (!source || !v.shown) return null;
  const pass = source === 'pass';
  const pending = adPending.value;
  const label = pass ? passLabel ?? children : children;
  return (
    <button class={cls + (pending ? ' is-loading' : '')} aria-busy={pending} data-ad={p.id} disabled={!v.ready || pending} onClick={() => void watchRewarded(p.id)}>
      {pending && !pass ? t('boostWait') : v.gate > 0 && v.cd <= 0 ? t(pass ? 'passGate' : 'adGate', clock(v.gate)) : label}
    </button>
  );
}
