import { useRef, useState } from 'preact/hooks';
import {
  EXACT_RESOURCES,
  INSPECTOR_FIELD_KEYS,
  applyFieldEdit,
  derivedEntries,
  formatInspectorNumber,
  formatStateJson,
  inspectFields,
  parseNumericInput,
  setExactResource,
  type ExactResourceKey,
  type PrimitiveFieldKey,
} from '../../debug/inspector';
import { debugEdit, game, useS } from '../../store';
import styles from './Inspector.css?inline';

const TEXT = {
  exactHeading: 'Exact resources',
  heading: 'State inspector',
  fieldsRegion: 'State fields',
  copyLabel: 'Copy state JSON',
  searchLabel: 'Search state fields',
  searchPlaceholder: 'Filter fields (e.g. zl, ops, loan)…',
  set: 'Set',
  noMatch: 'No matching fields.',
  derivedHeading: 'Derived (formulas)',
  stateJson: 'State JSON',
  copyJson: 'Copy',
  copied: 'Copied',
  copyFailed: 'Copy failed',
};

/** Debug menu v2 (#557): state inspector with exact values and derived numbers (#561).
 *  Section texts stay in this file (English only, developer tool behind `?debug`); styles live in `Inspector.css`. */
export function Inspector() {
  const [query, setQuery] = useState('');
  const [exactDrafts, setExactDrafts] = useState<Partial<Record<ExactResourceKey, string>>>({});
  const [fieldDrafts, setFieldDrafts] = useState<Partial<Record<PrimitiveFieldKey, string>>>({});
  const [error, setError] = useState<string | null>(null);
  const [copyStatus, setCopyStatus] = useState<'idle' | 'ok' | 'fail'>('idle');
  const jsonRef = useRef<HTMLTextAreaElement>(null);

  const snap = useS(s => ({
    exact: { zl: s.zl, inv: s.inv, auto: s.auto, rep: s.rep, ops: s.ops },
    derived: derivedEntries(s),
    json: formatStateJson(s),
  }));
  // Not inside useS: it recomputes only when the game state changes, and the query is local state.
  // `snap.json` covers the whole state, so any state change still re-renders this list.
  const fields = inspectFields(game.s, query);

  const submitExact = (key: ExactResourceKey) => {
    const raw = exactDrafts[key] ?? String(snap.exact[key]);
    const res = setExactResource(game.s, key, parseNumericInput(raw), debugEdit);
    if (res.ok) {
      setError(null);
      setExactDrafts(prev => {
        const next = { ...prev };
        delete next[key];
        return next;
      });
    } else {
      setError(`${key}: ${res.error}`);
    }
  };

  const submitNumericField = (key: PrimitiveFieldKey, current: number) => {
    const raw = fieldDrafts[key] ?? String(current);
    const res = applyFieldEdit(game.s, key, parseNumericInput(raw), debugEdit);
    if (res.ok) {
      setError(null);
      setFieldDrafts(prev => {
        const next = { ...prev };
        delete next[key];
        return next;
      });
    } else {
      setError(`${key}: ${res.error}`);
    }
  };

  const toggleBooleanField = (key: PrimitiveFieldKey, input: HTMLInputElement) => {
    const res = applyFieldEdit(game.s, key, input.checked, debugEdit);
    if (res.ok) {
      setError(null);
    } else {
      input.checked = Boolean(game.s[key]);
      setError(`${key}: ${res.error}`);
    }
  };

  const copyJson = async () => {
    try {
      await navigator.clipboard.writeText(snap.json);
      setCopyStatus('ok');
      setTimeout(() => setCopyStatus('idle'), 2000);
    } catch {
      setCopyStatus('fail');
      jsonRef.current?.select();
    }
  };

  return (
    <section class="debug-inspector" aria-label={TEXT.heading}>
      <style>{styles}</style>
      <h3>{TEXT.exactHeading}</h3>
      <div class="insp-exact">
        {EXACT_RESOURCES.map(r => (
          <form
            key={r.key}
            class="insp-exact-item"
            onSubmit={e => {
              e.preventDefault();
              submitExact(r.key);
            }}
          >
            <label class="insp-exact-label" for={`debug-exact-${r.key}`}>{r.label}</label>
            <input
              id={`debug-exact-${r.key}`}
              class="insp-num"
              type="number"
              step="any"
              value={exactDrafts[r.key] ?? String(snap.exact[r.key])}
              onInput={e => {
                const val = e.currentTarget.value;
                setExactDrafts(prev => ({ ...prev, [r.key]: val }));
              }}
            />
            <button type="submit" class="pbtn insp-btn" aria-label={`Set ${r.label}`}>{TEXT.set}</button>
          </form>
        ))}
      </div>

      <h3>{TEXT.heading}</h3>
      <div class="insp-toolbar">
        <input
          class="insp-search"
          type="search"
          aria-label={TEXT.searchLabel}
          placeholder={TEXT.searchPlaceholder}
          value={query}
          onInput={e => setQuery(e.currentTarget.value)}
        />
        <span class="insp-count">{fields.length} / {INSPECTOR_FIELD_KEYS.length}</span>
      </div>

      {error && <p class="hint insp-err" role="alert">{error}</p>}

      <div class="insp-cols">
        <div class="insp-fields" role="region" aria-label={TEXT.fieldsRegion}>
          {fields.length === 0 ? (
            <p class="insp-empty">{TEXT.noMatch}</p>
          ) : (
            fields.map(field =>
              field.kind === 'boolean' ? (
                <div key={field.key} class="insp-row" data-field={field.key}>
                  <label class="insp-key" for={`debug-field-${field.key}`}>{field.key}</label>
                  <div class="insp-ctrl">
                    <input
                      id={`debug-field-${field.key}`}
                      class="insp-check"
                      type="checkbox"
                      checked={Boolean(field.value)}
                      onChange={e => toggleBooleanField(field.key, e.currentTarget)}
                    />
                  </div>
                </div>
              ) : (
                <form
                  key={field.key}
                  class="insp-row"
                  data-field={field.key}
                  onSubmit={e => {
                    e.preventDefault();
                    submitNumericField(field.key, field.value as number);
                  }}
                >
                  <label class="insp-key" for={`debug-field-${field.key}`}>{field.key}</label>
                  <div class="insp-ctrl">
                    <input
                      id={`debug-field-${field.key}`}
                      class="insp-num"
                      type="number"
                      step="any"
                      value={fieldDrafts[field.key] ?? String(field.value)}
                      onInput={e => {
                        const val = e.currentTarget.value;
                        setFieldDrafts(prev => ({ ...prev, [field.key]: val }));
                      }}
                    />
                    <button type="submit" class="pbtn insp-btn" aria-label={`Apply ${field.key}`}>{TEXT.set}</button>
                  </div>
                </form>
              ),
            )
          )}
        </div>

        <div class="insp-derived-box" role="region" aria-label={TEXT.derivedHeading}>
          <p class="insp-derived-head">{TEXT.derivedHeading}</p>
          <dl class="insp-derived">
            {snap.derived.map(entry => (
              <div key={entry.id} class="insp-derived-row" data-derived={entry.id}>
                <dt title={entry.label}>{entry.label}</dt>
                <dd>{formatInspectorNumber(entry.value)}</dd>
              </div>
            ))}
          </dl>
        </div>
      </div>

      <div class="insp-json-wrap">
        <div class="insp-json-bar">
          <details class="insp-json">
            <summary>{TEXT.stateJson}</summary>
            <textarea
              ref={jsonRef}
              class="insp-json-text"
              aria-label={TEXT.stateJson}
              readOnly
              rows={8}
              value={snap.json}
            />
          </details>
          <button type="button" class="pbtn insp-copy" aria-label={TEXT.copyLabel} onClick={() => void copyJson()}>
            {copyStatus === 'ok' ? TEXT.copied : copyStatus === 'fail' ? TEXT.copyFailed : TEXT.copyJson}
          </button>
        </div>
      </div>
    </section>
  );
}
