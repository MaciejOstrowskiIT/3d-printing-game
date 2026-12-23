import { counts } from './pl/counts';
import { consentTexts } from './pl/consent';
import { dialogsTexts } from './pl/dialogs';
import { eventsTexts } from './pl/events';
import { gameStatsTexts } from './pl/gameStats';
import { hudTexts } from './pl/hud';
import { lineTexts } from './pl/line';
import { loanTexts } from './pl/loan';
import { ordersTexts } from './pl/orders';
import { printersTexts } from './pl/printers';
import { progressTexts } from './pl/progress';
import { qualityTexts } from './pl/quality';
import { reportScreenshotTexts } from './pl/reportScreenshot';
import { researchTexts } from './pl/research';
import { researchFilterTexts } from './pl/researchFilter';
import { researchTreeTexts } from './pl/researchTree';
import { saveConflictTexts } from './pl/saveConflict';
import { saveLoadedTexts } from './pl/saveLoaded';
import { salesTexts } from './pl/sales';
import { saveTransferTexts } from './pl/saveTransfer';
import { sideTexts } from './pl/side';
import { statsTexts } from './pl/stats';
import { summaryTexts } from './pl/summary';
import { tutorialTexts } from './pl/tutorial';
import { uiScaleTexts } from './pl/uiScale';
import { surveyTexts } from './pl/survey';
import { workshopTexts } from './pl/workshop';
import { workshopNameTexts } from './pl/workshopName';
import { clients, causes } from './pl/lists';
import { logTexts } from './pl/log';

/* UI strings, composed from src/content/i18n/pl/*.ts. Keys must match across languages (enforced by the Dict type). */
export const pl = {
  ...consentTexts,
  ...dialogsTexts,
  ...eventsTexts,
  ...gameStatsTexts,
  ...hudTexts,
  ...lineTexts,
  ...loanTexts,
  ...ordersTexts,
  ...printersTexts,
  ...progressTexts,
  ...qualityTexts,
  ...reportScreenshotTexts,
  ...researchTexts,
  ...researchFilterTexts,
  ...researchTreeTexts,
  ...salesTexts,
  ...saveConflictTexts,
  ...saveLoadedTexts,
  ...saveTransferTexts,
  ...sideTexts,
  ...statsTexts,
  ...summaryTexts,
  ...tutorialTexts,
  ...uiScaleTexts,
  ...surveyTexts,
  ...workshopTexts,
  ...workshopNameTexts,
  counts,
  L: logTexts,
  clients,
  causes,
};

export type Dict = typeof pl;
