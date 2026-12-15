import { useState } from 'preact/hooks';
import { debugActivity } from '../../debug/commands';
import { matchesQuery } from '../../debug/deepLink';
import { debugLog, logTime } from '../../debug/qa';

const COPY = {
  activityLog: 'Activity log',
  entries: (n: number) => n === 1 ? 'entry' : 'entries',
  filterActivityLog: 'Filter activity log',
  filter: 'Filter',
  copyLog: 'Copy log',
  clear: 'Clear',
  activityEntries: 'Activity entries',
};

export function ActivityLog() {
  // On phones the log starts collapsed so the section in use keeps most of the screen.
  const [collapsed, setCollapsed] = useState(() => typeof matchMedia === 'function' && matchMedia('(max-width: 620px)').matches);
  const [filter, setFilter] = useState('');
  const [status, setStatus] = useState('');
  const rows = [
    ...[...debugActivity.value].reverse().map(e => ({ ...e, text: `${e.label} · ${e.description}` })),
    ...[...debugLog.value].reverse().map(e => ({ at: e.at, id: 'debug.log', status: 'info', text: e.what })),
  ].sort((a, b) => b.at - a.at);
  const shown = rows.filter(e => matchesQuery(`${e.status} ${e.id} ${e.text}`, filter));

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(shown.map(e => `${logTime(e.at)}  ${e.status}  ${e.id}  ${e.text}`).join('\n'));
      setStatus('Log copied.');
    } catch {
      setStatus('Could not copy the log.');
    }
  };

  return <section class="debug-log" aria-label={COPY.activityLog}>
    <div class="debug-log-bar">
      <strong><span class="debug-accent" aria-hidden="true">›_ </span>{COPY.activityLog}</strong>
      <span class="debug-hint">{shown.length} {COPY.entries(shown.length)}</span>
      <input type="search" aria-label={COPY.filterActivityLog} placeholder={COPY.filter} value={filter}
        onInput={e => setFilter(e.currentTarget.value)} />
      <button type="button" onClick={copy} disabled={!shown.length}>{COPY.copyLog}</button>
      <button type="button" onClick={() => { debugActivity.value = []; debugLog.value = []; setStatus(''); }}>{COPY.clear}</button>
      <button type="button" aria-expanded={!collapsed} aria-controls="debug-log-list"
        onClick={() => setCollapsed(!collapsed)}>{collapsed ? 'Expand' : 'Collapse'}</button>
    </div>
    {status && <span class="debug-log-status" role="status">{status}</span>}
    <div class="debug-log-list" id="debug-log-list" hidden={collapsed} tabIndex={0} aria-label={COPY.activityEntries}>
      {shown.length ? shown.map((e, index) => <div class="debug-log-line" key={`${e.at}-${e.id}-${index}`}>
        <time>{logTime(e.at)}</time><span data-status={e.status}>{e.status}</span><code>{e.id}</code><span>{e.text}</span>
      </div>) : <span class="debug-hint">{rows.length ? 'No matching entries.' : 'No activity yet.'}</span>}
    </div>
  </section>;
}
