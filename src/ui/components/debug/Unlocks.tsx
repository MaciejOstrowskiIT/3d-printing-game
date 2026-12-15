import { useState } from 'preact/hooks';
import { ACHIEVEMENTS } from '../../../content/achievements';
import { MATERIAL, MATERIALS } from '../../../content/materials';
import { MODEL, MODELS } from '../../../content/models';
import { EXTRA_PRINTER_TYPES, isFdm } from '../../../content/printerTypes';
import { TREE } from '../../../content/tree';
import { canPrestige } from '../../../core/prestige';
import type { GameState } from '../../../core/state';
import { CommandError } from '../../debug/commands';
import {
  addPrinters, clearAchievements, goToSpace, grantAchievement, hireTech, hireTechReason, lockNode,
  materialUnlockReason, ownDesign, prepareEnding, removeDesign, removeDesignReason, setMaterialStock,
  switchMaterial, unlockNode, type UnlockResult,
} from '../../debug/unlocks';
import { act, debugEdit, debugStep, game, useS } from '../../store';
import { Card, Command } from './Command';

const COPY = {
  research: 'Research',
  researchNode: 'Research node',
  products: 'Products',
  design: 'Design',
  activeProduct: 'Active product:',
  printersStaff: 'Printers & staff',
  printerType: 'Printer type',
  printersToAdd: 'Printers to add',
  materials: 'Materials',
  material: 'Material',
  stockInGrams: 'Stock in grams',
  grams: 'g',
  activeMaterial: 'Active material:',
  achievements: 'Achievements',
  achievement: 'Achievement',
  gameMilestones: 'Game milestones',
  phase: 'Phase',
};

const research = { view: 'unlocks', category: 'Research', field: 'debug-research-node' } as const;
const products = { view: 'unlocks', category: 'Products', field: 'debug-product' } as const;
const equipment = { view: 'unlocks', category: 'Printers & staff' } as const;
const materials = { view: 'unlocks', category: 'Materials' } as const;
const achievements = { view: 'unlocks', category: 'Achievements' } as const;
const milestones = { view: 'unlocks', category: 'Milestones' } as const;
const noPrestige = 'A new production line needs the space phase and at least 1 patent.';

