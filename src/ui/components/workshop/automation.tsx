import { AUTOMATIONS, NODE } from '../../../content/tree';
import { has } from '../../../core/state';
import { act, useS } from '../../store';
import { li, t } from '../../i18n';
import { CardHead } from '../common';
import { Fold } from './fold';

export function Automation({ accordion = false }: { accordion?: boolean }) {
  const list = useS(s => AUTOMATIONS.filter(id => has(s, id)).map(id => id + (s.amOn[id] ? '+' : '-')).join(','));
  if (!list) return null;
  const entries = list.split(',');
  const body = (
      <div class="am-list">
        {entries.map(x => {
          const id = x.slice(0, -1), checked = x.endsWith('+');
          return (
            <label class="am" key={id}>
              <input type="checkbox" checked={checked} onChange={e => act(`am:${id}:${(e.currentTarget as HTMLInputElement).checked ? 1 : 0}`)} />
              <span><b>{NODE[id].n[li()]}</b><small>{NODE[id].d[li()]}</small></span>
            </label>
          );
        })}
      </div>
  );
  return accordion
    ? <Fold id="automation" class="wide" title={t('automation')} startOpen={false}
        summary={t('amSummary', entries.filter(x => x.endsWith('+')).length, entries.length)}>{body}</Fold>
    : <section class="card wide"><CardHead title={t('automation')} aside={t('amHint')} />{body}</section>;
}
