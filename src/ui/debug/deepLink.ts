import { GOALS } from '../../content/goals';
import type { DebugSpeed } from '../store';
import type { PresetId } from './presets';

/** Debug menu v2 (#564): deep links such as `?debug&preset=factory&goal=12&speed=5`, applied once on load. */

export const PRESET_IDS: readonly PresetId[] = [
  'garage', 'workshop', 'research', 'factory', 'space', 'mid-space', 'after-prestige', 'v8', 'fresh',
];
const SPEEDS: readonly DebugSpeed[] = [0, 1, 5, 20];

export interface DeepLink { preset?: PresetId; goal?: number; speed?: DebugSpeed }

/** The deep-link parameters of a query string, or null without `debug`. Unknown or invalid values are dropped. */
export function parseDeepLink(search: string): DeepLink | null {
  const q = new URLSearchParams(search);
  if (!q.has('debug')) return null;
  const link: DeepLink = {};
  const preset = q.get('preset');
  if (preset && (PRESET_IDS as readonly string[]).includes(preset)) link.preset = preset as PresetId;
  const goal = q.get('goal');
  if (goal !== null && /^\d+$/.test(goal) && Number(goal) <= GOALS.length) link.goal = Number(goal);
  const speed = q.get('speed');
  if (speed !== null && (SPEEDS as readonly number[]).includes(Number(speed)) && /^\d+$/.test(speed)) link.speed = Number(speed) as DebugSpeed;
  return link;
}

export const hasDeepLink = (link: DeepLink | null): link is DeepLink =>
  !!link && (link.preset !== undefined || link.goal !== undefined || link.speed !== undefined);

/** Search over the menu's actions: every word of the query appears in the action's text (case and accents ignored). */
export function matchesQuery(text: string, query: string): boolean {
  // NFD splits most accents off; Polish ł has none to split.
  const fold = (v: string) => v.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/ł/g, 'l');
  const hay = fold(text);
  return fold(query).split(/\s+/).filter(Boolean).every(word => hay.includes(word));
}
