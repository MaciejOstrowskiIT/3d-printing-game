import { signal } from '@preact/signals';
import type { GameState } from '../../core/state';

/** Debug menu v2 (#563): QA overlay switch, debug log and diagnostics. */

export const OVERLAY_KEY = 'debug-qa-overlay';
export const qaOverlayOn = signal(false);

export interface DebugLogEntry { at: number; what: string }
const LOG_LIMIT = 50;
export const debugLog = signal<DebugLogEntry[]>([]);

export function recordDebugChange(what: string, at = Date.now()) {
  debugLog.value = [...debugLog.value, { at, what }].slice(-LOG_LIMIT);
}

/** "Section › Button": what a click in the debug menu changed, from the section's label and the button text. */
export function describeMenuClick(target: Element): string | null {
  const button = target.closest('button');
  if (!button || button.closest('[data-debug-log-skip]')) return null;
  const label = (button.getAttribute('aria-label') || button.textContent || '').trim();
  if (!label) return null;
  const section = button.closest('section[aria-label]')?.getAttribute('aria-label');
  const value = button.parentElement?.querySelector('select')?.value;
  return [section, label].filter(Boolean).join(' › ') + (value ? ` (${value})` : '');
}

export interface DiagnosticsEnv {
  build: string;
  mode: string;
  viewport: string;
  userAgent: string;
  language: string;
  at: string;
}

/** One JSON block for a bug report: the diagnostics, then the state fields, so the preset import (#558) loads it
 *  as is (loading keeps only known state fields). */
export function diagnosticsJson(s: GameState, env: DiagnosticsEnv): string {
  return JSON.stringify({ diagnostics: env, ...s }, null, 2);
}

export const saveBytes = (json: string) => new TextEncoder().encode(json).length;

/** Frames per second from frame timestamps (ms) of the last second. */
export function fps(frames: number[], now: number): number {
  return frames.filter(t => now - t <= 1000).length;
}

export interface Readout {
  fps: number; frame: number; tick: number; speed: number; shifts: number; save: number; blocked: boolean; goal: number; phase: number;
}

/** The overlay's lines (English, developer tool). */
export function overlayLines(r: Readout): string[] {
  return [
    `FPS ${r.fps} · worst frame ${Math.round(r.frame)} ms`,
    `tick ${r.tick.toFixed(2)} ms · speed ×${r.speed}`,
    `layout shifts ${r.shifts}`,
    `save ${(r.save / 1024).toFixed(1)} KB · ${r.blocked ? 'saving blocked by debug' : 'saving on'}`,
    `goal ${r.goal} · phase ${r.phase}`,
  ];
}

/** Log time as HH:MM:SS (UTC), the same for every tester. */
export const logTime = (at: number) => new Date(at).toISOString().slice(11, 19);
