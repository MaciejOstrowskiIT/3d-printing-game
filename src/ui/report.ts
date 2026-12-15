import { createReporter } from '../platform/report';
import { analytics } from './analytics';
import { consent } from './consent';
import { debugEnabled } from './debugMenu';

const configured = (import.meta.env.VITE_REPORT_ENDPOINT as string | undefined)?.trim() || undefined;
const mock = debugEnabled && new URLSearchParams(location.search).has('mockreport') ? './__report' : undefined;

/** Bug reporter for this build; endpoint comes from VITE_REPORT_ENDPOINT, else the Umami fallback. */
export const reporter = createReporter({
  endpoint: configured ?? mock,
  analytics,
  consent: () => consent.value,
});
