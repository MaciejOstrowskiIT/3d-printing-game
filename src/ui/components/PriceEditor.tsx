import type { ComponentChildren } from 'preact';
import { useEffect, useId, useRef, useState } from 'preact/hooks';
import { MODEL } from '../../content/models';
import { stockPrice } from '../../systems/inventory';
import { editDecimal, fmt, money, t } from '../i18n';
import { act, useS } from '../store';
import {
  bestPrice, incomeAt, presetOf, presetPrices, PRESETS, priceAtPosition, salesAt, sliderMinimum, sliderPosition,
  sliderStep, SLIDER_RANGE, type Market, type PresetId,
} from './workshop/salesForecast';

const PERCENT_STEPS = [1, 5];
const PRESET_LABEL: Record<PresetId, () => string> = {
  cheap: () => t('presetCheap'),
  best: () => t('presetBest'),
  premium: () => t('presetPremium'),
};

interface Props {
  id: string;
  /** The model's market on the display clock (salesForecast.marketOf). */
  market: Market;
  /** Dynamic pricing is researched: the Manual / Auto switch shows. */
  autoOwned: boolean;
  /** Dynamic pricing sets the price now: every control stays in place (no layout shift) but only the switch works. */
  auto: boolean;
  /** Filament cost of one piece. */
  cost: number;
  advice?: ComponentChildren;
}

/** Price of one model. Every control shows what the price does: the slider has the best price in its middle, the
 *  forecast under it gives sales and income per minute at the price set now next to the income at the best price,
 *  quick prices jump to cheap / best / premium, ±1% and ±5% fine-tune, and the field takes an exact price. */
