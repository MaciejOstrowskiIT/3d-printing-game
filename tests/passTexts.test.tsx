// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import { act as renderAct, cleanup, render } from '@testing-library/preact';
import { computeAccessibleDescription, computeAccessibleName } from 'dom-accessibility-api';
import type { ComponentChildren } from 'preact';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { BAL } from '../src/content/balance';
import { EXTRA_PRINTER_TYPE } from '../src/content/printerTypes';
import { en } from '../src/content/i18n/en';
import { pl } from '../src/content/i18n/pl';
import { patentBonus } from '../src/core/prestige';
import { createState, type GameState } from '../src/core/state';
import { PLACEMENT, PLACEMENTS, placementGateLeft, placementReady } from '../src/systems/rewarded';
import { AwayDialog } from '../src/ui/components/AwayDialog';
import { PatentBonusOffer } from '../src/ui/components/PatentBonus';
import { RewardedRow } from '../src/ui/components/RewardedOffer';
import { FreeFilament } from '../src/ui/components/hud/freeFilament';
import { Computer } from '../src/ui/components/research/computer';
import { Events } from '../src/ui/components/workshop/events';
import { Investments } from '../src/ui/components/workshop/investments';
import { Orders, OrdersLinks } from '../src/ui/components/workshop/orders';
import { PrinterTypes } from '../src/ui/components/workshop/printerTypes';
import { PrintQuality } from '../src/ui/components/workshop/printQuality';
import { Space } from '../src/ui/components/workshop/space';
import { count, fmt, money, prefs, type Lang } from '../src/ui/i18n';
import { platform } from '../src/ui/platform';
import { owned } from '../src/ui/shop';
import { adPending, awayReport, game, ui } from '../src/ui/store';

beforeAll(() => {
  HTMLDialogElement.prototype.showModal = function () { this.setAttribute('open', ''); };
  HTMLDialogElement.prototype.close = function () { this.removeAttribute('open'); };
  vi.stubGlobal('matchMedia', (media: string) => ({
    media, matches: media === '(prefers-reduced-motion: reduce)' || media.startsWith('(min-width:'),
    addEventListener() {}, removeEventListener() {},
  }));
  vi.stubGlobal('ResizeObserver', class {
    observe() {}
    disconnect() {}
  });
});

beforeEach(() => {
  vi.spyOn(platform, 'rewardedAvailable', 'get').mockReturnValue(true);
});

afterEach(() => {
  cleanup();
  owned.value = [];
  adPending.value = false;
  awayReport.value = undefined;
  prefs.value = { lang: 'en', mute: true };
  vi.restoreAllMocks();
});

const acceptedOrder = { n: 20, got: 5, time: 100, left: 80, offer: 0, acc: true, c: 1, pay: 120 };
const fullWindow = () => Array.from({ length: BAL.adPerWindow }, (_, i) => 120 + i * BAL.adMinGap);

interface PlacementSurface {
  state: Partial<GameState>;
  render: () => ComponentChildren;
  prepare?: () => void;
  adSubKey?: keyof typeof en;
  passSubKey?: keyof typeof en;
}

const AWAY_SUMMARY = {
  ph: 1 as const, away: 1800, simulated: 1800, capped: false,
  made: 240, printedPieces: 240, sold: 200, earned: 500, revenue: 500, net: 500, filament: 2400,
  ordersCompleted: 0, ordersMissed: 0, breakdowns: 0, reputationGained: 0, filamentOutAt: null, idle: 0, revenueHistory: [],
};