export function Unlocks() {
  const [node, setNode] = useState(TREE[0].id);
  const [design, setDesign] = useState(MODELS[1]?.id ?? MODELS[0].id);
  const [type, setType] = useState(EXTRA_PRINTER_TYPES[0]?.id ?? '');
  const [count, setCount] = useState('1');
  const [material, setMaterial] = useState(MATERIALS[0].id);
  const [grams, setGrams] = useState('1000');
  const [achievement, setAchievement] = useState(ACHIEVEMENTS[0].id);
  const [status, setStatus] = useState('');
  const [error, setError] = useState('');
  // Read the state at selection time as well as after each engine update.
  useS(s => ({
    done: s.done.join(','), models: s.mdls.join(','), active: s.mdl, inventory: s.total, material: s.materialId,
    techs: s.techs.join(','), fleet: Object.entries(s.fleet), phase: s.ph, end: s.end, prestige: canPrestige(s),
    achievements: s.ach.join(','),
  }));
  const state = game.s;
  const researched = state.done.includes(node);
  const owned = state.mdls.includes(design);
  const space = state.ph === 2;
  const materialReason = materialUnlockReason(state, material) ?? undefined;
  const printerCount = Number(count);
  const stock = Number(grams);

  const run = (action: () => UnlockResult) => {
    const refusal = action();
    setStatus(refusal ? '' : 'Done.');
    setError(refusal ?? '');
    if (refusal) throw new CommandError('The game refused the action.', refusal);
  };
  const edit = (change: (s: GameState) => UnlockResult) => run(() => debugEdit(change));
  const gameAction = (action: 'prestige' | `mdl:${string}`, refusal: string) => run(() => {
    debugEdit(() => undefined);
    return act(action) ? null : refusal;
  });

  return <div class="debug-cols">
    <div class="debug-stack">
      <Card title={COPY.research} meta={researched ? 'Researched' : 'Locked'}>
        <div class="debug-row">
          <select id="debug-research-node" aria-label={COPY.researchNode} value={node} onChange={e => setNode(e.currentTarget.value)}>
            {TREE.map(n => <option key={n.id} value={n.id}>{n.id} · {n.n[1]}</option>)}
          </select>
          <span hidden={researched}><Command {...research} id="unlocks.research.unlock" label="Unlock" primary
            unavailableReason={researched ? 'This node is already researched.' : undefined} execute={() => edit(s => unlockNode(s, node))} /></span>
          <span hidden={!researched}><Command {...research} id="unlocks.research.lock" label="Lock"
            unavailableReason={researched ? undefined : 'This node is locked.'} execute={() => edit(s => lockNode(s, node))} /></span>
        </div>
      </Card>
      <Card title={COPY.products} meta={owned ? 'Owned' : 'Locked'}>
        <div class="debug-row">
          <select id="debug-product" aria-label={COPY.design} value={design} onChange={e => setDesign(e.currentTarget.value)}>
            {MODELS.map(m => <option key={m.id} value={m.id}>{m.name[1]}</option>)}
          </select>
          <span hidden={owned}><Command {...products} id="unlocks.product.own" label="Own"
            unavailableReason={owned ? 'This design is already owned.' : undefined} execute={() => edit(s => ownDesign(s, design))} /></span>
          <span hidden={!owned}><Command {...products} id="unlocks.product.remove" label="Remove"
            unavailableReason={removeDesignReason(state, design) ?? undefined} execute={() => edit(s => removeDesign(s, design))} /></span>
          <Command {...products} id="unlocks.product.select" label="Select" primary
            unavailableReason={!owned ? 'Own this design first.' : state.mdl === design ? 'Already selected.'
              : space || !isFdm(MODEL[design]) ? 'Requires an FDM design in the Earth phase.' : undefined}
            execute={() => gameAction(`mdl:${design}`, 'Own an FDM design in the Earth phase first.')} />
        </div>
        <p class="debug-hint">{COPY.activeProduct} {MODEL[state.mdl]?.name[1] ?? state.mdl}</p>
      </Card>
      {EXTRA_PRINTER_TYPES.length > 0 && <Card title={COPY.printersStaff}>
        <div class="debug-row">
          <select id="debug-printer-type" aria-label={COPY.printerType} value={type} onChange={e => setType(e.currentTarget.value)}>
            {EXTRA_PRINTER_TYPES.map(t => <option key={t.id} value={t.id}>{t.name[1]}</option>)}
          </select>
          <input type="number" min="1" step="1" aria-label={COPY.printersToAdd} value={count} onInput={e => setCount(e.currentTarget.value)} />
          <Command {...equipment} id="unlocks.printers.add" label="Add printers" primary field="debug-printer-type"
            unavailableReason={Number.isSafeInteger(printerCount) && printerCount >= 1 ? undefined : 'Enter a whole number of printers, 1 or more.'}
            execute={() => edit(s => addPrinters(s, type, printerCount))} />
        </div>
        <Command {...equipment} id="unlocks.technician" label="Hire technician" field="debug-printer-type"
          unavailableReason={hireTechReason(state, type) ?? undefined} execute={() => edit(s => hireTech(s, type))} />
      </Card>}
    </div>
    <div class="debug-stack">
      <Card title={COPY.materials} meta={materialReason ? 'Locked' : 'Unlocked'}>
        <div class="debug-row">
          <select id="debug-material" aria-label={COPY.material} value={material} onChange={e => setMaterial(e.currentTarget.value)}>
            {MATERIALS.map(m => <option key={m.id} value={m.id}>{m.name[1]}</option>)}
          </select>
          <input type="number" min="0" step="any" aria-label={COPY.stockInGrams} value={grams} onInput={e => setGrams(e.currentTarget.value)} />
          <span class="debug-hint">{COPY.grams}</span>
          <Command {...materials} id="unlocks.material.stock" label="Set stock" field="debug-material"
            unavailableReason={materialReason ?? (Number.isFinite(stock) && stock >= 0 ? undefined : 'Enter 0 or more grams.')}
            execute={() => edit(s => setMaterialStock(s, material, stock))} />
        </div>
        <Command {...materials} id="unlocks.material.active" label="Make active" primary field="debug-material"
          unavailableReason={materialReason ?? (state.materialId === material ? 'Already active.' : undefined)}
          execute={() => edit(s => switchMaterial(s, material))} />
        <p class="debug-hint">{COPY.activeMaterial} {MATERIAL[state.materialId]?.name[1] ?? state.materialId}</p>
      </Card>
      <Card title={COPY.achievements} meta={state.ach.includes(achievement) ? 'Unlocked' : 'Locked'}>
        <div class="debug-row">
          <select id="debug-achievement" aria-label={COPY.achievement} value={achievement} onChange={e => setAchievement(e.currentTarget.value)}>
            {ACHIEVEMENTS.map(a => <option key={a.id} value={a.id}>{a.n[1]}</option>)}
          </select>
          <Command {...achievements} id="unlocks.achievement.grant" label="Grant" primary field="debug-achievement"
            unavailableReason={state.ach.includes(achievement) ? 'Already unlocked.' : undefined}
            execute={() => edit(s => grantAchievement(s, achievement))} />
          <Command {...achievements} id="unlocks.achievements.clear" label="Clear all" keywords="clear achievements"
            risk="destructive" confirmation="Clear all earned achievements from this game state." execute={() => edit(clearAchievements)} />
        </div>
      </Card>
      <Card title={COPY.gameMilestones}>
        <div class="debug-row" role="group" aria-label={COPY.phase}>
          <Command {...milestones} id="unlocks.space" label="Go to space" primary
            unavailableReason={space ? 'Already in space.' : undefined} execute={() => edit(goToSpace)} />
          <Command {...milestones} id="unlocks.ending" label="Go to the ending" risk="destructive" confirmation="Use up the belt’s remaining matter and end this run."
            unavailableReason={!space ? 'Go to space first.' : state.end ? 'The game has already ended.' : undefined}
            execute={() => { edit(prepareEnding); debugStep(0.25); }} />
          <Command {...milestones} id="unlocks.prestige" label="New production line" risk="destructive" keywords="prestige" confirmation="Restart progression with a new production line."
            unavailableReason={canPrestige(state) ? undefined : noPrestige} execute={() => gameAction('prestige', noPrestige)} />
        </div>
      </Card>
      {status && <p class="debug-hint" role="status">{status}</p>}
      {error && <p class="debug-error" role="alert">{error}</p>}
    </div>
  </div>;
}
