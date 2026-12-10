import { useId } from 'preact/hooks';
import { BAL } from '../../../content/balance';
import { COLORS } from '../../../content/colors';
import { inTrend, trendOn } from '../../../core/formulas';
import { colorName, fmt, li, t } from '../../i18n';
import { act, useS } from '../../store';

/** Dark check mark on light swatches (white, gold), white on the others. */
function checkInk(hex: string) {
  const [r, g, b] = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255)
    .map(c => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.3 ? '#1c1b22' : '#fff';
}

/** Filament colour for the whole shop. Colour is free to switch and applies to every model; its only effect on sales is
 *  the trend: while the trending colour is in use, every model gets BAL.trendBonus more buyers. The trending swatch
 *  carries the bonus, the one in use a check mark and a ring, and the line under them says what to do. It names the
 *  trending colour only, never how long it stays in fashion (#514: no spoilers). Each swatch stacks its colour dot, name
 *  and bonus badge in three rows of their own, so nothing overlaps at any width. */
export function SalesColour() {
  const v = useS(s => ({ col: s.col, trend: s.trend, on: trendOn(s), inT: inTrend(s) }));
  const titleId = useId();
  const bonus = fmt(Math.round((BAL.trendBonus - 1) * 100));
  const hint = !v.on ? t('colourCosmetic', bonus)
    : v.inT ? t('colourOnTrend', bonus)
    : t('colourOffTrend', colorName(v.trend), bonus);
  return (
    <section class="colors sales-colour" aria-labelledby={titleId}>
      <div class="crow"><b id={titleId}>{t('colourTitle')}</b><span>{t('colourScope')}</span></div>
      <div class="sw" role="group" aria-labelledby={titleId}>
        {COLORS.map((c, i) => {
          const hot = v.on && i === v.trend;
          return (
            <button key={i} type="button" aria-pressed={i === v.col} class={hot ? 'hot' : undefined}
              onClick={() => act(`col:${i}`)}>
              <span class="sw-dot" style={{ background: c.c, color: checkInk(c.c) }} aria-hidden="true">{i === v.col ? '✓' : ''}</span>
              <span class="sw-name">{c.n[li()]}</span>
              {hot && <span class="sw-bonus">{t('colourBonus', bonus)}<span class="sr-only"> {t('colourTrending')}</span></span>}
            </button>
          );
        })}
      </div>
      <p class={'hint' + (v.inT ? ' good' : '')}>{hint}</p>
    </section>
  );
}
