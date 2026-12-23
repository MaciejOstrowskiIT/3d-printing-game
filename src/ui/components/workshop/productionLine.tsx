import { dedicated, idlePrinters, printersOn, rateOn, splitUnlocked } from '../../../systems/fleet';
import { EXTRA_PRINTER_TYPES, FDM, typeOf, type PrinterType } from '../../../content/printerTypes';
import { modelValue } from '../../../core/formulas';
import { MATERIAL } from '../../../content/materials';
import { curingPieces } from '../../../systems/printerTypes';
import { piecesInStock } from '../../../systems/inventory';
import { MODEL, MODELS, type PrintModel } from '../../../content/models';
import { designCost, designVisible } from '../../../systems/models';
import { act, game, useDisplayS, useS } from '../../store';
import { noun, count, fmt, li, money, t } from '../../i18n';
import { CardHead, Meter, WalletBuyButton, FLOW_CYCLE_S } from '../common';
import { modelFilter, activeFilter, filterModels, typeChips } from './modelFilter';
import { bestPrice, marketOf } from './salesForecast';
import { openSales } from './salesPick';

/** Silhouette of a model, drawn from the same layer widths the printer animation uses. */
function Shape({ m, size = 36 }: { m: PrintModel; size?: number }) {
  const h = m.shape.length * 8;
  // Large models (industrial) widen the view so they are not clipped; the rest keep the 120 px view.
  const vw = Math.max(120, Math.max(...m.shape) + 4);
  return (
    <svg class="mshape" viewBox={`0 0 ${vw} ${Math.max(h, 40)}`} width={size} height={size} aria-hidden="true">
      {m.shape.map((w, i) => <rect key={i} x={vw / 2 - w / 2} y={Math.max(h, 40) - (i + 1) * 8} width={w} height={8.4} rx={2.5} />)}
    </svg>
  );
}

/** The main model's price per piece next to the best one, on its tile. Opens Sales. The best price shows only when it
 *  differs by more than 5%, so a well-priced model stays quiet; the button keeps its height either way. */
function MainPrice({ id }: { id: string }) {
  const d = useDisplayS(s => {
    const market = marketOf(s, id), best = bestPrice(market);
    return { price: market.price, best: best !== null && Math.abs(market.price / best - 1) > 0.05 ? best : null };
  });
  return (
    <button type="button" class="mt-mk mt-price" aria-haspopup="dialog" onClick={() => openSales(id)}>
      <span>{t('linePrice', money(d.price))}</span>
      {d.best !== null && <small>{t('linePriceBest', money(d.best))}</small>}
    </button>
  );
}

/** Colour of a model in the allocation bar and on its tile. */
const MODEL_TONE = ['#ff6a1f', '#008ba7', '#7a5af5', '#2f9e5a', '#d6457a', '#c8a400'];

const tone = (id: string) => MODEL_TONE[Math.max(0, MODELS.findIndex(m => m.id === id)) % MODEL_TONE.length];

/** A relative bar (0–1) with a label, used on model tiles instead of raw multipliers. */
const Bar = ({ label, v, kind }: { label: string; v: number; kind: string }) => (
  <><span>{label}</span><div class={'mbar ' + kind} role="meter" aria-label={label} aria-valuenow={Math.round(v * 100)} aria-valuemin={0} aria-valuemax={100}><i style={{ width: Math.max(6, v * 100) + '%' }} /></div></>
);

function movePrinters(e: MouseEvent, m: PrintModel, direction: -1 | 1) {
  const n = printersOn(game.s, m.id);
  const step = e.shiftKey ? 100 : (e.ctrlKey || e.metaKey) ? 10 : 1;
  const available = direction > 0 ? idlePrinters(game.s, typeOf(m)) : n;
  act(`fleet:${m.id}:${n + direction * Math.min(step, available)}`);
}

