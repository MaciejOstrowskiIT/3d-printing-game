import type { ComponentChildren } from 'preact';
import { useId, useRef, useState } from 'preact/hooks';
import { CommandError } from '../../debug/commands';
import {
  EXACT_RESOURCES, applyFieldEdit, derivedEntries, formatInspectorNumber, formatStateJson, inspectFields,
  inspectReadOnlyFields, parseNumericInput, setExactResource, type EditResult, type InspectorField,
} from '../../debug/inspector';
import { debugEdit, game, useDisplayS } from '../../store';
import { Card, Command, useCommand } from './Command';

const COPY = {
  set: 'Set',
  boolean: 'boolean',
  exactResources: 'Exact resources',
  rawState: 'Raw state',
  searchStateFields: 'Search state fields',
  fieldFilterHint: 'Filter fields (e.g. zl, ops, loan)…',
  stateFields: 'State fields',
  noMatchingFields: 'No matching fields.',
  derivedFormulas: 'Derived formulas',
  fullStateJson: 'Full state JSON',
  stateJson: 'State JSON',
};

function NumericField({ id, label, value, category, fieldKey, hidden, reveal, apply, onError }: {
  id: string;
  label: string;
  value: number;
  category: string;
  fieldKey: string;
  hidden?: boolean;
  reveal?: () => void;
  apply: (value: number) => EditResult;
  onError: (message: string) => void;
}) {
  const [draft, setDraft] = useState<string>();
  const run = useCommand({
    id: `state.${id}.${fieldKey}`, view: 'state', category, label: `Set ${label}`, keywords: fieldKey === 'zl' ? 'zl balance cash' : fieldKey,
    field: `debug-${id}-${fieldKey}`, reveal,
    execute: () => {
      const result = apply(draft === undefined ? value : parseNumericInput(draft));
      if (!result.ok) {
        onError(`${fieldKey}: ${result.error}`);
        throw new CommandError('Save validation rejected the value.');
      }
      onError('');
      setDraft(undefined);
    },
  });
  return <form class={`insp-row ${id === 'exact' ? 'insp-exact-item' : ''}`} data-field={fieldKey} hidden={hidden}
    onSubmit={e => { e.preventDefault(); run(); }}>
    <label for={`debug-${id}-${fieldKey}`}>{label}</label>
    <div class="insp-ctrl">
      <input id={`debug-${id}-${fieldKey}`} class="debug-mono" type="text" inputMode="decimal"
        value={draft ?? (id === 'exact' ? String(Math.round(value * 100) / 100) : String(value))} onInput={e => setDraft(e.currentTarget.value)} />
      <button type="submit" aria-label={`Set ${label}`}>{COPY.set}</button>
    </div>
  </form>;
}

function BooleanField({ field, hidden, reveal, onError }: {
  field: InspectorField;
  hidden: boolean;
  reveal: () => void;
  onError: (message: string) => void;
}) {
  const { key, value } = field;
  const id = `debug-field-${key}`;
  const run = useCommand({
    id: `state.field.${key}`, view: 'state', category: 'Raw state', label: `Toggle ${key}`, field: id, reveal,
    execute: () => {
      const result = applyFieldEdit(game.s, key, !game.s[key], debugEdit);
      if (!result.ok) {
        onError(`${key}: ${result.error}`);
        throw new CommandError('Save validation rejected the value.');
      }
      onError('');
    },
  });
  return <div class="insp-row" data-field={key} hidden={hidden}>
    <label for={id}>{key}</label>
    <div class="insp-ctrl"><small class="debug-hint">{COPY.boolean}</small>
      <input id={id} type="checkbox" checked={Boolean(value)} onChange={e => {
        run();
        e.currentTarget.checked = Boolean(game.s[key]);
      }} />
    </div>
  </div>;
}

