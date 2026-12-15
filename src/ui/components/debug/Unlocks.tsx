import { useState } from 'preact/hooks';
import { ACHIEVEMENTS } from '../../../content/achievements';
import { MATERIALS } from '../../../content/materials';
import { MODELS } from '../../../content/models';
import { EXTRA_PRINTER_TYPES } from '../../../content/printerTypes';
import { TREE } from '../../../content/tree';
import { canPrestige } from '../../../core/prestige';
import type { GameState } from '../../../core/state';
import {
  addPrinters, clearAchievements, goToSpace, grantAchievement, hireTech, lockNode, ownDesign, prepareEnding,
  removeDesign, setMaterialStock, switchMaterial, unlockNode, type UnlockResult,
} from '../../debug/unlocks';
import { act, debugEdit, debugStep, useS } from '../../store';
import styles from './Unlocks.css?inline';

/** Debug menu v2 (#557): single unlocks: research nodes, models, printer types, achievements, prestige (#562).
 *  Section texts stay in this file (English only, developer tool behind `?debug`). */
const TEXT = {
  title: 'Unlocks',
  research: 'Research node',
  unlock: 'Unlock',
  lock: 'Lock',
  design: 'Design',
  own: 'Own',
  remove: 'Remove',
  select: 'Select',
  printerType: 'Printer type',
  printerCount: 'Printers to add',
  addPrinters: 'Add printers',
  hire: 'Hire technician',
  material: 'Material',
  grams: 'Stock in grams',
  setStock: 'Set stock',
  switchMaterial: 'Make active',
  achievement: 'Achievement',
  grant: 'Grant',
  clearAll: 'Clear all',
  phase: 'Phase',
  space: 'Go to space',
  ending: 'Go to the ending',
  prestige: 'New production line',
  noPrestige: 'A new production line needs the space phase and at least 1 patent.',
  done: 'Done.',
};

const en = (pair: readonly [string, string]) => pair[1];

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
  const view = useS(s => ({
    researched: s.done.includes(node),
    owned: s.mdls.includes(design),
    selected: s.mdl === design,
    space: s.ph === 2,
    end: s.end,
    prestige: canPrestige(s),
  }));

  const run = (change: (s: GameState) => UnlockResult, after?: () => void) => {
    const refusal = debugEdit(change);
    if (refusal) { setStatus(''); setError(refusal); return; }
    after?.();
    setError('');
    setStatus(TEXT.done);
  };

  const prestige = () => {
    // The real action replaces the state, so it cannot run inside debugEdit; mark the session first.
    debugEdit(() => undefined);
    if (act('prestige')) { setError(''); setStatus(TEXT.done); } else { setStatus(''); setError(TEXT.noPrestige); }
  };

  const selectDesign = () => {
    debugEdit(() => undefined);
    if (act(`mdl:${design}`)) { setError(''); setStatus(TEXT.done); } else { setStatus(''); setError(`Cannot select ${design}: own it first (FDM designs only, Earth phase).`); }
  };

  return (
    <section class="debug-unlocks" aria-label={TEXT.title}>
      <style>{styles}</style>
      <h3>{TEXT.title}</h3>
      <div class="debug-row">
        <select aria-label={TEXT.research} value={node} onChange={e => setNode(e.currentTarget.value)}>
          {TREE.map(n => <option key={n.id} value={n.id}>{`${n.id} · ${en(n.n)}`}</option>)}
        </select>
        {view.researched
          ? <button type="button" class="pbtn" onClick={() => run(s => lockNode(s, node))}>{TEXT.lock}</button>
          : <button type="button" class="pbtn" onClick={() => run(s => unlockNode(s, node))}>{TEXT.unlock}</button>}
      </div>
      <div class="debug-row">
        <select aria-label={TEXT.design} value={design} onChange={e => setDesign(e.currentTarget.value)}>
          {MODELS.map(m => <option key={m.id} value={m.id}>{en(m.name)}</option>)}
        </select>
        {view.owned
          ? <button type="button" class="pbtn" onClick={() => run(s => removeDesign(s, design))}>{TEXT.remove}</button>
          : <button type="button" class="pbtn" onClick={() => run(s => ownDesign(s, design))}>{TEXT.own}</button>}
        <button type="button" class="pbtn" disabled={!view.owned || view.selected} onClick={selectDesign}>{TEXT.select}</button>
      </div>
      {EXTRA_PRINTER_TYPES.length > 0 && (
        <div class="debug-row">
          <select aria-label={TEXT.printerType} value={type} onChange={e => setType(e.currentTarget.value)}>
            {EXTRA_PRINTER_TYPES.map(t => <option key={t.id} value={t.id}>{en(t.name)}</option>)}
          </select>
          <input type="number" min="1" step="1" aria-label={TEXT.printerCount} value={count} onInput={e => setCount(e.currentTarget.value)} />
          <button type="button" class="pbtn" onClick={() => run(s => addPrinters(s, type, Number(count)))}>{TEXT.addPrinters}</button>
          <button type="button" class="pbtn" onClick={() => run(s => hireTech(s, type))}>{TEXT.hire}</button>
        </div>
      )}
      <div class="debug-row">
        <select aria-label={TEXT.material} value={material} onChange={e => setMaterial(e.currentTarget.value)}>
          {MATERIALS.map(m => <option key={m.id} value={m.id}>{en(m.name)}</option>)}
        </select>
        <input type="number" min="0" step="any" aria-label={TEXT.grams} value={grams} onInput={e => setGrams(e.currentTarget.value)} />
        <button type="button" class="pbtn" onClick={() => run(s => setMaterialStock(s, material, Number(grams)))}>{TEXT.setStock}</button>
        <button type="button" class="pbtn" onClick={() => run(s => switchMaterial(s, material))}>{TEXT.switchMaterial}</button>
      </div>
      <div class="debug-row">
        <select aria-label={TEXT.achievement} value={achievement} onChange={e => setAchievement(e.currentTarget.value)}>
          {ACHIEVEMENTS.map(a => <option key={a.id} value={a.id}>{en(a.n)}</option>)}
        </select>
        <button type="button" class="pbtn" onClick={() => run(s => grantAchievement(s, achievement))}>{TEXT.grant}</button>
        <button type="button" class="pbtn" onClick={() => run(clearAchievements)}>{TEXT.clearAll}</button>
      </div>
      <div class="debug-row" role="group" aria-label={TEXT.phase}>
        <button type="button" class="pbtn" disabled={view.space} onClick={() => run(goToSpace)}>{TEXT.space}</button>
        <button type="button" class="pbtn" disabled={!view.space || view.end}
          onClick={() => run(prepareEnding, () => debugStep(0.25))}>{TEXT.ending}</button>
        <button type="button" class="pbtn" disabled={!view.prestige} onClick={prestige}>{TEXT.prestige}</button>
      </div>
      {status && <p class="hint" role="status">{status}</p>}
      {error && <p role="alert">{error}</p>}
    </section>
  );
}
