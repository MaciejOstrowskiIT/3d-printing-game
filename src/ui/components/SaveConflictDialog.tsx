import { useRef } from 'preact/hooks';
import { GOALS } from '../../content/goals';
import { compareSaveProgress } from '../../core/save';
import type { GameState } from '../../core/state';
import { fmt, li, localDateTime, money, t, type Key } from '../i18n';
import { resolveSaveConflict, saveConflict } from '../store';
import { useModalDialog } from './common';

function SaveOption({ save, heading, action, recommended, choose }: {
  save: GameState;
  heading: Key;
  action: Key;
  recommended: boolean;
  choose: () => void;
}) {
  const date = new Date(save.ts);
  const lastPlayed = save.ts > 0 && Number.isFinite(date.getTime())
    ? <time dateTime={date.toISOString()}>{localDateTime(save.ts)}</time>
    : t('saveTimeUnknown');
  const goal = GOALS[save.goal];
  return (
    <section class="save-conflict-option">
      <h3>{t(heading)}</h3>
      {recommended && <p class="save-conflict-recommended">{t('saveRecommended')}</p>}
      <dl>
        <div><dt>{t('saveLine')}</dt><dd>{fmt(save.meta.runs + 1)}</dd></div>
        <div><dt>{goal ? t('goalN', save.goal + 1, GOALS.length) : t('goalEnd')}</dt><dd>{goal ? goal.t[li()] : t('goalEndT')}</dd></div>
        <div><dt>{t('savePhase')}</dt><dd>{t(save.ph === 2 ? 'stSpace' : 'saveEarth')}</dd></div>
        <div><dt>{t('funds')}</dt><dd>{money(save.zl)}</dd></div>
        <div><dt>{t('saveLastPlayed')}</dt><dd>{lastPlayed}</dd></div>
      </dl>
      <button autofocus={action === 'saveKeepCurrent'} onClick={choose}>{t(action)}</button>
    </section>
  );
}

export function SaveConflictDialog() {
  const conflict = saveConflict.value;
  const ref = useRef<HTMLDialogElement>(null);
  useModalDialog(ref, !!conflict);
  const importing = conflict?.source === 'import';
  const account = conflict?.source === 'platform' && conflict.deviceVsAccount;
  const incomingHeading = importing ? 'saveImported' : account ? 'saveAccount' : 'saveStored';
  const preference = conflict ? compareSaveProgress(conflict.incoming, conflict.current) : 0;
  return (
    <dialog ref={ref} class="modal save-conflict" aria-labelledby="save-conflict-title" aria-describedby="save-conflict-hint"
      onCancel={e => { e.preventDefault(); if (importing) resolveSaveConflict(false); }}>
      <div class="modal-box">
        <h2 id="save-conflict-title">{t('saveCompare')}</h2>
        <p id="save-conflict-hint">{t('saveCompareHint')}</p>
        {conflict && (
          <div class="save-conflict-options">
            <SaveOption save={conflict.current} heading={account ? 'saveDevice' : 'saveCurrent'} action="saveKeepCurrent"
              recommended={preference < 0} choose={() => resolveSaveConflict(false)} />
            <SaveOption save={conflict.incoming} heading={incomingHeading}
              action={importing ? 'saveUseImport' : 'saveUseStored'} recommended={preference > 0}
              choose={() => resolveSaveConflict(true)} />
          </div>
        )}
      </div>
    </dialog>
  );
}
