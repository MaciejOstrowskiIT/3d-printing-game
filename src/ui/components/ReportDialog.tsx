import { useEffect, useRef, useState } from 'preact/hooks';
import { REPORT_MAX, REPORT_MIN } from '../../platform/report';
import { fmt, prefs, t } from '../i18n';
import { reporter } from '../report';
import { imageFromClipboard, prepareScreenshot, type PrepareScreenshotFailure, type PreparedScreenshot } from '../reportImage';
import { game, dialog, pageVisible } from '../store';
import { useModalDialog } from './common';

type Status = 'idle' | 'sending' | 'sent' | 'short' | 'failed';

/** Free-text bug reports with an optional screenshot attachment and a cooldown after successful submission. */
export function ReportDialog() {
  const open = dialog.value === 'report';
  const visible = pageVisible.value;
  const available = reporter.available;
  const canAttach = reporter.attachments;
  const [text, setText] = useState('');
  const [status, setStatus] = useState<Status>('idle');
  const [wait, setWait] = useState(0);
  const [image, setImage] = useState<PreparedScreenshot | null>(null);
  const [imageBusy, setImageBusy] = useState(false);
  const [imageError, setImageError] = useState<PrepareScreenshotFailure | null>(null);
  const imageJob = useRef(0);
  const modalRef = useRef<HTMLDialogElement>(null);

  useModalDialog(modalRef, open, () => {
    setWait(Math.ceil(reporter.wait() / 1000));
  });
  useEffect(() => {
    if (!open || !visible || wait <= 0) return;
    const remaining = Math.ceil(reporter.wait() / 1000);
    if (remaining !== wait) { setWait(remaining); return; }
    const id = setTimeout(() => setWait(Math.ceil(reporter.wait() / 1000)), 1000);
    return () => clearTimeout(id);
  }, [open, visible, wait]);

  const sending = status === 'sending';
  const close = () => { dialog.value = null; };

  const attachFile = async (file: Blob) => {
    const job = ++imageJob.current;
    setImageBusy(true);
    setImageError(null);
    if (status === 'sent' || status === 'failed') setStatus('idle');
    const res = await prepareScreenshot(file);
    if (job !== imageJob.current) return;
    setImageBusy(false);
    if (res.ok) {
      setImage(res.image);
    } else {
      setImage(null);
      setImageError(res.reason);
    }
  };

  const onFileChange = (e: Event) => {
    const picker = e.currentTarget as HTMLInputElement;
    const file = picker.files?.[0];
    if (!file) return;
    picker.value = '';
    void attachFile(file);
  };

  const onPaste = (e: ClipboardEvent) => {
    if (!canAttach || sending) return;
    const file = imageFromClipboard(e.clipboardData);
    if (!file) return;
    e.preventDefault();
    void attachFile(file);
  };

  const removeImage = () => {
    imageJob.current++;
    setImageBusy(false);
    setImage(null);
    setImageError(null);
  };

  const submit = async (e: Event) => {
    e.preventDefault();
    if (status === 'sending' || imageBusy || !reporter.available) return;
    setStatus('sending');
    const s = game.s;
    const r = await reporter.send(text, {
      lang: prefs.value.lang, build: __BUILD__, min: Math.floor(s.play / 60), line: s.meta.runs + 1, goal: s.goal, phase: s.ph,
      view: `${innerWidth}x${innerHeight}`,
    }, canAttach ? image : null);
    if (r.ok) {
      imageJob.current++;
      setText('');
      setImage(null);
      setImageError(null);
      setWait(Math.ceil(reporter.wait() / 1000));
      setStatus('sent');
    } else {
      if (r.reason === 'busy') return;
      if (r.reason === 'cooldown') setWait(Math.ceil(r.waitMs / 1000));
      setStatus(r.reason === 'short' || r.reason === 'failed' ? r.reason : 'idle');
    }
  };

  const imageMsg = imageError === 'too_large' ? t('rImageTooLarge') : imageError === 'invalid' ? t('rImageInvalid') : '';
  const message = status === 'sent' ? t('rSent')
    : !available ? t(reporter.viaAnalytics ? 'rConsentRequired' : 'rUnavailable')
    : status === 'failed' ? t('rFailed')
    : status === 'short' ? t('rShort', REPORT_MIN)
    : imageMsg;

  return (
    <dialog ref={modalRef} class="modal" aria-labelledby="report-title" onCancel={e => { e.preventDefault(); close(); }} onClick={e => { if (e.target === e.currentTarget) close(); }}>
      <form class="modal-box" onSubmit={submit} onPaste={onPaste}>
        <div class="ch"><h2 id="report-title">{t('rTitle')}</h2><button type="button" class="x" onClick={close} aria-label={t('sClose')}>×</button></div>
        <p class="hint">{t('rHint')}</p>
        <textarea class="report-text" aria-label={t('rField')} placeholder={t('rPh')} rows={5} maxLength={REPORT_MAX} value={text} readOnly={sending} autofocus
          onInput={e => { setText((e.currentTarget as HTMLTextAreaElement).value); if (status !== 'idle') setStatus('idle'); }} />
        <div class="count-row"><span class={'chars' + (text.length >= REPORT_MAX * 0.9 ? ' near' : '')} aria-live="off">{fmt(text.length)}/{fmt(REPORT_MAX)}</span></div>
        {canAttach && (
          <div class="report-shot">
            {image ? (
              <div class="report-preview">
                <img class="report-preview-img" src={image.dataUrl} alt={t('rPreviewAlt')} width={image.width} height={image.height} />
                <span class="report-preview-meta">{t('rPreviewMeta', image.width, image.height, Math.max(1, Math.round(image.bytes / 1024)))}</span>
                <button type="button" class="report-shot-remove" disabled={sending} aria-label={t('rRemoveImage')} onClick={removeImage}>{t('rRemove')}</button>
              </div>
            ) : (
              <div class="report-attach-row">
                <label class="file-btn report-attach-btn">
                  <input type="file" accept="image/*" disabled={sending || imageBusy} onChange={onFileChange} />
                  {imageBusy ? t('rImageBusy') : t('rAttach')}
                </label>
                <p class="hint report-shot-hint">{t('rAttachHint')}</p>
              </div>
            )}
          </div>
        )}
        <div class="report-actions">
          <button type="button" onClick={close}>{t('sClose')}</button>
          <button type="submit" class="btn-main" disabled={!available || sending || imageBusy || wait > 0 || text.trim().length < REPORT_MIN}>
            {sending ? t('rSending') : wait > 0 ? t('rWait', wait) : t('rSend')}
          </button>
        </div>
        {reporter.enabled && <p class="hint report-note">{t('rPrivacy')} {t(reporter.viaAnalytics ? 'rPrivacyAnalytics' : 'rPrivacyEndpoint')}</p>}
        <div class={message ? 'hint report-note' + (imageError && status === 'idle' ? ' bad' : '') : undefined} role="status">{message}</div>
      </form>
    </dialog>
  );
}
