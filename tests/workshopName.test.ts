import { describe, expect, it } from 'vitest';
import { createGame } from '../src/core/game';
import { exportSave, importSave, migrate } from '../src/core/save';
import { createState } from '../src/core/state';
import { WORKSHOP_NAME_MAX } from '../src/core/workshopName';
import { runSummary } from '../src/systems/runSummary';
import { setPrefs } from '../src/ui/i18n';
import { shareText } from '../src/ui/runShare';

describe('workshop name', () => {
  it('defaults old saves to the unnamed workshop and round-trips literal text', () => {
    expect(migrate({ v: 7 }).workshopName).toBe('');
    const game = createGame();
    expect(game.act('rename-workshop:  <PLA & $&>: Łódź  ')).toBe(true);
    expect(importSave(exportSave(game.s))?.workshopName).toBe('<PLA & $&>: Łódź');
    expect(game.act('rename-workshop:   ')).toBe(true);
    expect(game.s.workshopName).toBe('');
  });

  it('limits pasted text to whole code points and removes line breaks and direction controls', () => {
    const game = createGame();
    const emoji = '🧵'.repeat(WORKSHOP_NAME_MAX);
    game.act(`rename-workshop:${emoji}X`);
    expect(game.s.workshopName).toBe(emoji);
    game.act('rename-workshop:  A\nB\u2028C\u202E  ');
    expect(game.s.workshopName).toBe('A B C');
  });

  it('rejects malformed names in imported saves', () => {
    for (const workshopName of [24, {}, null, 'X'.repeat(WORKSHOP_NAME_MAX + 1), ' untrimmed ', 'A\nB']) {
      expect(importSave(JSON.stringify({ ...createState(), workshopName }))).toBeNull();
    }
  });

  it('keeps the name on a new production line and includes it literally in both summaries', () => {
    const game = createGame({ state: { ...createState(), ph: 2, total: 1e9, workshopName: '<PLA & $&>' } });
    expect(game.act('prestige')).toBe(true);
    expect(game.s.workshopName).toBe('<PLA & $&>');
    setPrefs({ lang: 'en' });
    expect(shareText(runSummary(game.s))).toContain('Workshop name: <PLA & $&>');
    setPrefs({ lang: 'pl' });
    expect(shareText(runSummary(game.s))).toContain('Nazwa warsztatu: <PLA & $&>');
  });
});