/** Footer of a tile for a printer type other than FDM: its own printer pool, no main model; idle printers wait here. */
function TypeFoot({ m, type, n, pool, idle, curing, rate }: { m: PrintModel; type: PrinterType; n: number; pool: number; idle: number; curing: number; rate: number }) {
  if (!pool) return <p class="mt-needs">{t('ptNeeds', type.name[li()])}</p>;
  return (
    <div class="mt-foot">
      <div class="stepper small">
        <button aria-label={t('lineLess', m.name[li()])} title={t('lineStepperShortcuts')} disabled={n === 0} onClick={e => movePrinters(e, m, -1)}>−</button>
        <div class="pv"><b>{fmt(n)}</b><small>{noun('printers', n)}</small></div>
        <button aria-label={t('lineMore', m.name[li()])} title={t('lineStepperShortcuts')} disabled={!idle} onClick={e => movePrinters(e, m, 1)}>+</button>
      </div>
      <small class="mt-rate">{[
        n > 0 ? t('fleetRate', fmt(60 * rate / m.seconds, 1)) : idle ? t('ptIdle', fmt(idle)) : '',
        curing > 0 ? t('ptCuringTile', fmt(curing)) : '',
      ].filter(Boolean).join(' · ') || ' '}</small>
    </div>
  );
}

/** Chips that narrow the tiles to one printer type. "All" is always there and every chip shows its count, so no model
 *  can get lost behind a filter. The row has a fixed height and scrolls sideways instead of wrapping. */
function TypeFilter({ models }: { models: readonly PrintModel[] }) {
  const selected = activeFilter(models, modelFilter.value);
  const chip = (id: string | null, label: string, n: number) => (
    <button key={id ?? ''} type="button" aria-pressed={selected === id} onClick={() => { modelFilter.value = id; }}>
      {label} <span class="num">{fmt(n)}</span>
    </button>
  );
  return (
    <div class="model-filter" role="group" aria-label={t('lineFilter')}>
      {chip(null, t('lineFilterAll'), models.length)}
      {typeChips(models).map(({ type, count }) => chip(type.id, type.tag[li()], count))}
    </div>
  );
}

/** Production line: one tile per model, narrowed by printer type. Printers are allocated per model; the main model
 *  also gets farms, manual printing and new printers. A click on an owned model opens its Sales dialog.
 *  Data: content/models.ts. */