export function PriceEditor({ id, market, autoOwned, auto, cost, advice }: Props) {
  const price = useS(s => stockPrice(s, id) * MODEL[id].seconds);
  const [draft, setDraft] = useState<string | null>(null);
  const [invalid, setInvalid] = useState(false);
  const [focused, setFocused] = useState(false);
  const [sliderDraft, setSliderDraft] = useState<{ best: number; position: number } | null>(null);
  const slider = useRef<HTMLInputElement>(null);
  const sliderPointer = useRef<number | null>(null);
  const inputId = useId();
  const errorId = useId();
  const endsId = useId();
  const display = focused ? editDecimal(price) : fmt(price, 2);
  const reset = () => { setDraft(null); setInvalid(false); };
  const setCents = (cents: number) => { if (act(`price:${id}:set:${cents}`)) reset(); };

  // The market comes from the display clock, the price straight from the state: a click shows its forecast at once
  // (demand at another price is exact, see salesForecast.demandAt).
  const best = bestPrice(market);
  const preset = presetOf(price, best);
  const presets = best === null ? PRESETS.map(p => ({ id: p.id, price: null })) : presetPrices(best);
  // A focused or dragged slider keeps its own position and price scale until the interaction ends.
  const sliderBest = sliderDraft?.best ?? best;
  const position = sliderDraft?.position ?? (best === null ? 0 : sliderPosition(price, best));
  const minimum = sliderBest === null ? -SLIDER_RANGE : sliderMinimum(sliderBest);
  const startSlider = (input: HTMLInputElement) => {
    if (auto || best === null) return;
    const position = input.valueAsNumber;
    setSliderDraft(draft => draft ?? { best, position });
  };
  useEffect(() => {
    const releaseSlider = (event: PointerEvent) => {
      if (sliderPointer.current !== event.pointerId) return;
      sliderPointer.current = null;
      if (document.activeElement !== slider.current) setSliderDraft(null);
    };
    window.addEventListener('pointerup', releaseSlider);
    window.addEventListener('pointercancel', releaseSlider);
    return () => {
      window.removeEventListener('pointerup', releaseSlider);
      window.removeEventListener('pointercancel', releaseSlider);
    };
  }, []);

  const submit = (event: Event) => {
    event.preventDefault();
    if (draft === null || auto) return;
    const text = draft.trim().replace(/^\$\s*|\s*zł$/gi, '');
    const cents = Math.round(Number(text.replace(',', '.')) * 100);
    if (!/^\d+(?:[.,]\d{1,2})?$/.test(text) || !act(`price:${id}:set:${cents}`)) {
      setInvalid(true);
      return;
    }
    reset();
  };

  return (
    <div class={'price-editor' + (auto ? ' auto' : '')}>
      {autoOwned && (
        <div class="price-mode" role="group" aria-label={t('priceMode')}>
          <button type="button" aria-pressed={!auto} onClick={() => act('am:autocena:0')}>{t('priceManual')}</button>
          <button type="button" aria-pressed={auto} onClick={() => act('am:autocena:1')}>{t('priceAuto')}</button>
        </div>
      )}
      <form class="price-form" onSubmit={submit}>
        <div class="price-caption">
          <label for={inputId}>{t('price')}</label>{advice}
          <span class="price-cost">{t('priceCost', money(cost))}</span>
        </div>
        <input id={inputId} type="text" inputMode="decimal" value={draft ?? display} disabled={auto}
          onFocus={() => setFocused(true)} onBlur={() => setFocused(false)}
          aria-invalid={invalid} aria-describedby={invalid ? errorId : undefined}
          onInput={event => { setDraft(event.currentTarget.value); setInvalid(false); }}
          onKeyDown={event => { if (event.key === 'Escape') reset(); }} />
        <button type="submit" disabled={auto || draft === null}>{t('priceApply')}</button>
      </form>
      {invalid && <p id={errorId} class="hint bad" role="alert">{t('priceInvalid')}</p>}

      <div class="price-slider">
        <input ref={slider} type="range" min={minimum} max={SLIDER_RANGE}
          step={sliderBest === null ? 1 : sliderStep(sliderBest)} value={position}
          disabled={auto || sliderBest === null} aria-label={t('priceSlider')} aria-valuetext={money(price)}
          aria-describedby={endsId}
          onFocus={event => startSlider(event.currentTarget)}
          onBlur={() => { if (sliderPointer.current === null) setSliderDraft(null); }}
          onPointerDown={event => {
            if (event.button !== 0 || sliderPointer.current !== null) return;
            sliderPointer.current = event.pointerId;
            startSlider(event.currentTarget);
          }}
          onInput={event => {
            if (auto || sliderBest === null) return;
            const position = event.currentTarget.valueAsNumber;
            setSliderDraft(draft => draft && { ...draft, position });
            setCents(Math.round(priceAtPosition(position, sliderBest) * 100));
          }} />
        {minimum < 0 && <span class="price-best-mark" aria-hidden="true">{t('priceBestMark')}</span>}
        <div class="price-ends" id={endsId}>
          <span>{t('priceCheaperEnd')}</span><span>{t('pricePricierEnd')}</span>
        </div>
      </div>

      <dl class="price-forecast">
        <div><dt>{t('forecastSells')}</dt><dd>{fmt(salesAt(market, price), 1)}</dd></div>
        <div><dt>{t('forecastIncome')}</dt><dd>{money(incomeAt(market, price))}</dd></div>
        <div class={preset === 'best' ? 'at-best' : undefined}>
          <dt>{t('forecastBest')}</dt>
          <dd>{best === null ? t('forecastNoBest') : money(incomeAt(market, best))}</dd>
        </div>
      </dl>

      <div class="price-presets" role="group" aria-label={t('presetGroup')}>
        {presets.map(p => (
          <button type="button" key={p.id} class={'preset-' + p.id} aria-pressed={preset === p.id}
            disabled={auto || p.price === null} onClick={() => { if (p.price !== null) setCents(Math.round(p.price * 100)); }}>
            <b>{PRESET_LABEL[p.id]()}</b>
            <small>{p.price === null ? '–' : money(p.price)}</small>
          </button>
        ))}
      </div>

      {/* Cheaper on the left, pricier on the right, smallest steps meeting in the middle. */}
      <div class="price-adjustments" role="group" aria-label={t('priceRelative')} style={{ '--n': PERCENT_STEPS.length }}>
        {([-1, 1] as const).map(direction => (
          <div class={'price-side ' + (direction < 0 ? 'down' : 'up')} key={direction}>
            {(direction < 0 ? [...PERCENT_STEPS].reverse() : PERCENT_STEPS).map(step => (
              <button type="button" key={step} disabled={auto}
                aria-label={t(direction < 0 ? 'priceDecrease' : 'priceIncrease', `${fmt(step)}%`)}
                onClick={() => { if (act(`price:${id}:percent:${direction * step}`)) reset(); }}>
                {direction < 0 ? '−' : '+'}{fmt(step)}%
              </button>
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}
