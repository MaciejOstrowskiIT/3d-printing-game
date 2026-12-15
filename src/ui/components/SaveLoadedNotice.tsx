import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import { t } from '../i18n';
import { SAVE_LOADED_MS, closeSaveLoadedNotice, saveLoadedNotice } from '../saveLoadedNotice';
import { screen } from '../store';
import { useModalDialog } from './common';

/** Self-closing confirmation modal shown after a save is imported (#570). */
export function SaveLoadedNotice() {
  const open = saveLoadedNotice.value;
  const onTitle = screen.value === 'title';
  const modalRef = useRef<HTMLDialogElement>(null);
  const boxRef = useRef<HTMLDivElement>(null);
  const titleRef = useRef<HTMLHeadingElement>(null);
  const remainingRef = useRef(SAVE_LOADED_MS);
  const lastStartRef = useRef<number | null>(null);
  const timersRef = useRef<{ close: number; step: number }>({ close: 0, step: 0 });
  const flagsRef = useRef({ hover: false, focus: false, press: false });
  const [paused, setPaused] = useState(false);
  const [remaining, setRemaining] = useState(SAVE_LOADED_MS);

  const stopTimers = () => {
    clearTimeout(timersRef.current.close);
    clearInterval(timersRef.current.step);
    timersRef.current = { close: 0, step: 0 };
  };

  const startTimers = () => {
    stopTimers();
    if (remainingRef.current <= 0) {
      closeSaveLoadedNotice();
      return;
    }
    lastStartRef.current = Date.now();
    timersRef.current.close = window.setTimeout(() => {
      stopTimers();
      lastStartRef.current = null;
      remainingRef.current = 0;
      setRemaining(0);
      closeSaveLoadedNotice();
    }, remainingRef.current);
    timersRef.current.step = window.setInterval(() => {
      if (lastStartRef.current === null) return;
      const now = Date.now();
      remainingRef.current = Math.max(0, remainingRef.current - (now - lastStartRef.current));
      lastStartRef.current = now;
      setRemaining(remainingRef.current);
      if (remainingRef.current <= 0) {
        stopTimers();
        lastStartRef.current = null;
        closeSaveLoadedNotice();
      }
    }, 1000);
  };

  const updatePause = (patch: Partial<typeof flagsRef.current>) => {
    Object.assign(flagsRef.current, patch);
    const nextPaused = flagsRef.current.hover || flagsRef.current.focus || flagsRef.current.press;
    setPaused(nextPaused);
    if (!saveLoadedNotice.peek()) return;
    if (nextPaused) {
      if (lastStartRef.current !== null) {
        const elapsed = Math.max(0, Date.now() - lastStartRef.current);
        remainingRef.current = Math.max(0, remainingRef.current - elapsed);
        lastStartRef.current = null;
        stopTimers();
        setRemaining(remainingRef.current);
      }
    } else if (lastStartRef.current === null) {
      startTimers();
    }
  };

  useModalDialog(modalRef, open);
  useLayoutEffect(() => {
    if (!open) return;
    return () => {
      if (screen.peek() === 'title') {
        document.querySelector<HTMLElement>('.title-actions .pbtn')?.focus({ preventScroll: true });
      }
    };
  }, [open]);

  useEffect(() => {
    if (!open) {
      stopTimers();
      lastStartRef.current = null;
      flagsRef.current = { hover: false, focus: false, press: false };
      return;
    }
    remainingRef.current = SAVE_LOADED_MS;
    lastStartRef.current = null;
    flagsRef.current = { hover: false, focus: false, press: false };
    setPaused(false);
    setRemaining(SAVE_LOADED_MS);
    startTimers();

    const box = boxRef.current;
    const onPointerEnter = (e: Event) => {
      if ((e as PointerEvent).pointerType !== 'touch') updatePause({ hover: true });
    };
    const onPointerLeave = (e: Event) => {
      if ((e as PointerEvent).pointerType !== 'touch') updatePause({ hover: false });
    };
    const onPointerDown = () => updatePause({ press: true });
    const onRelease = () => updatePause({ press: false });
    const onFocusIn = (e: FocusEvent) => {
      if (e.target instanceof Node && e.target !== titleRef.current && box?.contains(e.target)) {
        updatePause({ focus: true });
      }
    };
    const onFocusOut = (e: FocusEvent) => {
      const next = e.relatedTarget;
      const inside = next instanceof Node && next !== titleRef.current && !!box?.contains(next);
      updatePause({ focus: inside });
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        closeSaveLoadedNotice();
      }
    };

    box?.addEventListener('pointerenter', onPointerEnter);
    box?.addEventListener('pointerleave', onPointerLeave);
    box?.addEventListener('pointerdown', onPointerDown);
    box?.addEventListener('focusin', onFocusIn);
    box?.addEventListener('focusout', onFocusOut);
    window.addEventListener('pointerup', onRelease);
    window.addEventListener('pointercancel', onRelease);
    window.addEventListener('mouseup', onRelease);
    window.addEventListener('touchend', onRelease);
    window.addEventListener('touchcancel', onRelease);
    window.addEventListener('blur', onRelease);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      stopTimers();
      lastStartRef.current = null;
      box?.removeEventListener('pointerenter', onPointerEnter);
      box?.removeEventListener('pointerleave', onPointerLeave);
      box?.removeEventListener('pointerdown', onPointerDown);
      box?.removeEventListener('focusin', onFocusIn);
      box?.removeEventListener('focusout', onFocusOut);
      window.removeEventListener('pointerup', onRelease);
      window.removeEventListener('pointercancel', onRelease);
      window.removeEventListener('mouseup', onRelease);
      window.removeEventListener('touchend', onRelease);
      window.removeEventListener('touchcancel', onRelease);
      window.removeEventListener('blur', onRelease);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  const close = () => closeSaveLoadedNotice();
  const ratio = Math.max(0, Math.min(1, remaining / SAVE_LOADED_MS));

  return (
    <dialog
      ref={modalRef}
      class="modal save-loaded"
      aria-labelledby="save-loaded-title"
      aria-describedby="save-loaded-body"
      onCancel={e => { e.preventDefault(); close(); }}
      onClick={e => { if (e.target === e.currentTarget) close(); }}
    >
      {open && (
        <div
          ref={boxRef}
          class="modal-box"
          data-paused={paused || undefined}
          onMouseEnter={() => updatePause({ hover: true })}
          onMouseLeave={() => updatePause({ hover: false })}
          onPointerDown={() => updatePause({ press: true })}
          onTouchStart={() => updatePause({ press: true })}
        >
          <div class="ch">
            <h2 id="save-loaded-title" ref={titleRef} tabIndex={-1} autofocus>{t('saveLoadedTitle')}</h2>
            <button class="x" onClick={close} aria-label={t('sClose')}>×</button>
          </div>
          <p id="save-loaded-body" role="status">{onTitle ? t('saveLoadedMenu') : t('saveLoadedGame')}</p>
          <div class="meter save-loaded-bar" aria-hidden="true">
            <i style={{ transform: `scaleX(${ratio})` }} />
          </div>
          <div class="ctl">
            <button class="btn-main" onClick={close}>{t('saveLoadedOk')}</button>
          </div>
        </div>
      )}
    </dialog>
  );
}