const PLACEMENT_SURFACES: Record<string, PlacementSurface> = {
  boost: {
    state: { goal: 3, auto: 2 },
    render: () => <Investments />,
    adSubKey: 'boostSub',
    passSubKey: 'boostPassSub',
  },
  rush: {
    state: { goal: 4, auto: 2, sold: 10, inv: BAL.adRushMinStock },
    render: () => <Investments />,
    adSubKey: 'adRushSub',
    passSubKey: 'adRushPassSub',
  },
  order: {
    state: { goal: 4, auto: 2, ord: { ...acceptedOrder } },
    render: () => <Investments />,
    adSubKey: 'adOrderSub',
    passSubKey: 'adOrderPassSub',
  },
  orderExtension: {
    state: { goal: 4, auto: 2, ord: { ...acceptedOrder } },
    render: () => <Investments />,
    adSubKey: 'adOrderExtensionSub',
    passSubKey: 'adOrderExtensionSub',
  },
  repair: {
    state: { goal: 4, auto: 3, brk: 0.3, brkC: 1 },
    render: () => <><Events panel /><Investments /></>,
    adSubKey: 'adRepairSub',
    passSubKey: 'adRepairPassSub',
  },
  droneBurst: {
    state: { ph: 2, mat: 500, drones: 2, fabs: 1 },
    render: () => <Space />,
    adSubKey: 'adDroneBurstSub',
    passSubKey: 'adDroneBurstSub',
  },
  polish: {
    state: { goal: BAL.qualityUnlockGoal, auto: 3, zl: BAL.bedCalibrationCost },
    render: () => <PrintQuality />,
    adSubKey: 'adPolishSub',
    passSubKey: 'adPolishPassSub',
  },
  surge: {
    state: { goal: 5, tab: 'r', rep: 4, proc: 2, mem: 2 },
    render: () => <Computer />,
    adSubKey: 'surgeSub',
    passSubKey: 'surgePassSub',
  },
  cure: {
    state: {
      goal: 8, total: EXTRA_PRINTER_TYPE.resin.unlockAt, mdls: ['fig', 'miniature'], printers: { resin: 1 },
      materialStock: { resin: 5000 }, curing: [{ id: 'miniature', w: 1, t: 10, p: 0, c: null }],
    },
    render: () => <PrinterTypes />,
  },
  filament: {
    state: { goal: 2, total: 20, fil: 0 },
    render: () => <FreeFilament />,
  },
  marketRelief: {
    state: { goal: 6, zl: 1000, mev: { id: 'dumping', offer: 15, cost: 200 }, mfx: [{ id: 'dumping', t: 60 }] },
    render: () => <Events />,
  },
  dailyRescue: {
    state: {
      goal: Math.max(3, BAL.dailyFromGoal), today: 10, dday: 10, dstreak: 1, dbest: 4,
      dord: { day: 10, n: 10, c: 1, pay: 50, done: true, rescueStreak: 4 },
    },
    render: () => <><Orders /><OrdersLinks /></>,
  },
  offline: {
    state: { offB: 500, offBT: BAL.offlineBonusClaimSeconds },
    prepare: () => { awayReport.value = { k: 'off', a: [], summary: AWAY_SUMMARY }; },
    render: () => <AwayDialog />,
  },
  patents: {
    state: { ph: 2, total: 2e12, end: true },
    render: () => <PatentBonusOffer />,
  },
};

function assertNoAdMention(text: string, lang: Lang, context: string) {
  if (lang === 'pl') {
    expect(text, context).not.toMatch(/reklam/i);
  } else {
    expect(text, context).not.toMatch(/\bads?\b/i);
  }
}

function collectPlacementNodes(container: Element, id: string): HTMLElement[] {
  const nodes = [...container.querySelectorAll<HTMLElement>(`[data-ad="${id}"]`)];
  const extras = id === 'dailyRescue'
    ? [...container.querySelectorAll<HTMLElement>('.orders-link')]
    : id === 'patents'
      ? [...container.querySelectorAll<HTMLElement>('.pat-bonus')]
      : id === 'filament' || id === 'cure'
        ? nodes.map(n => n.closest<HTMLElement>('.item.boost') ?? n)
        : [];
  return [...new Set([...nodes, ...extras])];
}

function checkPlacementAccessibilityAndVisibility(container: Element, id: string, lang: Lang, phase: string) {
  const scopes = collectPlacementNodes(container, id);
  expect(scopes.length, `${id} (${lang}, ${phase}) rendered`).toBeGreaterThan(0);

  for (const scope of scopes) {
    assertNoAdMention(scope.textContent ?? '', lang, `${id} (${lang}, ${phase}) textContent`);
    for (const attrEl of [scope, ...scope.querySelectorAll<HTMLElement>('*')]) {
      for (const attr of ['aria-label', 'aria-description', 'title'] as const) {
        const val = attrEl.getAttribute(attr);
        if (val) assertNoAdMention(val, lang, `${id} (${lang}, ${phase}) ${attr}`);
      }
    }
    const buttons = [
      ...(scope.tagName === 'BUTTON' ? [scope as HTMLButtonElement] : []),
      ...scope.querySelectorAll<HTMLButtonElement>('button'),
    ];
    for (const btn of buttons) {
      const name = computeAccessibleName(btn, { hidden: true });
      const desc = computeAccessibleDescription(btn, { hidden: true });
      expect(name.trim(), `${id} (${lang}, ${phase}) accessible name`).not.toBe('');
      assertNoAdMention(name, lang, `${id} (${lang}, ${phase}) accessible name`);
      assertNoAdMention(desc, lang, `${id} (${lang}, ${phase}) accessible description`);
    }
  }
}

