import { useLayoutEffect, useRef } from 'preact/hooks';
import { TREE } from '../../../content/tree';
import { freePts } from '../../../core/formulas';
import { nextResearch, nodeStatus } from '../../../systems/research';
import { fmt, li, t } from '../../i18n';
import { newContent } from '../../newContent';
import { act, game, useS } from '../../store';
import { useShown } from '../../uiClock';
import { Meter } from '../common';
import { goToResearch } from '../hud/goTo';
import { NewContentDot, NewContentText } from '../hud/newContentDot';
import { Fold } from '../workshop/fold';
import { nodeProgress } from './nodeProgress';
import { costText } from './tree';

/** The next few research nodes, shown in the Workshop so progression is visible without opening the tree. */
export function ResearchPreview({ accordion = false }: { accordion?: boolean }) {
  const v = useS(s => {
    const picks = nextResearch(s, 3);
    return {
      picks, fp: freePts(s), ready: TREE.filter(n => nodeStatus(s, n) === 'ready').length,
    };
  });
  // Keep surviving suggestions in their previous slots as affordability changes.
  const previousSlots = useRef<string[]>([]);
  const remaining = [...v.picks];
  const slots = Array.from({ length: v.picks.length }, (_, index) => {
    const retained = remaining.findIndex(pick => pick.node.id === previousSlots.current[index]);
    return retained < 0 ? undefined : remaining.splice(retained, 1)[0];
  });
  const picks = slots.map(pick => pick ?? remaining.shift()!);
  useLayoutEffect(() => { previousSlots.current = picks.map(pick => pick.node.id); });

  // Progress text and percentages follow the display clock; a row turning ready (its buy button) does not wait.
  const rows = picks.map(({ node: n, status, need }) => {
    const val = n.need ? Math.floor(n.need.value(game.s)) : 0;
    const prog = status === 'avail' ? nodeProgress(game.s, n) : null;
    const info = status === 'ready' ? costText(n)
      : status === 'need' && n.need ? t('needs', n.need.label[li()], fmt(val), fmt(n.need.target))
      : (prog?.text ?? '');
    const pct = status === 'need' ? 100 * need : (prog?.pct ?? 100);
    return { n, status, memoryShort: prog?.memoryShort ?? false, info, pct };
  });
  const shown = useShown(Object.fromEntries(rows.map(r => [r.n.id, r])));
  if (!picks.length && v.fp < 1) return null;
  const fresh = newContent.value.research;
  const treeLink = <button class="rp-all" onClick={goToResearch}>{t('rpAll')} →</button>;
  const body = (
    <>
      <div class="rp-points">
        <span><span class="rp-long">{t('rpPoints', fmt(v.fp))}</span><span class="rp-short">{t('rpPointsShort', fmt(v.fp))}</span></span>
        <span class="pts"><button disabled={v.fp < 1} onClick={() => act('proc1')}>{t('rpProc')}</button><button disabled={v.fp < 1} onClick={() => act('mem1')}>{t('rpMemBtn')}</button></span>
      </div>
      <div class="rp-list">
      {rows.map(row => {
        const { n, status } = row;
        const old = shown[n.id];
        const { info, pct, memoryShort } = old && old.status === status ? old : row;
        return (
          <div key={n.id} class={'rp-row ' + status}>
            <div class="it">
              <b>{n.n[li()]}</b>
              <small class="rp-desc">{n.d[li()]}</small>
              <Meter pct={status === 'ready' ? 100 : pct} />
              <small class={'rp-info' + (memoryShort ? ' bad' : '')}>{info}</small>
            </div>
            {status === 'ready'
              ? <button class="buy ok" onClick={() => act(`t:${n.id}`)}>{t('rpBuy')}</button>
              : <span class="rp-pct">{fmt(Math.floor(pct))}%</span>}
          </div>
        );
      })}
      </div>
    </>
  );
  if (accordion) return (
    <Fold id="research" class="wide rprev" title={t('rpTitle')} summary={t('foldResearch', v.ready)}
      startOpen={v.ready > 0 || v.fp >= 1} badge={fresh && <NewContentDot />}>
      <div class="head rp-head">{treeLink}</div>
      {body}
    </Fold>
  );
  return (
    <section class="card wide rprev">
      <div class="head rp-head">
        <h2>
          {t('rpTitle')}
          {/* Phones show only the count, so the title and the tree link share one line. */}
          <span class={'rp-badge' + (fresh ? ' new-ready' : '')} aria-hidden={!v.ready} title={t('rpReady', fmt(v.ready))}>
            <span class="rp-long">{t('rpReady', fmt(v.ready))}</span><span class="rp-short">{fmt(v.ready)}</span>
          </span>
          {fresh && <NewContentText />}
        </h2>
        {treeLink}
      </div>
      {body}
    </section>
  );
}
