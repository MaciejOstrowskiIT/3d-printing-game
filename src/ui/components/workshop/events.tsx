import { MarketReliefButton } from './marketRelief';
import { BAL } from '../../../content/balance';
import { gpu, material } from '../../../core/formulas';
import { has, type GameState } from '../../../core/state';
import { canAfford } from '../../../systems/marketEvents';
import { fleetSize, printersDown } from '../../../systems/fleet';
import { CLIENT } from '../../../content/clients';
import { MARKET_EVENT } from '../../../content/events';
import { STORY_MSG } from '../../../content/story';
import { CALENDAR_EVENT, calendarOn } from '../../../content/calendar';
import { materialStock } from '../../../systems/materials';
import { autobuyOn, filamentRunway, stockedAlternative } from '../../../systems/filament';
import { act, useS } from '../../store';
import { clock, dict, li, money, t } from '../../i18n';
import { Meter } from '../common';
import { RewardedButton } from '../RewardedOffer';
import { FilamentAlert } from './investments';
import { OrdersLinks } from './orders';
import { notifications } from '../../notifications';

/** A market event offer (content/events.ts) with its price, countdown and a take-it-or-leave-it choice. */
export function MarketOffer() {
  const m = useS(s => (s.ph === 1 && s.mev ? { ...s.mev, ok: canAfford(s) } : null));
  if (!m) return null;
  const e = MARKET_EVENT[m.id];
  if (!e?.offer) return null;
  const cost = money(m.cost);
  return (
    <div class={'ev' + (e.counter ? ' bad' : '')} data-note-destination="market" tabIndex={-1}>
      <div class="evt">
        <b>{e.name[li()]}</b>
        <p>{e.desc[li()].replace('{0}', cost)} {t('mevExp', Math.ceil(m.offer))}</p>
        <Meter tone="or" pct={(100 * m.offer) / BAL.marketEventOffer} />
      </div>
      <div class="evb market-actions">
        <button class="btn-main" disabled={!m.ok} onClick={() => act('mevyes')}>{e.offer.btn[li()]}</button>
        <MarketReliefButton />
        <button onClick={() => act('mevno')}>{t('decline')}</button>
      </div>
    </div>
  );
}

/** Running market effects as small chips with a countdown; red when the effect hurts. */
export function MarketEffects() {
  const fx = useS(s => (s.ph === 1 ? s.mfx.map(f => `${f.id}:${Math.ceil(f.t)}`).join(',') : ''));
  const cal = useS(s => (s.ph === 1 ? calendarOn(s.today).map(e => e.id).join(',') : ''));
  if (!fx && !cal) return null;
  return (
    <div class="mfx" role="group" aria-label={t('fxTitle')}>
      {cal && cal.split(',').map(id => {
        const e = CALENDAR_EVENT[id];
        return <span key={id} class="mchip cal" title={e.desc[li()]}>📅 {e.name[li()]}</span>;
      })}
      {fx && fx.split(',').map(item => {
        const [id, left] = item.split(':');
        const e = MARKET_EVENT[id];
        if (!e) return null;
        const bad = (e.demand ?? 1) < 1 || (e.spool ?? 1) > 1 || (e.models ? Object.values(e.models).some(v => v < 1) : false);
        return (
          <span key={id} class={'mchip' + (bad ? ' bad' : '')} title={e.desc[li()].replace('{0}', '…')}>
            {e.name[li()]} · {t('fxLeft', clock(+left))}
          </span>
        );
      })}
    </div>
  );
}

/** The open regular-client series note (content/clients.ts), dismissed with OK. */
export function ClientNote() {
  const note = useS(s => s.clientNote);
  const client = note ? CLIENT[note.id] : null;
  const text = client && note ? client.series[note.step]?.[li()] : null;
  if (!client || !text) return null;
  return (
    <div class="ev story" role="status" data-note-destination="story" tabIndex={-1}>
      <div class="evt"><b>✉️ {client.name[li()]}</b><p>{text}</p></div>
      <div class="evb"><button onClick={() => act('cnotok')}>{t('clientNoteOk')}</button></div>
    </div>
  );
}

