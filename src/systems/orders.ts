import { MODEL } from '../content/models';
import { bookCash } from './workshopStats';
import { modelStock, piecesInStock, putPieces, takePieces } from './inventory';
import { clientOf, clientPayMul, clientSizeMul, onClientOrderComplete, onClientOrderFail, pickClientIndex } from './clients';
import { BAL, SPEED } from '../content/balance';
import { log, pick, sfx, type Ctx } from '../core/ctx';
import { boostMul, rateBase } from '../core/formulas';
import { has, type GameState } from '../core/state';
import { mod } from '../core/mods';

/** Production rate an order is sized on. Up to BAL.orderSizeKnee (work/s at pace 1) it is the full rate; above it
 *  only rate^BAL.orderSizeExp grows. Orders pay the list price for every piece, outside the demand curve, so with
 *  linear sizing the farms (60 printers each) turned straight into order money and spiked late-game income (#277). */
export function orderScale(rate: number) {
  const knee = BAL.orderSizeKnee * SPEED;
  return rate <= knee ? rate : knee * (rate / knee) ** BAL.orderSizeExp;
}

/** Seconds until the next client calls: uniform over BAL.orderEvery (mean = its midpoint) from the seeded context RNG,
 *  so arrivals are not predictable and the UI does not show them (#517), while saves and the balance sim stay
 *  deterministic. */
export const pickOrderCooldown = (ctx: Ctx) => pick(ctx, BAL.orderEvery);

function spawnOrder(s: GameState, ctx: Ctx) {
  // Size orders on the un-boosted rate so a boost does not leave the player with an impossible order.
  // The floors and rounding step shrink with the game pace (SPEED), or a slow shop could never finish an order.
  const cap = Math.max(1.5 * SPEED, rateBase(s) / boostMul(s));
  const unit = Math.max(1, Math.round(5 * SPEED));
  const c = pickClientIndex(s, ctx);
  const n = Math.max(3 * unit, Math.round((orderScale(cap) * (20 + ctx.rng() * 20) * clientSizeMul(s, c)) / unit) * unit);
  const time = Math.ceil(((n / cap) * 1.6 + 20) * mod(s, 'orderTime'));
  s.ord = { n, got: 0, time, left: time, offer: BAL.orderOffer, acc: false, c, pay: n * s.price * BAL.orderPayMultiplier * clientPayMul(s, c) * (has(s, 'b2b') ? BAL.b2bBonus : 1) * mod(s, 'orderPay') };
  log(s, ctx, 'oNew', '#' + c);
  ctx.emit({ type: 'order', result: 'offered' });
  sfx(ctx, 'alert');
}

/** Pays the accepted order and clears it, from production or from a rewarded instant delivery. */
export function completeOrder(s: GameState, ctx: Ctx) {
  const o = s.ord;
  if (!o) return;
  bookCash(s, 'orders', o.pay);
  s.ordDone++;
  onClientOrderComplete(s, o.c);
  log(s, ctx, 'oOk', '$' + o.pay);
  ctx.emit({ type: 'order', result: 'delivered' });
  s.ord = null;
  s.orderStock = {};
  for (const stock of Object.values(s.modelStock)) delete stock.reservedCost;
  s.ordT = pickOrderCooldown(ctx);
  sfx(ctx, 'goal', 'order');
}

const NOOP_CTX: Ctx = { rng: () => 0.5, offline: false, emit: () => {} };

/** Models accepted by this order: the client's preferred models that are unlocked, or all unlocked models as fallback. */
export function orderModels(s: GameState, o: Pick<NonNullable<GameState['ord']>, 'c'>): readonly string[] {
  const matching = clientOf(o.c).models.filter(id => s.mdls.includes(id));
  return matching.length ? matching : s.mdls;
}

/** Reserves up to `work` figurine-seconds of model `id` for the active accepted order. Returns unused work. */
export function fillOrder(s: GameState, ctx: Ctx, id: string, work: number, cost: number | null): number {
  const o = s.ord;
  if (!o || !o.acc || o.got >= o.n || work <= 0) return work;
  if (!orderModels(s, o).includes(id)) return work;
  const unitWork = MODEL[id].seconds;
  const k = Math.min(work, Math.ceil((o.n - o.got) / unitWork) * unitWork);
  if (k <= 0) return work;
  const lot = modelStock(s, id);
  const previouslyReserved = id === 'fig'
    ? o.got - Object.entries(s.orderStock).reduce((sum, [mId, count]) => sum + count * MODEL[mId].seconds, 0)
    : (s.orderStock[id] ?? 0) * unitWork;
  const reservedCost = cost === null ? null : cost * k / work;
  lot.reservedCost = reservedCost !== null && (!previouslyReserved || lot.reservedCost != null)
    ? (previouslyReserved ? lot.reservedCost ?? 0 : 0) + reservedCost
    : null;
  if (id !== 'fig') s.orderStock[id] = (s.orderStock[id] ?? 0) + Math.round(k / unitWork);
  o.got += k;
  if (o.got >= o.n) completeOrder(s, ctx);
  return work - k;
}

export function acceptOrder(s: GameState, ctx: Ctx = NOOP_CTX) {
  const o = s.ord;
  if (!o || o.acc) return;
  o.acc = true;
  o.left = o.time;
  for (const id of orderModels(s, o)) {
    if (!s.ord || s.ord.got >= s.ord.n) break;
    const available = piecesInStock(s, id);
    if (available <= 0) continue;
    const unitWork = MODEL[id].seconds;
    const count = Math.min(available, Math.ceil((o.n - o.got) / unitWork));
    if (count <= 0) continue;
    const cost = takePieces(s, id, count);
    fillOrder(s, ctx, id, count * unitWork, cost);
  }
}

function releaseOrderStock(s: GameState) {
  let figurines = s.ord?.got ?? 0;
  for (const [id, count] of Object.entries(s.orderStock)) {
    figurines -= count * MODEL[id].seconds;
    putPieces(s, id, count, 0, s.modelStock[id]?.reservedCost ?? null);
  }
  // Subtracting fractional work for other models can leave a rounding residue.
  const whole = Math.round(figurines);
  if (Math.abs(figurines - whole) <= 1e-9) figurines = whole;
  putPieces(s, 'fig', figurines, 0, s.modelStock.fig?.reservedCost ?? null);
  for (const stock of Object.values(s.modelStock)) delete stock.reservedCost;
  s.orderStock = {};
}

export function declineOrder(s: GameState, ctx: Ctx) {
  releaseOrderStock(s);
  s.ord = null;
  s.ordT = pickOrderCooldown(ctx);
}

export function ordersSystem(s: GameState, dt: number, ctx: Ctx) {
  if (s.ph !== 1 || ctx.offline || s.goal < 3) return;
  const o = s.ord;
  if (!o) {
    s.ordT -= dt;
    if (s.ordT <= 0) spawnOrder(s, ctx);
  } else if (!o.acc) {
    o.offer -= dt;
    if (o.offer <= 0) {
      log(s, ctx, 'oExp');
      ctx.emit({ type: 'order', result: 'expired' });
      declineOrder(s, ctx);
    }
  } else {
    o.left -= dt;
    if (o.left <= 0) {
      onClientOrderFail(s, o.c);
      releaseOrderStock(s);
      s.ord = null;
      s.pen = BAL.penaltySeconds * mod(s, 'penalty');
      s.ordFail++;
      s.ordT = pickOrderCooldown(ctx);
      log(s, ctx, 'oFail');
      ctx.emit({ type: 'order', result: 'failed' });
      sfx(ctx, 'fail');
    }
  }
}
