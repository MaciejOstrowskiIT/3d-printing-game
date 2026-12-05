import { useEffect, useState } from 'preact/hooks';
import { importSave, serialize } from '../../core/save';
import type { Transfer, TransferError } from '../../platform/transfer';
import { formatCode } from '../../platform/transferCode';
import { track } from '../analytics';
import { localTime, t, type Key } from '../i18n';
import { portableSave, requestSaveImport, useS } from '../store';
import { transfer as defaultTransfer } from '../transfer';

/** Player-facing text for each transfer failure; also used by the long-code field when it gets a short code. */
export const TRANSFER_ERRORS: Record<TransferError, Key> = {
  offline: 'stOffline',
  notFound: 'stNotFound',
  badCode: 'stBadCode',
  busy: 'stBusy',
  failed: 'stFailed',
};

type Msg = { kind: 'ok' | 'bad'; text: string } | null;

/** "Move to another device" in the Save dialog (issue #365): a short code that moves the save through the transfer worker.
 *  Renders nothing when the build has no VITE_TRANSFER_ENDPOINT. */
export function SaveTransfer({ open, client = defaultTransfer }: { open: boolean; client?: Transfer }) {
  const [issuedCode, setCode] = useState<{ code: string; expiresAt: number } | null>(null);
  const canExport = useS(() => portableSave() !== null);
  const code = canExport ? issuedCode : null;
  const [creating, setCreating] = useState(false);
  const [createErr, setCreateErr] = useState<TransferError | null>(null);
  const [copied, setCopied] = useState(false);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [msg, setMsg] = useState<Msg>(null);
  const [now, setNow] = useState(Date.now());

  useEffect(() => {
    if (open) return;
    setCode(null); setCreateErr(null); setCopied(false); setInput(''); setMsg(null);
  }, [open]);
  // Re-render now and then so the code switches to "expired" on its own.
  useEffect(() => {
    if (!code) return;
    setNow(Date.now());
    const id = setInterval(() => setNow(Date.now()), 15_000);
    return () => clearInterval(id);
  }, [code]);

  if (!client.enabled) return null;

  const expired = !!code && now >= code.expiresAt;

  const create = async () => {
    const save = portableSave();
    if (!save) return;
    setCreating(true); setCreateErr(null); setCopied(false);
    const r = await client.create(serialize(save));
    setCreating(false);
    if (r.ok) { setCode(r.value); setNow(Date.now()); track('save_transfer', { step: 'create' }); }
    else { setCode(null); setCreateErr(r.error); }
  };
  const copy = async () => {
    if (!portableSave() || !code) return;
    try { await navigator.clipboard.writeText(formatCode(code.code)); setCopied(true); setTimeout(() => setCopied(false), 2000); }
    catch { /* the code is short enough to read off the screen */ }
  };
  const redeem = async () => {
    setLoading(true); setMsg(null);
    const r = await client.redeem(input);
    setLoading(false);
    if (!r.ok) { setMsg({ kind: 'bad', text: t(TRANSFER_ERRORS[r.error]) }); return; }
    const s = importSave(r.value);
    if (!s) { setMsg({ kind: 'bad', text: t('sBad') }); return; }
    track('save_transfer', { step: 'redeem' });
    requestSaveImport(s, () => setMsg({ kind: 'ok', text: t('sOk') }));
  };

  return (
    <section class="save-transfer" aria-labelledby="save-transfer-title">
      <h3 id="save-transfer-title">{t('stTitle')}</h3>
      <p class="hint">{t('stHint')}</p>
      {code && !expired ? (
        <div class="transfer-code">
          <output aria-live="polite" lang="en">{formatCode(code.code)}</output>
          <span class="hint">{t('stValid', localTime(code.expiresAt))}</span>
        </div>
      ) : expired ? <p class="hint">{t('stExpired')}</p> : null}
      <div class="ctl">
        {code && !expired
          ? <button class="btn-main" onClick={copy}>{copied ? t('sCopied') : t('stCopy')}</button>
          : <button class="btn-main" disabled={creating || !canExport} onClick={create}>{creating ? t('stCreating') : t('stCreate')}</button>}
      </div>
      {createErr && canExport && <p class="hint bad" role="status">{t(TRANSFER_ERRORS[createErr])}</p>}

      <form class="transfer-redeem" onSubmit={e => { e.preventDefault(); if (input.trim() && !loading) void redeem(); }}>
        <label for="transfer-input">{t('stEnter')}</label>
        <div class="ctl">
          <input id="transfer-input" type="text" value={input} placeholder={t('stPh')} maxLength={12}
            autoComplete="off" autoCapitalize="characters" autoCorrect="off" spellcheck={false} inputMode="text"
            onInput={e => { setInput((e.currentTarget as HTMLInputElement).value); setMsg(null); }} />
          <button type="submit" class="btn-main" disabled={!input.trim() || loading}>{loading ? t('stLoading') : t('sLoad')}</button>
        </div>
      </form>
      {msg && <p class={'hint ' + (msg.kind === 'bad' ? 'bad' : 'good')} role="status">{msg.text}</p>}
    </section>
  );
}
