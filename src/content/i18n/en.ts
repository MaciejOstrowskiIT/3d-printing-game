import type { Dict } from './pl';
import { counts } from './en/counts';
import { consentTexts } from './en/consent';
import { dialogsTexts } from './en/dialogs';
import { eventsTexts } from './en/events';
import { gameStatsTexts } from './en/gameStats';
import { hudTexts } from './en/hud';
import { lineTexts } from './en/line';
import { loanTexts } from './en/loan';
import { ordersTexts } from './en/orders';
import { printersTexts } from './en/printers';
import { progressTexts } from './en/progress';
import { qualityTexts } from './en/quality';
import { reportScreenshotTexts } from './en/reportScreenshot';
import { researchTexts } from './en/research';
import { researchFilterTexts } from './en/researchFilter';
import { researchTreeTexts } from './en/researchTree';
import { saveConflictTexts } from './en/saveConflict';
import { saveLoadedTexts } from './en/saveLoaded';
import { salesTexts } from './en/sales';
import { saveTransferTexts } from './en/saveTransfer';
import { sideTexts } from './en/side';
import { statsTexts } from './en/stats';
import { summaryTexts } from './en/summary';
import { tutorialTexts } from './en/tutorial';
import { uiScaleTexts } from './en/uiScale';
import { surveyTexts } from './en/survey';
import { workshopTexts } from './en/workshop';
import { workshopNameTexts } from './en/workshopName';
import { clients, causes } from './en/lists';
import { logTexts } from './en/log';

/* English strings, composed from src/content/i18n/en/*.ts. */
export const en: Dict = {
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
