import { useLayoutEffect, useRef, useState } from 'preact/hooks';
import { exportSave, readSaveImport } from '../../core/save';
import { normalizeCode } from '../../platform/transferCode';
import { t } from '../i18n';
import { platform } from '../platform';
import { showSaveLoadedNotice } from '../saveLoadedNotice';
import { dialog, portableSave, requestSaveImport, useS } from '../store';
import { useModalDialog } from './common';
import { SaveTransfer, TRANSFER_ERRORS } from './SaveTransfer';
import { transfer } from '../transfer';

type Msg = { kind: 'ok' | 'bad'; text: string } | null;

const IMPORT_ERRORS = {
  unrecognized: 'sBad',
  incomplete: 'sTruncated',
  unsupportedVersion: 'sUnsupportedVersion',
  invalidProgress: 'sInvalidProgress',
} as const;

/** Export the save as a text code (copy or download) and import one from text or a file. */
export function SaveDialog() {
  const open = dialog.value === 'save';
  const [code, setCode] = useState('');
  const [input, setInput] = useState('');
  const [msg, setMsg] = useState<Msg>(null);
  const [copied, setCopied] = useState(false);
  const [copyFailed, setCopyFailed] = useState(false);
  const [loading, setLoading] = useState(false);
  const fileRead = useRef(0);
  const modalRef = useRef<HTMLDialogElement>(null);
  const activeSave = useS(portableSave);

  useModalDialog(modalRef, open, () => {
    setInput(''); setMsg(null); setCopied(false); setCopyFailed(false);
  }, () => {
    fileRead.current++;
  });
  useLayoutEffect(() => { setCode(open && activeSave ? exportSave(activeSave) : ''); }, [open, activeSave]);

  const close = () => { dialog.value = null; };
  const copy = async () => {
    if (!portableSave() || !code) return;
    try { await navigator.clipboard.writeText(code); setCopyFailed(false); setCopied(true); setTimeout(() => setCopied(false), 2000); }
    catch {
      // Blocked in some portal iframes. Say so instead of leaving a half-selected code that looks copied.
      setCopyFailed(true);
      (document.getElementById('save-code') as HTMLTextAreaElement | null)?.select();
    }
  };
  const download = () => {
    if (!portableSave() || !code) return;
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([code], { type: 'text/plain' }));
    a.download = `drukarnia-${new Date().toISOString().slice(0, 10)}.txt`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  };
  const fromFile = async (e: Event) => {
    const picker = e.currentTarget as HTMLInputElement;
    const f = picker.files?.[0];
    if (!f) return;
    picker.value = '';
    const read = ++fileRead.current;
    setInput('');
    setMsg(null);
    try {
      const text = await f.text();
      if (read === fileRead.current) setInput(text);
    } catch {
      if (read === fileRead.current) setMsg({ kind: 'bad', text: t('sBad') });
    }
  };
  const load = async () => {
    let text = input;
    // A short transfer code typed here instead of in "Move to another device" above: fetch the save it stands for.
    if (transfer.enabled && input.trim().length <= 24 && normalizeCode(input)) {
      setLoading(true); setMsg(null);
      const r = await transfer.redeem(input);
      setLoading(false);
      if (!r.ok) { setMsg({ kind: 'bad', text: t(TRANSFER_ERRORS[r.error]) }); return; }
      text = r.value;
    }
    const result = readSaveImport(text);
    if (!result.ok) {
      setMsg({ kind: 'bad', text: t(IMPORT_ERRORS[result.reason]) });
      return;
    }
    setMsg(null);
    requestSaveImport(result.state, () => {
      close();
      showSaveLoadedNotice();
    });
  };

  return (
    <dialog ref={modalRef} class="modal" aria-labelledby="save-title" onCancel={e => { e.preventDefault(); close(); }} onClick={e => { if (e.target === e.currentTarget) close(); }}>
      <div class="modal-box">
        <div class="ch"><h2 id="save-title">{t('sTitle')}</h2><button autofocus class="x" onClick={close} aria-label={t('sClose')}>×</button></div>
        <p class="hint">{t(platform.name === 'crazygames' ? 'sAccountHint' : 'sDeviceHint')}</p>

        <SaveTransfer open={open} />

        <section class="save-section" aria-labelledby="save-export-title">
          <h3 id="save-export-title">{t('sExport')}</h3>
          <p class="hint">{t(activeSave ? 'sExportHint' : 'sExportDiagnostic')}</p>
          <textarea id="save-code" aria-label={t('sExport')} readOnly disabled={!activeSave} value={activeSave ? code : ''} rows={3} onFocus={e => (e.currentTarget as HTMLTextAreaElement).select()} />
          <div class="ctl"><button class="btn-main" disabled={!activeSave} onClick={copy}>{copied && activeSave ? t('sCopied') : t('sCopy')}</button><button disabled={!activeSave} onClick={download}>{t('sDownload')}</button></div>
          {copyFailed && activeSave && <p class="hint bad" role="status">{t('sCopyFail')}</p>}
        </section>

        <section class="save-section" aria-labelledby="save-import-title">
          <h3 id="save-import-title">{t('sImport')}</h3>
          <p class="hint">{t('sImportHint')}</p>
          <textarea aria-label={t('sImport')} value={input} rows={3} placeholder={t('sImportPh')} onInput={e => { fileRead.current++; setInput((e.currentTarget as HTMLTextAreaElement).value); setMsg(null); }} />
          <div class="ctl">
            <label class="file-btn"><input type="file" accept=".txt,.json,text/plain,application/json" onChange={fromFile} />{t('sFile')}</label>
            <button class="btn-main" disabled={!input.trim() || loading} onClick={() => void load()}>{loading ? t('stLoading') : t('sLoad')}</button>
          </div>
          {msg && <p class={'hint ' + (msg.kind === 'bad' ? 'bad' : 'good')} role="status">{msg.text}</p>}
        </section>
      </div>
    </dialog>
  );
}