export function Inspector({ children }: { children?: ComponentChildren }) {
  const [query, setQuery] = useState('');
  const [exactError, setExactError] = useState('');
  const [fieldError, setFieldError] = useState('');
  const [copyStatus, setCopyStatus] = useState('');
  const jsonRef = useRef<HTMLTextAreaElement>(null);
  const filterId = useId();
  const snap = useDisplayS(s => ({
    exact: { zl: s.zl, inv: s.inv, auto: s.auto, rep: s.rep, ops: s.ops },
    derived: derivedEntries(s),
    fields: inspectFields(s),
    readOnly: inspectReadOnlyFields(s),
    json: formatStateJson(s),
  }));
  const matches = (key: string) => key.toLowerCase().includes(query.trim().toLowerCase());
  const count = snap.fields.filter(f => matches(f.key)).length + snap.readOnly.filter(f => matches(f.key)).length;
  const reveal = () => setQuery('');

  const copyJson = async () => {
    try {
      await navigator.clipboard.writeText(formatStateJson(game.s));
      setCopyStatus('Copied.');
    } catch {
      setCopyStatus('Copy failed. Select the JSON to copy it manually.');
      const field = jsonRef.current;
      if (field && field.parentElement instanceof HTMLDetailsElement) {
        field.parentElement.open = true;
        field.select();
      }
      throw new CommandError('Clipboard access failed.');
    }
  };

  return <>
    <div class="debug-stack">
      <Card title={COPY.exactResources}>
        {EXACT_RESOURCES.map(r => <NumericField key={r.key} id="exact" category="Exact resources"
          fieldKey={r.key} label={r.label} value={snap.exact[r.key]} onError={setExactError}
          apply={value => setExactResource(game.s, r.key, value, debugEdit)} />)}
        {exactError && <p class="debug-error" role="alert">{exactError}</p>}
      </Card>
      <Card title={COPY.rawState} meta={`${count} / ${snap.fields.length + snap.readOnly.length} fields`}>
        <label class="debug-hint" for={filterId}>{COPY.searchStateFields}</label>
        <input id={filterId} class="insp-search" type="search" placeholder={COPY.fieldFilterHint}
          value={query} onInput={e => setQuery(e.currentTarget.value)} />
        {fieldError && <p class="debug-error" role="alert">{fieldError}</p>}
        <div class="insp-fields" role="region" aria-label={COPY.stateFields} tabIndex={0}>
          {!count && <p class="debug-hint">{COPY.noMatchingFields}</p>}
          {snap.fields.map(field => field.kind === 'boolean'
            ? <BooleanField key={field.key} field={field} hidden={!matches(field.key)} reveal={reveal} onError={setFieldError} />
            : <NumericField key={field.key} id="field" category="Raw state" fieldKey={field.key} label={field.key}
              value={Number(field.value)} hidden={!matches(field.key)} reveal={reveal} onError={setFieldError}
              apply={value => applyFieldEdit(game.s, field.key, value, debugEdit)} />)}
          {snap.readOnly.filter(f => matches(f.key)).map(field => <div key={field.key} class="insp-row" data-field={field.key}>
            <span>{field.key} <small class="debug-hint">{field.kind}</small></span><code>{field.value}</code>
          </div>)}
        </div>
      </Card>
    </div>
    <div class="debug-stack">
      <Card title={COPY.derivedFormulas} meta="Read-only">
        <dl class="insp-derived">
          {snap.derived.map(entry => <div key={entry.id} data-derived={entry.id}>
            <dt>{entry.label}</dt><dd>{formatInspectorNumber(entry.value)}{entry.unit && ` ${entry.unit}`}</dd>
          </div>)}
        </dl>
      </Card>
      {children}
      <Card title={COPY.fullStateJson} meta="Read-only">
        <div class="debug-row">
          <Command id="state.json.copy" view="state" category="State JSON" label="Copy state JSON" execute={copyJson} />
          {copyStatus && <span class="debug-hint" role="status">{copyStatus}</span>}
        </div>
        <details class="insp-json">
          <summary>{COPY.stateJson}</summary>
          <textarea ref={jsonRef} class="debug-mono" aria-label={COPY.stateJson} readOnly rows={8} value={snap.json} />
        </details>
      </Card>
    </div>
  </>;
}