describe('Supporter Pass placement wording', () => {
  it('covers every registered placement in PLACEMENTS', () => {
    expect(Object.keys(PLACEMENT_SURFACES).sort()).toEqual(PLACEMENTS.map(p => p.id).sort());
  });

  describe.each(['pl', 'en'] as const)('with the pass (%s)', lang => {
    const dict = lang === 'pl' ? pl : en;

    it.each(PLACEMENTS)('renders $id without mentioning ads when ready, gated, or pending', p => {
      prefs.value = { lang, mute: true };
      owned.value = ['supporter'];
      const surface = PLACEMENT_SURFACES[p.id];
      const base = { ...createState(), ...surface.state };
      expect(placementReady(base, p)).toBe(true);

      // 1. Ready state
      surface.prepare?.();
      game.load(structuredClone(base));
      const readyView = render(<>{surface.render()}</>);
      checkPlacementAccessibilityAndVisibility(readyView.container, p.id, lang, 'ready');
      if (surface.passSubKey) {
        expect(readyView.container.textContent).toContain(dict[surface.passSubKey]);
      }
      if (p.text) {
        const rowBtn = readyView.container.querySelector<HTMLButtonElement>(`.item[data-ad="${p.id}"] button`)!;
        expect(computeAccessibleName(rowBtn)).toBe(dict.claimBtn);
      }
      cleanup();

      // 2. Global limit gate state (for placements held by the global limit)
      if (p.limit !== false) {
        const gated = { ...base, adWin: fullWindow() };
        expect(placementGateLeft(gated, p)).toBeGreaterThan(0);
        surface.prepare?.();
        game.load(structuredClone(gated));
        const gatedView = render(<>{surface.render()}</>);
        checkPlacementAccessibilityAndVisibility(gatedView.container, p.id, lang, 'gated');
        const expectedPrefix = dict.passGate.replace('{0}', '').trim();
        const text = collectPlacementNodes(gatedView.container, p.id).map(n => n.textContent).join(' ');
        expect(text).toContain(expectedPrefix);
        cleanup();
      }

      // 3. Pending state
      adPending.value = true;
      surface.prepare?.();
      game.load(structuredClone(base));
      const pendingView = render(<>{surface.render()}</>);
      checkPlacementAccessibilityAndVisibility(pendingView.container, p.id, lang, 'pending');
      adPending.value = false;
      cleanup();
    });

    it('uses claim wording on standalone placement buttons and notification links', () => {
      prefs.value = { lang, mute: true };
      owned.value = ['supporter'];

      // RepairCard + MarketOffer
      game.load({
        ...createState(), goal: 6, auto: 3, brk: 0.3, brkC: 1, zl: 1000,
        mev: { id: 'dumping', offer: 15, cost: 200 }, mfx: [{ id: 'dumping', t: 60 }],
      });
      const events = render(<Events />);
      expect(computeAccessibleName(events.container.querySelector('button[data-ad="repair"]')!)).toBe(dict.claimBtn);
      expect(computeAccessibleName(events.container.querySelector('button[data-ad="marketRelief"]')!)).toBe(dict.mevPassShorten);
      cleanup();

      // DailyOrderRow + OrdersLinks
      game.load({ ...createState(), ...PLACEMENT_SURFACES.dailyRescue.state });
      const orders = render(<><Orders /><OrdersLinks /></>);
      expect(computeAccessibleName(orders.container.querySelector('button[data-ad="dailyRescue"]')!)).toBe(dict.dRescuePass);
      expect(orders.container.querySelector('.orders-link p')?.textContent).toBe(dict.dRescuePass);
      cleanup();

      // FreeFilament + ResinCureButton
      game.load({ ...createState(), ...PLACEMENT_SURFACES.filament.state });
      const fil = render(<FreeFilament />);
      expect(computeAccessibleName(fil.container.querySelector('button[data-ad="filament"]')!)).toBe(dict.claimBtn);
      cleanup();

      game.load({ ...createState(), ...PLACEMENT_SURFACES.cure.state });
      const cure = render(<PrinterTypes />);
      const cureBtn = cure.container.querySelector('button[data-ad="cure"]')!;
      expect(cureBtn.querySelector('small')?.textContent).toBe(dict.claimBtn);
      expect(computeAccessibleName(cureBtn)).toContain(dict.claimBtn);
      cleanup();

      // AwayDialog (money and space figurines)
      PLACEMENT_SURFACES.offline.prepare?.();
      game.load({ ...createState(), offB: 500, offBT: BAL.offlineBonusClaimSeconds });
      const away = render(<AwayDialog />);
      expect(computeAccessibleName(away.container.querySelector('button[data-ad="offline"]')!, { hidden: true }))
        .toBe(dict.offx2PassBtn.replace('{0}', money(500)));
      cleanup();

      // PatentBonusOffer
      game.load({ ...createState(), ...PLACEMENT_SURFACES.patents.state });
      const pat = render(<PatentBonusOffer />);
      const patName = computeAccessibleName(pat.container.querySelector('button[data-ad="patents"]')!);
      expect(patName).toBe(dict.patBonusPassBtn
        .replace('{0}', count('patents', patentBonus(game.s)))
        .replace('{1}', fmt(Math.round(BAL.adPatentBonus * 100))));
    });
  });

  describe.each(['pl', 'en'] as const)('without the pass (%s)', lang => {
    const dict = lang === 'pl' ? pl : en;

    it.each(PLACEMENTS)('keeps every text of $id exactly as before', p => {
      prefs.value = { lang, mute: true };
      owned.value = [];
      const surface = PLACEMENT_SURFACES[p.id];
      const base = { ...createState(), ...surface.state };

      surface.prepare?.();
      game.load(structuredClone(base));
      const { container } = render(<>{surface.render()}</>);

      if (surface.adSubKey) {
        expect(container.textContent).toContain(dict[surface.adSubKey]);
      }
      if (p.text) {
        const rowBtn = container.querySelector<HTMLButtonElement>(`.item[data-ad="${p.id}"] button`)!;
        expect(rowBtn.textContent).toBe(dict.boostBtn);
      }
      if (p.id === 'repair') {
        expect(container.querySelector('button[data-ad="repair"]')?.textContent).toBe(dict.boostBtn);
      }
      if (p.id === 'marketRelief') {
        expect(container.querySelector('button[data-ad="marketRelief"]')?.textContent).toBe(dict.mevAdShorten);
      }
      if (p.id === 'dailyRescue') {
        expect(container.querySelector('button[data-ad="dailyRescue"]')?.textContent).toBe(dict.dRescue);
        expect(container.querySelector('.orders-link p')?.textContent).toBe(dict.dRescue);
      }
      if (p.id === 'filament') {
        expect(container.querySelector('button[data-ad="filament"]')?.textContent).toBe(dict.boostBtn);
      }
      if (p.id === 'cure') {
        const btn = container.querySelector('button[data-ad="cure"]')!;
        expect(btn.querySelector('span')?.textContent).toBe(dict.ptInstantCure);
        expect(btn.querySelector('small')?.textContent).toBe(dict.boostBtn);
      }
      if (p.id === 'offline') {
        expect(container.querySelector('button[data-ad="offline"]')?.textContent)
          .toBe(dict.offx2Btn.replace('{0}', money(500)));
      }
      if (p.id === 'patents') {
        expect(container.querySelector('button[data-ad="patents"]')?.textContent)
          .toBe(dict.patBonusBtn
            .replace('{0}', count('patents', patentBonus(game.s)))
            .replace('{1}', fmt(Math.round(BAL.adPatentBonus * 100))));
      }
      cleanup();

      if (p.limit !== false) {
        surface.prepare?.();
        game.load(structuredClone({ ...base, adWin: fullWindow() }));
        const gated = render(<>{surface.render()}</>);
        const expectedPrefix = dict.adGate.replace('{0}', '').trim();
        const text = collectPlacementNodes(gated.container, p.id).map(n => n.textContent).join(' ');
        expect(text).toContain(expectedPrefix);
        cleanup();
      }
    });
  });

  describe('button size stability across label changes', () => {
    it('keeps .item > .buy placement buttons fixed-width and fixed-height via stylesheet rules', () => {
      const css = readFileSync('src/styles/31-buy-stability.css', 'utf8');
      expect(css).toMatch(/\.item\s*>\s*\.buy[\s\S]*?min-block-size:\s*max\(44px,\s*calc\(2\.05rem\s*\+\s*16px\)\)/);
      expect(css).toMatch(/\.item\s*>\s*\.buy[\s\S]*?inline-size:\s*min\(10\.5rem,\s*48%\)/);

      game.load({ ...createState(), ...PLACEMENT_SURFACES.filament.state, ...PLACEMENT_SURFACES.boost.state });
      const { container } = render(<><RewardedRow id="boost" /><FreeFilament /></>);
      for (const selector of ['.item[data-ad="boost"] > button.buy', '.item.boost > button.buy[data-ad="filament"]']) {
        const btn = container.querySelector<HTMLButtonElement>(selector)!;
        expect(btn).not.toBeNull();
        expect(btn.firstElementChild?.tagName).toBe('SPAN');
      }
    });

    it.each(['pl', 'en'] as const)('keeps standalone RewardedButton dimensions identical across ad, pass, pending and gate labels (%s)', lang => {
      prefs.value = { lang, mute: true };
      const rectSpy = vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) {
        if (this.tagName !== 'BUTTON') return new DOMRect(0, 0, 640, 120);
        const explicitW = Number.parseFloat(this.style.inlineSize);
        const minH = Number.parseFloat(this.style.minBlockSize) || 0;
        const textLen = (this.textContent ?? '').length;
        const isRescue = this.classList.contains('ord-rescue');
        const isFull = this.classList.contains('ad-x2');
        const rawW = isFull ? 280 : isRescue ? Math.min(120, 16 + textLen * 7.5) : 28 + textLen * 8.5;
        const width = Number.isFinite(explicitW) && explicitW > 0 ? explicitW : rawW;
        const lines = Math.max(1, Math.ceil((textLen * (isRescue ? 7.5 : 8.5)) / Math.max(40, width - (isRescue ? 16 : 28))));
        const height = Math.max(minH, (isRescue ? 40 : 44), lines * 20 + 12);
        return new DOMRect(0, 0, width, height);
      });

      try {
        for (const id of ['repair', 'marketRelief', 'dailyRescue', 'patents', 'offline'] as const) {
          const surface = PLACEMENT_SURFACES[id];
          const base = { ...createState(), ...surface.state };
          owned.value = [];
          adPending.value = false;
          surface.prepare?.();
          game.load(structuredClone(base));

          const { container } = render(<>{surface.render()}</>);
          const button = () => container.querySelector<HTMLButtonElement>(`button[data-ad="${id}"]`)!;
          const initialRect = button().getBoundingClientRect();
          const initialLabel = button().textContent;
          expect(initialRect.width).toBeGreaterThan(0);
          expect(initialRect.height).toBeGreaterThanOrEqual(40);

          // Switch to pass wording ("Claim" / "Odbierz", etc.)
          renderAct(() => { owned.value = ['supporter']; });
          expect(button().textContent).not.toBe(initialLabel);
          expect(button().getBoundingClientRect().width, `${id} (${lang}) pass width`).toBe(initialRect.width);
          expect(button().getBoundingClientRect().height, `${id} (${lang}) pass height`).toBe(initialRect.height);

          // Switch to pending wording
          renderAct(() => { adPending.value = true; });
          expect(button().getBoundingClientRect().width, `${id} (${lang}) pending width`).toBe(initialRect.width);
          expect(button().getBoundingClientRect().height, `${id} (${lang}) pending height`).toBe(initialRect.height);
          renderAct(() => { adPending.value = false; });

          // Switch live on the mounted button to global limit gate wording where applicable
          if (PLACEMENT[id].limit !== false) {
            renderAct(() => { ui(s => { s.adWin = fullWindow(); }); });
            expect(placementGateLeft(game.s, PLACEMENT[id])).toBeGreaterThan(0);
            expect(button().getBoundingClientRect().width, `${id} (${lang}) gated width`).toBe(initialRect.width);
            expect(button().getBoundingClientRect().height, `${id} (${lang}) gated height`).toBe(initialRect.height);
          }

          cleanup();
        }
      } finally {
        rectSpy.mockRestore();
      }
    });
  });
});
