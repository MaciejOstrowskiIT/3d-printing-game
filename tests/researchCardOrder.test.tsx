// @vitest-environment jsdom
import { waitFor } from '@testing-library/preact';
import { beforeAll, describe, expect, it } from 'vitest';
import { createState, type GameState } from '../src/core/state';
import { debugEdit, loadDebugState } from '../src/ui/store';
import { renderHealthyApp, setupAppRenderTests } from './uiHarness';

setupAppRenderTests();
beforeAll(() => { window.scrollTo = () => {}; }); // jsdom has no scrolling

const shop = (over: Partial<GameState> = {}): GameState => ({ ...createState(), goal: 2, total: 200, zl: 500, fil: 1000, manualWork: 1, ...over });
/** The Research and Materials cards in the order they appear. */
const order = (c: Element) => [...c.querySelectorAll('.workshop-stack > :is(.rprev, .materials)')].map(e => e.classList.contains('rprev') ? 'research' : 'materials');

describe('Research card in the Workshop', () => {
  it('is above Materials when it was already unlocked', () => {
    expect(order(renderHealthyApp(shop({ rep: 1 }), 'en'))).toEqual(['research', 'materials']);
  });

  it('appears below Materials when it unlocks during play, and above them the next time the Workshop opens (#575)', async () => {
    const c = renderHealthyApp(shop(), 'en');
    expect(order(c)).toEqual(['materials']);
    debugEdit(s => { s.rep = 1; });
    await waitFor(() => expect(order(c)).toEqual(['materials', 'research']));
    debugEdit(s => { s.tab = 'r'; });
    await waitFor(() => expect(c.querySelector('.workshop-layout')).toBeNull());
    debugEdit(s => { s.tab = 'w'; });
    await waitFor(() => expect(order(c)).toEqual(['research', 'materials']));
  });

  it('treats a loaded save as a new visit, and an unlock after the load as play', async () => {
    const c = renderHealthyApp(shop(), 'en');
    loadDebugState(shop({ rep: 1 }));
    await waitFor(() => expect(order(c)).toEqual(['research', 'materials']));
    loadDebugState(shop());
    await waitFor(() => expect(order(c)).toEqual(['materials']));
    loadDebugState(shop()); // nothing visible changes
    await new Promise(r => setTimeout(r, 20)); // let it render, as it does before the next tick
    debugEdit(s => { s.rep = 1; });
    await waitFor(() => expect(order(c)).toEqual(['materials', 'research']));
  });
});