/** The open story message (content/story.ts), dismissed with OK. */
export function StoryCard() {
  const id = useS(s => s.msg);
  const m = id ? STORY_MSG[id] : null;
  if (!m) return null;
  return (
    <div class="ev story" role="status" data-note-destination="story" tabIndex={-1}>
      <div class="evt"><b>✉️ {m.from[li()]}</b><p>{m.text[li()]}</p></div>
      <div class="evb"><button onClick={() => act('msgok')}>{t('msgOk')}</button></div>
    </div>
  );
}

export function filamentNotice(s: GameState) {
  if (s.ph !== 1 || s.total === 0) return null;
  const out = s.fil < gpu(s), runway = filamentRunway(s);
  if (!out && (runway >= BAL.filamentWarnSeconds || autobuyOn(s))) return null;
  const alt = out ? stockedAlternative(s) : null;
  return { out, runway, mat: material(s).name[li()], alt, altG: alt ? materialStock(s, alt) : 0 };
}

/** A breakdown with its repair choices, or (in the HUD panel) the print farm's ready maintenance. */
export function RepairCard({ panel = false }: { panel?: boolean }) {
  const maintenance = useS(s => panel && s.ph === 1 && s.farmOn);
  const brk = useS(s => (s.ph === 1 && s.brk > 0 ? { brk: s.brk, down: printersDown(s), of: fleetSize(s), c: s.brkC, fixT: s.fixT, cam: has(s, 'kamera') && !!s.amOn.kamera } : null));
  if (!brk && !maintenance) return null;
  return (
    <div class={`ev${brk ? ' bad' : ''}${maintenance ? ' maintenance' : ''}`} data-note-destination="repair" tabIndex={-1}>
      <div class="evt">
        <b>{t(brk ? 'brkTitle' : 'maintenanceTitle')}</b>
        <p>{brk ? t('bDesc', brk.down, brk.of, Math.round(brk.brk * 100), dict().causes[brk.c]) : t('maintenanceReady')}
          {brk?.cam ? ' ' + t('bAuto', Math.ceil(Math.max(0, brk.fixT))) : ''}
        </p>
      </div>
      {brk && <div class="evb">
        {!brk.cam && <button class="btn-main" onClick={() => act('fix')}>{t('repair')}</button>}
        <RewardedButton id="repair" class="" passLabel={t('claimBtn')}>{t('boostBtn')}</RewardedButton>
      </div>}
    </div>
  );
}

/** The HUD panel includes story messages, breakdowns, market offers, maintenance, market effects,
 *  filament warnings and links to orders. */
export function Events({ panel = false }: { panel?: boolean }) {
  const maintenance = useS(s => panel && s.ph === 1 && s.farmOn);
  const orders = useS(s => panel && notifications(s).some(n => n.kind === 'order' || n.kind === 'daily'));
  const brk = useS(s => s.ph === 1 && s.brk > 0);
  const market = useS(s => s.ph === 1 && (!!s.mev || (panel && (s.mfx.length > 0 || calendarOn(s.today).length > 0))));
  const msg = useS(s => !!s.msg);
  const clientNote = useS(s => !!s.clientNote);
  const filament = useS(s => panel && !!filamentNotice(s));
  if (!orders && !brk && !maintenance && !market && !msg && !clientNote && !filament) return panel ? <p class="hint">{t('workshopNoNotices')}</p> : null;
  return (
    <div class={panel ? 'events' : 'events v-p'} aria-label={t('workshopNotices')} role="region">
      {panel && <FilamentAlert />}
      <RepairCard panel={panel} />
      {panel && <OrdersLinks />}
      <StoryCard />
      <ClientNote />
      <MarketOffer />
      {panel && <MarketEffects />}
    </div>
  );
}
