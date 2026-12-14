import { useRef, useState } from 'preact/hooks';
import { GOALS } from '../../content/goals';
import styles from '../../styles/13-debug-menu.css?inline';
import { GIFTS, TEXT, jumpToGoal, unlockResearch } from '../debugMenu';
import { debugChangesSaved, debugEdit, debugStep, dialog, useS } from '../store';
import { useModalDialog } from './common';
import { Inspector } from './debug/Inspector';
import { Presets } from './debug/Presets';
import { QaOverlay, QaTools } from './debug/QaTools';
import { TimeControls } from './debug/TimeControls';
import { Triggers } from './debug/Triggers';
import { Unlocks } from './debug/Unlocks';

const SKIPS: [string, number][] = [['+1 min', 60], ['+10 min', 600], ['+1 h', 3600]];
const close = () => { dialog.value = null; };

/** Developer tool, opened by the ALPHA badge when the link has `?debug`. English only. On the live game nothing it
 *  does is saved (a reload brings back the real save); on staging the changes are saved to the staging slot. */
export function DebugMenu() {
  const open = dialog.value === 'debug';
  const ref = useRef<HTMLDialogElement>(null);
  useModalDialog(ref, open);
  return (
    <>
      <style>{styles}</style>
      <dialog ref={ref} class="modal debug-menu" aria-labelledby="debug-title" onCancel={e => { e.preventDefault(); close(); }}
        onClick={e => { if (e.target === e.currentTarget) close(); }}>
        {open && <DebugBody />}
      </dialog>
      <QaOverlay />
    </>
  );
}

function DebugBody() {
  const goal = useS(s => s.goal);
  const [pick, setPick] = useState(goal);
  return (
    <div class="modal-box">
      <div class="ch"><h2 id="debug-title">{TEXT.title}</h2><button autofocus class="x" onClick={close} aria-label={TEXT.close}>×</button></div>
      <p class="hint">{debugChangesSaved ? TEXT.noteStaging : TEXT.note}</p>
      <h3>{TEXT.goal}</h3>
      <div class="debug-row">
        <select aria-label={TEXT.goal} value={pick} onChange={e => setPick(+e.currentTarget.value)}>
          {GOALS.map((g, i) => <option key={i} value={i}>{i}. {g.t[1]}</option>)}
          <option value={GOALS.length}>{GOALS.length}. {TEXT.allDone}</option>
        </select>
        <button class="pbtn" onClick={() => debugEdit(s => jumpToGoal(s, pick))}>{TEXT.jump}</button>
      </div>
      <p class="hint">{TEXT.now(goal)}</p>
      <h3>{TEXT.research}</h3>
      <div class="debug-row">
        <button class="pbtn" onClick={() => debugEdit(s => unlockResearch(s, false))}>{TEXT.earth}</button>
        <button class="pbtn" onClick={() => debugEdit(s => unlockResearch(s, true))}>{TEXT.space}</button>
      </div>
      <h3>{TEXT.resources}</h3>
      <div class="debug-row">
        {GIFTS.map(g => <button key={g.id} class="pbtn" onClick={() => debugEdit(g.give)}>{g.label}</button>)}
      </div>
      <h3>{TEXT.time}</h3>
      <div class="debug-row">
        {SKIPS.map(([label, seconds]) => <button key={seconds} class="pbtn" onClick={() => debugStep(seconds)}>{label}</button>)}
      </div>
      {/* Debug menu v2 (#557): one section per file in ./debug, each owned by its own issue. */}
      <Presets />
      <Triggers />
      <TimeControls />
      <Inspector />
      <Unlocks />
      <QaTools />
    </div>
  );
}