export function ProductionLine() {
  const v = useS(s => ({
    printers: Object.fromEntries(s.mdls.map(id => [id, printersOn(s, id)])),
    cur: s.mdl, owned: s.mdls.join(','), slow: s.slow || 1, auto: s.auto, farm: s.farm,
    split: splitUnlocked(s), free: s.auto - dedicated(s) > 0 ? 1 : 0, sales: s.goal >= 1,
    // An owned model always has its tile, also in a save that got it before its unlock count (imports, debug saves).
    visible: MODELS.filter(m => designVisible(s, m) || s.mdls.includes(m.id)).map(m => m.id).join(','),
    idle: Object.fromEntries(EXTRA_PRINTER_TYPES.map(type => [type.id, idlePrinters(s, type)])),
    pool: Object.fromEntries(EXTRA_PRINTER_TYPES.map(type => [type.id, s.printers[type.id] ?? 0])),
  }));
  // Fast-changing display values are independent of model unlocks and control state.
  const d = useDisplayS(s => ({
    stock: Object.fromEntries(s.mdls.map(id => [id, piecesInStock(s, id)])),
    rate: Object.fromEntries(s.mdls.map(id => [id, rateOn(s, id)])),
    progress: Object.fromEntries(s.mdls.map(id => [id, s.modelStock[id]?.progress ?? 0])),
    curing: Object.fromEntries(s.mdls.map(id => [id, Math.round(curingPieces(s, id))])),
    total: s.total,
  }));
  const owned = v.owned.split(',');
  // Keep MODELS order within both groups: owned models, then designs to buy.
  const rank = (id: string) => owned.includes(id) ? 0 : 1;
  const visibleIds = v.visible.split(',');
  const visible = MODELS.filter(m => visibleIds.includes(m.id)).sort((a, b) => rank(a.id) - rank(b.id));
  if (visible.length < 2) return null;
  const next = MODELS.find(m => !visibleIds.includes(m.id));
  const max = { pay: Math.max(...visible.map(m => modelValue(m))), mkt: Math.max(...visible.map(m => m.market)), mat: Math.max(...visible.map(m => m.material)) };
  const filtered = activeFilter(visible, modelFilter.value) !== null;
  return (
    <section class="card line v-p">
      <CardHead title={t('lineTitle')} aside={v.split ? t('linePrinters', count('extraPrinters', v.auto)) : t('mdlAside', MODEL[v.cur].name[li()])} />
      <p class="hint">{t(v.split ? 'lineHint' : 'mdlHint')}</p>
      {v.split && <div class="alloc" aria-hidden="true">
        {owned.filter(id => typeOf(MODEL[id]) === FDM && v.printers[id] > 0).map(id => <i key={id} style={{ flexGrow: v.printers[id], background: tone(id) }} title={MODEL[id].name[li()]} />)}
      </div>}
      <TypeFilter models={visible} />
      <div class="mtiles">
        {filterModels(visible, modelFilter.value).map(m => {
          const have = owned.includes(m.id), main = m.id === v.cur, n = v.printers[m.id] ?? 0;
          const type = typeOf(m), fdm = type === FDM;
          const secs = m.seconds * v.slow / type.speed;
          const canPick = have && v.sales;
          return (
            <div key={m.id} class={'mtile' + (main ? ' main' : '') + (have ? '' : ' locked')} style={{ '--tone': tone(m.id) }}
              onClick={canPick ? e => {
                if (e.target instanceof Element && !e.target.closest('button')) openSales(m.id);
              } : undefined}>
              <button class="mt-head" disabled={!canPick} aria-haspopup={canPick ? 'dialog' : undefined}
                onClick={() => openSales(m.id)} title={m.desc[li()]}>
                <Shape m={m} size={34} />
                <span><b>{m.name[li()]}{!fdm && <em class="mt-type">{type.tag[li()]}</em>}</b><small>{t('mdlTime', fmt(secs, secs < 1 ? 1 : 0))}{have ? ' · ' + t('modelPieces', fmt(d.stock[m.id] ?? 0)) : ''}</small></span>
              </button>
              <div class="mbars">
                <Bar label={t('barPay')} v={modelValue(m) / max.pay} kind="pay" />
                <Bar label={t('barMkt')} v={m.market / max.mkt} kind="mkt" />
                <Bar label={fdm ? t('barMat') : MATERIAL[type.material]?.name[li()] ?? t('barMat')} v={m.material / max.mat} kind="mat" />
              </div>
              {!have
                ? <WalletBuyButton wallet="zl" action={`stl:${m.id}`} cost={designCost(game.s, m)} label={t('mdlBuyDesign', money(designCost(game.s, m)))} />
                : !fdm
                  ? <TypeFoot m={m} type={type} n={n} pool={v.pool[type.id]} idle={v.idle[type.id]} curing={d.curing[m.id] ?? 0} rate={d.rate[m.id] ?? 0} />
                : v.split
                  ? <div class="mt-foot">
                      {main && v.sales && <MainPrice id={m.id} />}
                      {main
                        ? <div class="mt-main"><b class="num">{fmt(n)}</b><small>{t(v.farm > 0 ? 'lineMainFarms' : 'lineMain')}</small></div>
                        : <div class="stepper small">
                            <button aria-label={t('lineLess', m.name[li()])} title={t('lineStepperShortcuts')} disabled={n === 0} onClick={e => movePrinters(e, m, -1)}>−</button>
                            <div class="pv"><b>{fmt(n)}</b><small>{noun('printers', n)}</small></div>
                            <button aria-label={t('lineMore', m.name[li()])} title={t('lineStepperShortcuts')} disabled={!v.free} onClick={e => movePrinters(e, m, 1)}>+</button>
                          </div>}
                      {!main && <button class="mt-mk" onClick={() => act(`mdl:${m.id}`)}>{t('lineMakeMain')}</button>}
                      <small class="mt-rate">{main || n > 0 ? t('fleetRate', fmt(60 * (d.rate[m.id] ?? 0) / m.seconds, 1)) : '\u00a0'}</small>
                    </div>
                  : <button class={main ? 'on' : ''} disabled={main} onClick={e => { if (act(`mdl:${m.id}`) && e.detail > 0) e.currentTarget.blur(); }}>{main ? t('mdlOn') : t('mdlUse')}</button>}
              {have && (v.split || main || (!fdm && v.pool[type.id] > 0)) && <Meter pct={100 * (d.progress[m.id] ?? 0) / m.seconds} flow={(d.rate[m.id] ?? 0) > 0 && m.seconds / (d.rate[m.id] ?? 0) < FLOW_CYCLE_S} style={!main && n === 0 ? { opacity: '.35' } : undefined} />}
            </div>
          );
        })}
        {next && !filtered && (
          <div class="mtile next">
            <b>{t('lineNext')}</b>
            <small>{t('mdlNext', count('figurinesAt', next.unlockAt))}</small>
            <Meter pct={100 * d.total / next.unlockAt} />
          </div>
        )}
      </div>
    </section>
  );
}
