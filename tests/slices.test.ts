import { describe, expect, it } from 'vitest';
import { SYSTEMS } from '../src/core/game';
import { sliceDefaults, sliceSystems, validSlices } from '../src/core/slices';
import { createState } from '../src/core/state';
import { loanSystem } from '../src/systems/loan';
import { statsSystem } from '../src/systems/stats';

describe('feature slices', () => {
  it('put their defaults into every new state, as fresh objects', () => {
    const s = createState();
    expect(s).toMatchObject({ loan: 0, loanTaken: 0, spaceAt: -1 });
    expect(s.madeBy).toEqual({});
    expect(createState().history).not.toBe(s.history);
    // Other slices may add their own keys: only check that these are there.
    expect(Object.keys(sliceDefaults())).toEqual(expect.arrayContaining(['filUsed', 'history', 'loan', 'loanTaken', 'madeBy', 'spaceAt']));
  });

  it('run after the core systems, in file-name order', () => {
    expect(sliceSystems.indexOf(loanSystem)).toBeGreaterThanOrEqual(0);
    expect(sliceSystems.indexOf(loanSystem)).toBeLessThan(sliceSystems.indexOf(statsSystem));
    expect(SYSTEMS.slice(-sliceSystems.length)).toEqual(sliceSystems);
  });

  it('validate the saved state', () => {
    expect(validSlices(createState())).toBe(true);
    expect(validSlices({ ...createState(), loan: 5 })).toBe(false); // owed without a loan taken
    expect(validSlices({ ...createState(), spaceAt: -2 })).toBe(false);
  });
});
