import { useLayoutEffect, useRef, useState } from 'preact/hooks';
import { storageGet, storageSet } from '../../../platform/Platform';
import {
  addSnapshot, deleteSnapshot, exportDebugJson, importDebugJson, loadPreset, readSnapshots, restoreSnapshot,
  type DebugSnapshot, type PresetId,
} from '../../debug/presets';
import { debugLoad, game } from '../../store';
import styles from './Presets.css?inline';

const PRESET_LABELS: Record<PresetId, string> = {
  garage: 'Garage',
  workshop: 'Workshop',
  research: 'Research',
  factory: 'Factory',
  space: 'Space',
  'mid-space': 'Mid-space',
  'after-prestige': 'After prestige',
  v8: 'v8',
  fresh: 'Fresh game',
};

const TEXT = {
  presets: 'Presets',
  scenarios: 'Scenario presets',
  preset: 'Scenario preset',
  loading: 'Loading preset…',
  load: 'Load preset',
  snapshots: 'State snapshots',
  name: 'Snapshot name',
  namePlaceholder: 'Snapshot name (optional)',
  save: 'Save snapshot',
  restore: 'Restore',
  delete: 'Delete',
  stateJson: 'State JSON',
  export: 'Export JSON',
  exported: 'Exported JSON',
  import: 'Import JSON',
  jsonToImport: 'JSON to import',
  paste: 'Paste state JSON',
};

const storage = { get: storageGet, set: storageSet };
const errorText = (error: unknown) => error instanceof Error ? error.message : String(error);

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

  const reportError = (reason: unknown) => {
    setStatus('');
    setError(errorText(reason));
  };

  const selectPreset = async () => {
    setLoading(true);
    setError('');
    setStatus('');
    try {
      const state = await loadPreset(preset);
      if (mounted.current) debugLoad(state);
    } catch (reason) {
      if (mounted.current) reportError(reason);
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
    } catch (reason) {
      reportError(reason);
    }
  };

  const restore = (snapshot: DebugSnapshot) => {
    try {
      debugLoad(restoreSnapshot(snapshot));
    } catch (reason) {
      reportError(reason);
    }
  };

  const remove = (snapshot: DebugSnapshot) => {
    try {
      setSnapshots(deleteSnapshot(storage, snapshot));
      setError('');
      setStatus('Snapshot deleted.');
    } catch (reason) {
      reportError(reason);
    }
  };

  const copyJson = async () => {
    const json = exportDebugJson(game.s);
    setError('');
    setStatus('');
    setExportJson('');
    try {
      await navigator.clipboard.writeText(json);
      setStatus('JSON copied to clipboard.');
    } catch {
      setExportJson(json);
      setStatus('Copy the JSON from the field below.');
    }
  };

  const loadJson = () => {
    try {
      debugLoad(importDebugJson(importJson));
    } catch (reason) {
      reportError(reason instanceof SyntaxError ? `Invalid JSON: ${reason.message}` : reason);
    }
  };

  return (
    <section class="debug-presets" aria-label={TEXT.presets}>
      <style>{styles}</style>
      <h3>{TEXT.scenarios}</h3>
      <div class="debug-row">
        <select aria-label={TEXT.preset} value={preset} disabled={loading}
          onChange={event => setPreset(event.currentTarget.value as PresetId)}>
          {Object.entries(PRESET_LABELS).map(([id, label]) => <option key={id} value={id}>{label}</option>)}
        </select>
        <button type="button" class="pbtn" disabled={loading} onClick={selectPreset}>
          {loading ? TEXT.loading : TEXT.load}
        </button>
      </div>
      <h3>{TEXT.snapshots}</h3>
      <div class="debug-row">
        <input aria-label={TEXT.name} placeholder={TEXT.namePlaceholder} value={name}
          onInput={event => setName(event.currentTarget.value)} />
        <button type="button" class="pbtn" onClick={saveSnapshot}>{TEXT.save}</button>
      </div>
      {snapshots.length > 0 && (
        <ul class="debug-snapshot-list">
          {snapshots.map((snapshot, index) => (
            <li class="debug-row" key={index}>
              <span><strong>{snapshot.name}</strong>{` · Goal ${snapshot.goal} · ${new Date(snapshot.at).toISOString()}`}</span>
              <button type="button" class="pbtn" disabled={loading} onClick={() => restore(snapshot)}>{TEXT.restore}</button>
              <button type="button" class="pbtn" onClick={() => remove(snapshot)}>{TEXT.delete}</button>
            </li>
          ))}
        </ul>
      )}
      <h3>{TEXT.stateJson}</h3>
      <div class="debug-row">
        <button type="button" class="pbtn" onClick={copyJson}>{TEXT.export}</button>
      </div>
      {exportJson && <textarea aria-label={TEXT.exported} readOnly value={exportJson} />}
      <textarea aria-label={TEXT.jsonToImport} placeholder={TEXT.paste} value={importJson}
        onInput={event => setImportJson(event.currentTarget.value)} />
      <div class="debug-row">
        <button type="button" class="pbtn" disabled={loading || !importJson.trim()} onClick={loadJson}>{TEXT.import}</button>
      </div>
      {status && <p class="hint" role="status">{status}</p>}
      {error && <p role="alert">{error}</p>}
    </section>
  );
}
