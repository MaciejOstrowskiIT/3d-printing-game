// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { createState } from '../src/core/state';
import { importDebugJson } from '../src/ui/debug/presets';
import { debugLog, describeMenuClick, diagnosticsJson, fps, logTime, overlayLines, recordDebugChange, saveBytes } from '../src/ui/debug/qa';

const env = { build: 'b1', mode: 'test', viewport: '390x844 @3x', userAgent: 'UA', language: 'pl-PL', at: '2026-12-14T00:00:00.000Z' };

describe('debug QA tools', () => {
  it('copies diagnostics that the preset import (#558) accepts as is', () => {
    const s = { ...createState(), zl: 4321, goal: 3 };
    const json = diagnosticsJson(s, env);
    expect(JSON.parse(json).diagnostics).toEqual(env);
    const loaded = importDebugJson(json);
    expect(loaded.zl).toBe(4321);
    expect(loaded.goal).toBe(3);
    expect('diagnostics' in loaded).toBe(false);
  });

  it('describes a menu click as section › button, with the picked value', () => {
    document.body.innerHTML = `
      <section aria-label="Unlocks"><div><select><option value="slicer" selected>slicer</option></select><button>Unlock</button></div></section>
      <section aria-label="QA tools" data-debug-log-skip><button>Copy diagnostics</button></section>`;
    const [unlock, copy] = [...document.querySelectorAll('button')];
    expect(describeMenuClick(unlock)).toBe('Unlocks › Unlock (slicer)');
    expect(describeMenuClick(copy)).toBeNull();
    expect(describeMenuClick(document.body)).toBeNull();
  });

  it('keeps the last 50 log entries in order', () => {
    debugLog.value = [];
    for (let i = 0; i < 60; i++) recordDebugChange(`change ${i}`, i);
    expect(debugLog.value).toHaveLength(50);
    expect(debugLog.value[0].what).toBe('change 10');
    expect(debugLog.value.at(-1)!.what).toBe('change 59');
  });

  it('counts frames of the last second and measures the save in bytes', () => {
    expect(fps([0, 100, 600, 1001, 1500, 2000], 2000)).toBe(3);
    expect(saveBytes('zł')).toBe(3);
  });

  it('formats the overlay lines and log times', () => {
    const lines = overlayLines({ fps: 59, frame: 20.4, tick: 0.123, speed: 5, shifts: 0, save: 2048, blocked: true, goal: 4, phase: 1 });
    expect(lines).toEqual([
      'FPS 59 · worst frame 20 ms', 'tick 0.12 ms · speed ×5', 'layout shifts 0',
      'save 2.0 KB · saving blocked by debug', 'goal 4 · phase 1',
    ]);
    expect(logTime(Date.UTC(2026, 11, 14, 9, 5, 7))).toBe('09:05:07');
  });
});
