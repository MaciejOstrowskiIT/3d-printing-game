import { describe, expect, it } from 'vitest';
import { BAL } from '../src/content/balance';
import { CLIENTS } from '../src/content/clients';
import type { Ctx, GameEvent } from '../src/core/ctx';
import { demand } from '../src/core/formulas';
import { createGame } from '../src/core/game';
import { migrate, serialize } from '../src/core/save';
import { createState, type GameState } from '../src/core/state';
import { clientDemandMul, clientOf, clientPayMul, clientRep, clientSizeMul, validClients } from '../src/systems/clients';
import { completeOrder, ordersSystem } from '../src/systems/orders';

function ctx(rng = () => 0): Ctx {
  const events: GameEvent[] = [];
  return { rng, offline: false, emit: e => events.push(e) };
}

describe('regular clients', () => {
  it('every client has unique id, PL/EN texts and a 3+ order series', () => {
    expect(CLIENTS.length).toBeGreaterThanOrEqual(5);
    expect(new Set(CLIENTS.map(c => c.id)).size).toBe(CLIENTS.length);
    for (const c of CLIENTS) {
      for (const pair of [c.name, c.orderName, ...c.series]) {
        expect(pair).toHaveLength(2);
        pair.forEach(s => expect(s.trim()).not.toBe(''));
      }
      expect(c.series.length).toBeGreaterThanOrEqual(3);
      expect(c.models.length).toBeGreaterThan(0);
    }
  });

  it('completing orders raises reputation, scales pay/size, and shows series notes', () => {
    const s: GameState = { ...createState(), goal: 5, auto: 5, ordT: 0 };
    const c = ctx();
    ordersSystem(s, 1, c);
    expect(s.ord).not.toBeNull();
    const clientIdx = s.ord!.c;
    const clientId = clientOf(clientIdx).id;
    const basePay = s.ord!.pay;
    const baseN = s.ord!.n;

    completeOrder(s, c);
    expect(clientRep(s, clientId)).toBe(1);
    expect(s.clientNote).toEqual({ id: clientId, step: 0 });
    expect(clientPayMul(s, clientIdx)).toBeCloseTo(1 + BAL.clientRepPayStep);
    expect(clientSizeMul(s, clientIdx)).toBeCloseTo(1 + BAL.clientRepSizeStep);

    s.ordT = 0;
    ordersSystem(s, 1, c);
    expect(s.ord!.pay).toBeGreaterThan(basePay);
    expect(s.ord!.n).toBeGreaterThanOrEqual(baseN);
  });

  it('failing an order lowers reputation and max reputation grants a permanent demand boost', () => {
    const g = createGame({ state: { ...createState(), goal: 5, auto: 5, ordT: 0 } });
    const baseDemand = demand(g.s);
    const clientId = clientOf(0).id;
    g.s.clients[clientId] = { rep: 2, done: 2, maxed: false };
    g.s.ord = { n: 10, got: 0, time: 10, left: 0.5, offer: 0, acc: true, c: 0, pay: 100 };
    g.tick(1);
    expect(clientRep(g.s, clientId)).toBe(1);
    g.s.pen = 0; // clear the order-failure demand penalty before checking the max-rep boost

    // Reach max reputation -> permanent demand boost
    for (let i = 1; i < BAL.clientMaxRep; i++) {
      g.s.ord = { n: 10, got: 0, time: 10, left: 10, offer: 0, acc: true, c: 0, pay: 100 };
      completeOrder(g.s, ctx());
    }
    expect(clientRep(g.s, clientId)).toBe(BAL.clientMaxRep);
    expect(g.s.clients[clientId].maxed).toBe(true);
    expect(clientDemandMul(g.s)).toBeCloseTo(1 + BAL.clientMaxDemandBonus);
    expect(demand(g.s)).toBeCloseTo(baseDemand * (1 + BAL.clientMaxDemandBonus));
    expect(g.act('cnotok')).toBe(true);
    expect(g.s.clientNote).toBeNull();
  });

  it('save/load round trip preserves client reputation and rejects tampered client state', () => {
    const g = createGame({ state: { ...createState(), goal: 5, auto: 5 } });
    g.s.clients = { gamer: { rep: 3, done: 3, maxed: false } };
    g.s.clientNote = { id: 'gamer', step: 2 };
    const loaded = migrate(JSON.parse(serialize(g.s)));
    expect(loaded.clients).toEqual({ gamer: { rep: 3, done: 3, maxed: false } });
    expect(loaded.clientNote).toEqual({ id: 'gamer', step: 2 });

    expect(validClients({ ...g.s, clients: { nope: { rep: 1, done: 1, maxed: false } } })).toBe(false);
    expect(validClients({ ...g.s, clients: { gamer: { rep: BAL.clientMaxRep + 1, done: 1, maxed: false } } })).toBe(false);
    expect(validClients({ ...g.s, clientNote: { id: 'gamer', step: 99 } })).toBe(false);
  });
});
