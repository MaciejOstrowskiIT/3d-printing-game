import { useLayoutEffect, useRef, useState } from 'preact/hooks';
import { EXPORT_PREFIX, exportSave, importSave } from '../../core/save';
import { t } from '../i18n';
import { platform } from '../platform';
import { currentSave, dialog, requestSaveImport, useS } from '../store';
import { useModalDialog } from './common';
import { SaveTransfer } from './SaveTransfer';

type Msg = { kind: 'ok' | 'bad'; text: string } | null;

/** Export the save as a text code (copy or download) and import one from text or a file. */
export function SaveDialog() {
  const open = dialog.value === 'save';
  const [code, setCode] = useState('');
  const [input, setInput] = useState('');
  const [msg, setMsg] = useState<Msg>(null);
  const [copied, setCopied] = useState(false);
  const [copyFailed, setCopyFailed] = useState(false);
  const fileRead = useRef(0);
  const modalRef = useRef<HTMLDialogElement>(null);
  const activeSave = useS(currentSave);

  useModalDialog(modalRef, open, () => {
    setInput(''); setMsg(null); setCopied(false); setCopyFailed(false);
  }, () => {
    fileRead.current++;
  });
  useLayoutEffect(() => { if (open) setCode(exportSave(activeSave)); }, [open, activeSave]);

  const close = () => { dialog.value = null; };
  const copy = async () => {
    try { await navigator.clipboard.writeText(code); setCopyFailed(false); setCopied(true); setTimeout(() => setCopied(false), 2000); }
    catch {
      // Blocked in some portal iframes. Say so instead of leaving a half-selected code that looks copied.
      setCopyFailed(true);
      (document.getElementById('save-code') as HTMLTextAreaElement | null)?.select();
    }
  };
  const download = () => {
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
  const load = () => {
    const s = importSave(input);
    // A code with our prefix that does not decode was almost always cut off on the way (chat apps, phone clipboards).
    if (!s) { setMsg({ kind: 'bad', text: t(input.trim().startsWith(EXPORT_PREFIX) ? 'sTruncated' : 'sBad') }); return; }
    setMsg(null);
    requestSaveImport(s, () => setMsg({ kind: 'ok', text: t('sOk') }));
  };

  return (
    <dialog ref={modalRef} class="modal" aria-labelledby="save-title" onCancel={e => { e.preventDefault(); close(); }} onClick={e => { if (e.target === e.currentTarget) close(); }}>
      <div class="modal-box">
        <div class="ch"><h2 id="save-title">{t('sTitle')}</h2><button autofocus class="x" onClick={close} aria-label={t('sClose')}>×</button></div>
        <p class="hint">{t(platform.name === 'crazygames' ? 'sAccountHint' : 'sDeviceHint')}</p>

        <SaveTransfer open={open} save={activeSave} />

        <h3>{t('sExport')}</h3>
        <p class="hint">{t('sExportHint')}</p>
        <textarea id="save-code" aria-label={t('sExport')} readOnly value={code} rows={3} onFocus={e => (e.currentTarget as HTMLTextAreaElement).select()} />
        <div class="ctl"><button class="btn-main" onClick={copy}>{copied ? t('sCopied') : t('sCopy')}</button><button onClick={download}>{t('sDownload')}</button></div>
        {copyFailed && <p class="hint bad" role="status">{t('sCopyFail')}</p>}

        <h3>{t('sImport')}</h3>
        <p class="hint">{t('sImportHint')}</p>
        <textarea aria-label={t('sImport')} value={input} rows={3} placeholder={t('sImportPh')} onInput={e => { fileRead.current++; setInput((e.currentTarget as HTMLTextAreaElement).value); setMsg(null); }} />
        <div class="ctl">
          <label class="file-btn"><input type="file" accept=".txt,.json,text/plain,application/json" onChange={fromFile} />{t('sFile')}</label>
          <button class="btn-main" disabled={!input.trim()} onClick={load}>{t('sLoad')}</button>
        </div>
        {msg && <p class={'hint ' + (msg.kind === 'bad' ? 'bad' : 'good')} role="status">{msg.text}</p>}
      </div>
    </dialog>
  );
}
