import { ResearchPreview } from './research/preview';
import { useResearchUnlocked } from './hud/tabs';
import { AUTOMATIONS } from '../../content/tree';
import { has } from '../../core/state';
import { qualityUnlocked } from '../../systems/printQuality';
import { weeklyUnlocked } from '../../systems/weeklyChallenges';
import { useS } from '../store';
import { PrestigeCard } from './Prestige';
import { Automation } from './workshop/automation';
import { Energy } from './workshop/energy';
import { Investments } from './workshop/investments';
import { Materials } from './workshop/materials';
import { PrintQuality } from './workshop/printQuality';
import { PrinterTypes } from './workshop/printerTypes';
import { OrdersSlot } from './workshop/orders';
import { ProductionLine } from './workshop/productionLine';
import { SalesDialog } from './workshop/sales';
import { Space } from './workshop/space';
import { BeltSurvey } from './workshop/beltSurvey';
import { WeeklyChallenges } from './workshop/weekly';

/** Accordion cards for the features unlocked after the core Workshop tools. */
function WorkshopSupport({ research, farm }: { research: boolean; farm: boolean }) {
  return (
    <div class="workshop-support">
      <div class="workshop-stack">
        {research && <ResearchPreview accordion />}
        <WeeklyChallenges />
        <PrintQuality />
        {farm && <Energy />}
        <Automation accordion />
      </div>
    </div>
  );
}

export function Workshop() {
  const v = useS(s => ({
    sp: s.ph === 2, sales: s.goal >= 1, farm: s.farmOn,
    support: qualityUnlocked(s) || s.farmOn || AUTOMATIONS.some(id => has(s, id)) || (weeklyUnlocked(s) && s.wchal.length > 0),
  }));
  const research = useResearchUnlocked();

  if (v.sp) return (
    <div>
      <div class="grid">
        {research && <ResearchPreview />}
        <Space />
        <BeltSurvey />
        <PrestigeCard />
        <Automation />
      </div>
    </div>
  );

  const support = research || v.support;
  return (
    <div class="workshop-layout">
      <OrdersSlot />
      <div class="workshop-board">
        <div class="workshop-core">
          <ProductionLine />
        </div>
        <div class="workshop-tools v-p">
          <div class="workshop-stack">
            <Materials />
            <Investments />
            <PrinterTypes />
          </div>
          {support && <WorkshopSupport research={research} farm={v.farm} />}
        </div>
      </div>
      {v.sales && <SalesDialog />}
    </div>
  );
}
