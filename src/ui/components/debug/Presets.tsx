import { useLayoutEffect, useRef, useState } from 'preact/hooks';
import { storageGet, storageSet } from '../../../platform/Platform';
import { CommandError } from '../../debug/commands';
import {
  addSnapshot, deleteSnapshot, exportDebugJson, importDebugJson, loadPreset, readSnapshots, restoreSnapshot,
  type DebugSnapshot, type PresetId,
} from '../../debug/presets';
import { debugLoad, game } from '../../store';
import { Card, Command, useCommand } from './Command';

const COPY = {
  presets: 'Presets',
  scenarioPresets: 'Scenario presets',
  scenarioPreset: 'Scenario preset',
  stateSnapshots: 'State snapshots',
  snapshotName: 'Snapshot name',
  snapshotHint: 'Snapshot name (optional)',
  goal: '· Goal',
  restore: 'Restore',
  delete: 'Delete',
  stateJson: 'State JSON',
  exportedJson: 'Exported JSON',
  jsonToImport: 'JSON to import',
  pasteStateJson: 'Paste state JSON',
};

const PRESET_LABELS: Record<PresetId, string> = {
  garage: 'Garage', workshop: 'Workshop', research: 'Research', factory: 'Factory', space: 'Space', 'mid-space': 'Mid-space',
  'after-prestige': 'After prestige', v8: 'v8', fresh: 'Fresh game',
};

const storage = { get: storageGet, set: storageSet };
const scenarios = { view: 'state', category: 'Scenario presets' } as const;
const snapshotsGroup = { view: 'state', category: 'State snapshots' } as const;
const jsonGroup = { view: 'state', category: 'State JSON' } as const;

