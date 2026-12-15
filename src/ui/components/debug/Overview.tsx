import { useContext, useState } from 'preact/hooks';
import { GOALS } from '../../../content/goals';
import { GIFTS, jumpToGoal, unlockResearch } from '../../debugMenu';
import { debugSpeed, debugChangesSaved, debugEdit, debugStep, useS } from '../../store';
import { Card, Command, CommandContext } from './Command';
import { Playback, TimerReadout } from './TimeControls';

const COPY = {
  gameProgression: 'Game progression',
  currentGoal: 'Current goal',
  phase: 'phase',
  goalsCompleted: 'Goals completed',
  goal: 'Goal',
  allDone: 'All done',
  research: 'Research',
  researchHint: 'Unlock progression milestones for testing.',
  quickTimeControls: 'Quick time controls',
  quickResources: 'Quick resources',
  sessionControls: 'Session controls',
  playback: 'Playback',
  saveState: 'Save state',
  openStateInspector: 'Open state inspector',
  copyDiagnostics: 'Copy diagnostics',
};

const progression = { view: 'overview', category: 'Game progression' } as const;
const SKIPS: [string, number][] = [['+1 min', 60], ['+10 min', 600], ['+1 h', 3600]];
const giftDetails: Record<string, [string, string]> = {
  zl: ['+1M zł', 'Balance'], inv: ['+10K', 'Figurines'], auto: ['+10', 'Auto printers'],
  rep: ['+5', 'Reputation'], ops: ['To cap', 'Compute'], farm: ['+1', 'Farm'],
};

export function Overview({ openState, openQa }: { openState: () => void; openQa: () => void }) {
  const { registry } = useContext(CommandContext);
  const speed = debugSpeed.value;
  const { goal, phase } = useS(s => ({ goal: s.goal, phase: s.ph }));
  const [pickedGoal, setGoal] = useState<number>();
  const pick = pickedGoal ?? goal;
  return <div class="debug-cols">
    <div class="debug-stack">
      <Card title={COPY.gameProgression} meta={`${goal} of ${GOALS.length} complete`}>
        <div class="debug-row debug-spread">
          <div><span class="debug-hint">{COPY.currentGoal}</span>
            <div class="debug-goal"><b>{GOALS[goal] ? `#${goal}` : 'Complete'}</b> {GOALS[goal]?.t[1]}</div>
          </div>
          <span class="debug-pill">{phase === 1 ? 'Earth' : 'Space'} {COPY.phase}</span>
        </div>
        <progress value={goal} max={GOALS.length} aria-label={COPY.goalsCompleted} />
        <div class="debug-row">
          <select id="debug-goal-picker" aria-label={COPY.goal} value={pick} onChange={e => setGoal(Number(e.currentTarget.value))}>
            {GOALS.map((g, i) => <option key={i} value={i}>{i}. {g.t[1]}</option>)}
            <option value={GOALS.length}>{COPY.allDone}</option>
          </select>
          <Command {...progression} id="overview.jump" label="Jump to goal" primary field="debug-goal-picker"
            execute={() => { debugEdit(s => jumpToGoal(s, pick)); }} />
        </div>
      </Card>
      <Card title={COPY.research}>
        <p class="debug-hint">{COPY.researchHint}</p>
        <div class="debug-row">
          <Command view="overview" category="Research" id="overview.earth" label="Unlock Earth"
            execute={() => debugEdit(s => unlockResearch(s, false))} />
          <Command view="overview" category="Research" id="overview.liftoff" label="Unlock all + liftoff"
            execute={() => debugEdit(s => unlockResearch(s, true))} />
        </div>
      </Card>
      <Card title={COPY.quickTimeControls}>
        <div class="debug-row">
          {SKIPS.map(([label, seconds]) => <Command key={seconds} view="overview" category="Quick time"
            id={`overview.step.${seconds}`} label={label} keywords="skip advance time" execute={() => debugStep(seconds)} />)}
        </div>
      </Card>
    </div>
    <div class="debug-stack">
      <Card title={COPY.quickResources} meta={`${GIFTS.length} shortcuts`}>
        <div class="debug-quick">
          {GIFTS.map(gift => {
            const [amount, resource] = giftDetails[gift.id];
            return <Command key={gift.id} view="overview" category="Quick resources" id={`overview.gift.${gift.id}`}
              label={gift.label} keywords={resource} execute={() => debugEdit(gift.give)}>
              <strong>{amount}</strong><small>{resource}</small>
            </Command>;
          })}
        </div>
      </Card>
      <Card title={COPY.sessionControls}>
        <div><span class="debug-hint">{COPY.playback}</span><div>{speed ? `Running ×${speed}` : 'Paused'}</div></div>
        <Playback />
        <div class="debug-rule" />
        <TimerReadout />
      </Card>
      <Card title={COPY.saveState}>
        <p class="debug-hint">{debugChangesSaved ? 'Validated changes are saved to the staging slot.' : 'Debug edits suspend saving until reload.'}</p>
        <div class="debug-row">
          <button type="button" onClick={openState}>{COPY.openStateInspector}</button>
          <button type="button" onClick={async () => {
            if (await registry.run('qa.diagnostics') === 'error') openQa();
          }}>{COPY.copyDiagnostics}</button>
        </div>
      </Card>
    </div>
  </div>;
}
