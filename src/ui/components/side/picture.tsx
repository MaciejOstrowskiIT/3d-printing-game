import { useEffect, useRef, useState } from 'preact/hooks';
import { fmt, prefs, setPrefs, t } from '../../i18n';
import { buildRoom, roomPrinterCount, roomSignature, type Stage } from '../../scene/room';
import { roomActivity, specialPrinterCount } from '../../scene/roomPrinters';
import { mountPrinter } from '../../scene/printer';
import { animateRoom, type RoomMotion } from '../../scene/roomMotion';
import { game, printedListeners, useS, ver } from '../../store';
import { PrintProgress } from './printControls';

const STAGE_KEY = { garage: 'stGarage', shop: 'stShop', hall: 'stHall', space: 'stSpace' } as const;

/** Sidebar picture: isometric floor and printer close-up. The smaller view is a corner inset; clicking it swaps them. */
export function Picture({ onToggleExpand }: { onToggleExpand: () => void }) {
  const closeRef = useRef<SVGSVGElement>(null);
  const roomRef = useRef<SVGSVGElement>(null);
  const [info, setInfo] = useState<{ stage: Stage; hidden: number }>({ stage: 'garage', hidden: 0 });
  const canRoom = useS(s => s.ph === 2 || s.auto > 0 || s.farm > 0 || specialPrinterCount(s) > 0);
  const sig = useS(roomSignature);
  const activity = useS(roomActivity);
  const counts = useS(s => s.ph === 2 ? `${s.drones}/${s.fabs}` : roomPrinterCount(s));
  const lang = prefs.value.lang;
  const view = !canRoom ? 'close' : prefs.value.view ?? 'room';

  useEffect(() => {
    // Let game updates refresh the parked printer when its animation loop is paused.
    const p = mountPrinter(closeRef.current!, () => { void ver.value; return game.s; });
    const feed = (share: number) => p.feed(share);
    printedListeners.add(feed);
    return () => { printedListeners.delete(feed); p.destroy(); };
  }, []);

  const motion = useRef<RoomMotion | null>(null);
  useEffect(() => {
    const m = motion.current = animateRoom(roomRef.current!);
    return () => { m.destroy(); motion.current = null; };
  }, []);

  useEffect(() => {
    if (canRoom && roomRef.current) { setInfo(buildRoom(roomRef.current, game.s)); motion.current?.rescan(); }
  }, [sig, canRoom]);

  // The floor's animations pause while it is scrolled out of view (phones), so they cost nothing there.
  const [onScreen, setOnScreen] = useState(typeof IntersectionObserver !== 'function');
  useEffect(() => {
    if (typeof IntersectionObserver !== 'function' || !roomRef.current) return;
    const io = new IntersectionObserver(entries => setOnScreen(entries[entries.length - 1].isIntersecting));
    io.observe(roomRef.current);
    return () => io.disconnect();
  }, []);
  useEffect(() => { motion.current?.set({ activity, onScreen }); }, [activity, onScreen]);

  const s = game.s;
  const cap = info.stage === 'space'
    ? t('capS', t('stSpace'), fmt(s.drones), fmt(s.fabs))
    : t('capP', t(STAGE_KEY[info.stage]), fmt(roomPrinterCount(s)));
  void counts; void lang;

  const click = (which: 'room' | 'close') => () => {
    if (canRoom && view !== which) setPrefs({ view: which });
    else onToggleExpand();
  };
  const onKey = (which: 'room' | 'close') => (e: KeyboardEvent) => {
    if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); click(which)(); }
  };

  return (
    <figure class="pic">
      <svg id="roomSvg" ref={roomRef} viewBox="0 0 320 240" role="button" tabIndex={canRoom ? 0 : -1} aria-label={cap} hidden={!canRoom}
        class={(canRoom && view === 'close' ? 'inset' : '')} onClick={click('room')} onKeyDown={onKey('room')} />
      <svg ref={closeRef} viewBox="0 0 320 240" role="button" tabIndex={0} aria-label={t('capPrinter')}
        class={canRoom && view === 'room' ? 'inset' : ''} onClick={click('close')} onKeyDown={onKey('close')} />
      {canRoom && view === 'room' && <span class="cap">{cap}</span>}
      {canRoom && view === 'room' && info.hidden > 0 && <span class="more">+{fmt(info.hidden)}</span>}
      {/* Over the picture, not a row of the card: showing or hiding it never moves the Print button (#575). */}
      <PrintProgress />
    </figure>
  );
}
