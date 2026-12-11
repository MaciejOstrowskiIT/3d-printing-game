import { expect, test } from '@playwright/test';
import { createGame } from '../../src/core/game';
import { serialize } from '../../src/core/save';

test('creates and serializes game state in Node', () => {
  const game = createGame();
  expect(JSON.parse(serialize(game.s, 123))).toMatchObject({ v: game.s.v, ts: 123 });
});
