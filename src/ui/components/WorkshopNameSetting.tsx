import { useId, useState } from 'preact/hooks';
import { limitWorkshopName, normalizeWorkshopName, WORKSHOP_NAME_MAX } from '../../core/workshopName';
import { t } from '../i18n';
import { renameWorkshop, useS } from '../store';

export function WorkshopNameSetting() {
  const name = useS(s => s.workshopName);
  const [draft, setDraft] = useState(name);
  const inputId = useId();
  const hintId = useId();
  const cleaned = normalizeWorkshopName(draft);
  const updateInput = (input: HTMLInputElement) => {
    const value = limitWorkshopName(input.value);
    if (input.value !== value) input.value = value;
    setDraft(value);
  };
  return (
    <form class="set-row set-workshop-name" onSubmit={event => {
      event.preventDefault();
      renameWorkshop(cleaned);
      setDraft(cleaned);
    }}>
      <label for={inputId}>{t('workshopName')}</label>
      <div class="set-workshop-name-controls">
        <input id={inputId} type="text" value={draft} placeholder={t('title')} aria-describedby={hintId}
          onInput={event => {
            if (event.isComposing) setDraft(event.currentTarget.value);
            else updateInput(event.currentTarget);
          }} onCompositionEnd={event => updateInput(event.currentTarget)} />
        <button type="submit" disabled={cleaned === name}>{t('workshopNameSave')}</button>
      </div>
      <p id={hintId} class="hint">{t('workshopNameHint', WORKSHOP_NAME_MAX)}</p>
    </form>
  );
}
