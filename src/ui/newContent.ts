import { effect, signal } from '@preact/signals';
import { MATERIALS } from '../content/materials';
import { TREE } from '../content/tree';
import type { GameState } from '../core/state';
import { nodeShown, nodeStatus, researchUnlocked } from '../systems/research';
import { game, screen, ver } from './store';

export const newContent = signal<{ materials: string[]; research: boolean; achievements: boolean }>({
  materials: [], research: false, achievements: false,
});

let seenMaterials = new Set<string>();

export function markMaterialSeen(id: string) {
  const current = newContent.peek();
  if (current.materials.includes(id)) {
    seenMaterials.add(id);
    newContent.value = { ...current, materials: current.materials.filter(material => material !== id) };
  }
}

/** Track unseen unlocks within this UI session. An opened save supplies the initial, already known content. */
export function monitorNewContent() {
  let state: GameState | undefined;
  let seenResearch = new Set<string>();
  let seenAchievements = new Set<string>();
  return effect(() => {
    void ver.value;
    const playing = screen.value === 'game';
    const s = game.s;
    const materials = s.ph === 1 ? MATERIALS.filter(material => s.total >= material.unlockAt).map(material => material.id) : [];
    const ready = researchUnlocked(s) ? TREE.filter(node => nodeShown(s, node) && nodeStatus(s, node) === 'ready').map(node => node.id) : [];
    if (state !== s) {
      state = s;
      seenMaterials = new Set(materials);
      seenResearch = new Set(ready);
      seenAchievements = new Set(s.ach);
    }
    if (playing && s.tab === 'r') for (const id of ready) seenResearch.add(id);
    if (playing && s.tab === 'a') for (const id of s.ach) seenAchievements.add(id);

    const next = {
      materials: materials.filter(id => !seenMaterials.has(id)),
      research: ready.some(id => !seenResearch.has(id)),
      achievements: s.ach.some(id => !seenAchievements.has(id)),
    };
    const current = newContent.peek();
    if (current.research !== next.research || current.achievements !== next.achievements ||
        current.materials.join(',') !== next.materials.join(',')) newContent.value = next;
  });
}
