import { useRef } from 'preact/hooks';
import { ResearchPreview } from './research/preview';
import { useResearchUnlocked } from './hud/tabs';
import { EXTRA_PRINTER_TYPES } from '../../content/printerTypes';
import { AUTOMATIONS } from '../../content/tree';
import { has } from '../../core/state';
import { qualityUnlocked } from '../../systems/printQuality';
import { typeVisible } from '../../systems/printerTypes';
import { useS } from '../store';
import { PrestigeCard } from './Prestige';
import { Automation } from './workshop/automation';
import { Energy } from './workshop/energy';
import { Investments } from './workshop/investments';
import { FoldModeToggle } from './workshop/fold';
import { Materials } from './workshop/materials';
import { PrintQuality } from './workshop/printQuality';
import { PrinterTypes } from './workshop/printerTypes';
import { ordersShown, OrdersSlot } from './workshop/orders';
import { ProductionLine } from './workshop/productionLine';
import { SalesDialog } from './workshop/sales';
import { Space } from './workshop/space';
import { BeltSurvey } from './workshop/beltSurvey';

/** Power, print quality, specialised printer types and automation: secondary column cards (#516). */
function WorkshopSupport({ farm }: { farm: boolean }) {
  return (
    <div class="workshop-support">
      <div class="workshop-stack">
        {farm && <Energy />}
        <PrintQuality />
        <PrinterTypes />
        <Automation collapsible />
      </div>
    </div>
  );
}

export function Workshop() {
  const v = useS(s => ({
    sp: s.ph === 2, sales: s.goal >= 1, farm: s.farmOn,
    support: s.farmOn || qualityUnlocked(s) || EXTRA_PRINTER_TYPES.some(type => typeVisible(s, type)) || AUTOMATIONS.some(id => has(s, id)),
  }));
  const research = useResearchUnlocked();
  // The Orders card is first in the Workshop, except while the Workshop in which it unlocked stays open: there it
  // appears below the production line, so it does not push the controls down under the pointer (#607).
  const orders = useS(ordersShown);
  const ordersFirst = useRef(orders);
  if (!orders) ordersFirst.current = false;

  if (v.sp) return (
    <div>
      <div class="grid">
        <Space />
        <BeltSurvey />
        {/* Below the belt: this card comes and goes with reputation points and must not move the drone and factory buttons (#617). */}
        {research && <ResearchPreview />}
        <PrestigeCard />
        <Automation />
      </div>
    </div>
  );

  return (
    <div class="workshop-layout">
      {ordersFirst.current && <OrdersSlot />}
      <div class="workshop-board">
        <div class="workshop-core">
          <ProductionLine />
          {!ordersFirst.current && <OrdersSlot />}
        </div>
        <div class="workshop-tools v-p">
          <FoldModeToggle />
          <div class="workshop-stack">
            <Investments />
            {/* Above Materials: that card grows by up to two rows when materials unlock and must not push Research down (#575). */}
            {research && <ResearchPreview collapsible />}
            <Materials />
          </div>
          {v.support && <WorkshopSupport farm={v.farm} />}
        </div>
      </div>
      {v.sales && <SalesDialog />}
    </div>
  );
}