export function Presets() {
  const [preset, setPreset] = useState<PresetId>('garage');
  const [loading, setLoading] = useState(false);
  const [snapshots, setSnapshots] = useState(() => readSnapshots(storage));
  const [name, setName] = useState('');
  const [importJson, setImportJson] = useState('');
  const [exportJson, setExportJson] = useState('');
  const [status, setStatus] = useState('');
  const [error, setError] = useState('');
  const mounted = useRef(false);

  useLayoutEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);

  const reportError = (reason: unknown, summary: string): never => {
    setStatus('');
    setError(reason instanceof SyntaxError ? `Invalid JSON: ${reason.message}`
      : reason instanceof Error ? reason.message : String(reason));
    throw new CommandError(summary);
  };

  const selectPreset = async () => {
    setLoading(true);
    setError('');
    setStatus('');
    try {
      const state = await loadPreset(preset);
      if (!mounted.current) throw new CommandError('Preset load cancelled when DevTools closed.');
      debugLoad(state);
      return 'Preset loaded.';
    } catch (reason) {
      if (!mounted.current) throw reason;
      return reportError(reason, 'Could not load the preset.');
    } finally {
      if (mounted.current) setLoading(false);
    }
  };

  const saveSnapshot = () => {
    try {
      const state = game.s;
      setSnapshots(addSnapshot(storage, name.trim() || `Goal ${state.goal}`, state));
      setName('');
      setError('');
      setStatus('Snapshot saved.');
      return 'Snapshot saved.';
    } catch (reason) {
      return reportError(reason, 'Could not save the snapshot.');
    }
  };

  const restore = (snapshot: DebugSnapshot) => {
    try {
      debugLoad(restoreSnapshot(snapshot));
      return 'Snapshot restored.';
    } catch (reason) {
      return reportError(reason, 'Could not restore the snapshot.');
    }
  };

  const remove = (snapshot: DebugSnapshot) => {
    try {
      setSnapshots(deleteSnapshot(storage, snapshot));
      setError('');
      setStatus('Snapshot deleted.');
      return 'Snapshot deleted.';
    } catch (reason) {
      return reportError(reason, 'Could not delete the snapshot.');
    }
  };

  const restoreAction = useCommand<DebugSnapshot>({
    ...snapshotsGroup, id: 'state.snapshot.restore', label: 'Restore snapshot',
    field: snapshots.length && !loading ? 'debug-restore-first' : undefined,
    unavailableReason: loading ? 'A preset is loading.' : snapshots.length ? undefined : 'Save a snapshot first.',
    execute: restore,
  });
  const deleteAction = useCommand<DebugSnapshot>({
    ...snapshotsGroup, id: 'state.snapshot.delete', label: 'Delete snapshot',
    field: snapshots.length ? 'debug-delete-first' : undefined,
    unavailableReason: snapshots.length ? undefined : 'Save a snapshot first.',
    execute: remove,
  });

  const copyJson = async () => {
    const json = exportDebugJson(game.s);
    setError('');
    setStatus('');
    setExportJson('');
    try {
      await navigator.clipboard.writeText(json);
      setStatus('JSON copied to clipboard.');
      return 'JSON copied to clipboard.';
    } catch {
      setExportJson(json);
      setStatus('Copy the JSON from the field below.');
      throw new CommandError('Clipboard access failed. Export is available to copy manually.');
    }
  };

  const loadJson = () => {
    try {
      debugLoad(importDebugJson(importJson));
      return 'JSON imported.';
    } catch (reason) {
      return reportError(reason, 'Invalid JSON or save schema.');
    }
  };

  return <section class="debug-stack" aria-label={COPY.presets}>
    <Card title={COPY.scenarioPresets}>
      <div class="debug-row">
        <select id="debug-scenario" aria-label={COPY.scenarioPreset} value={preset} disabled={loading}
          onChange={e => setPreset(e.currentTarget.value as PresetId)}>
          {Object.entries(PRESET_LABELS).map(([id, label]) => <option key={id} value={id}>{label}</option>)}
        </select>
        <Command {...scenarios} id="state.preset.load" label="Load preset" risk="destructive" field="debug-scenario"
          confirmation="Replace the current game state with the selected preset."
          unavailableReason={loading ? 'Loading preset…' : undefined} execute={selectPreset} />
      </div>
    </Card>
    <Card title={COPY.stateSnapshots}>
      <div class="debug-row">
        <input id="debug-snapshot-name" aria-label={COPY.snapshotName} placeholder={COPY.snapshotHint} value={name}
          onInput={e => setName(e.currentTarget.value)} />
        <Command {...snapshotsGroup} id="state.snapshot.save" label="Save snapshot" primary field="debug-snapshot-name" execute={saveSnapshot} />
      </div>
      {snapshots.length > 0 && <ul class="debug-snapshot-list">
        {snapshots.map((snapshot, index) => <li class="debug-row" key={`${snapshot.at}-${index}`}>
          <span><strong>{snapshot.name}</strong> {COPY.goal} {snapshot.goal} · <time>{new Date(snapshot.at).toISOString()}</time></span>
          <button type="button" id={index === 0 ? 'debug-restore-first' : undefined} disabled={loading}
            onClick={() => restoreAction(snapshot)}>{COPY.restore}</button>
          <button type="button" id={index === 0 ? 'debug-delete-first' : undefined}
            onClick={() => deleteAction(snapshot)}>{COPY.delete}</button>
        </li>)}
      </ul>}
    </Card>
    <Card title={COPY.stateJson}>
      <div class="debug-row"><Command {...jsonGroup} id="state.json.export" label="Export JSON" execute={copyJson} /></div>
      {exportJson && <textarea aria-label={COPY.exportedJson} readOnly value={exportJson} />}
      <textarea id="debug-json-import" aria-label={COPY.jsonToImport} placeholder={COPY.pasteStateJson} rows={3}
        value={importJson} onInput={e => setImportJson(e.currentTarget.value)} />
      <Command {...jsonGroup} id="state.json.import" label="Import JSON" risk="destructive" field="debug-json-import"
        confirmation="Replace the current game state with the pasted save if it passes validation."
        unavailableReason={loading ? 'A preset is loading.' : !importJson.trim() ? 'Paste state JSON first.' : undefined} execute={loadJson} />
    </Card>
    {status && <p class="debug-hint" role="status">{status}</p>}
    {error && <p class="debug-error" role="alert">{error}</p>}
  </section>;
}
