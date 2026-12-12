import { describe, it, expect } from 'vitest';
import { newGame, tick, sellAll } from '../src/game';

describe('game', () => {
  it('prints a widget after 5 seconds', () => {
    let s = newGame();
    for (let i = 0; i < 50; i++) s = tick(s, 0.1);
    expect(s.widgets).toBe(1);
  });
  it('sells widgets', () => {
    expect(sellAll({ ...newGame(), widgets: 3 }).money).toBe(112);
  });
});
