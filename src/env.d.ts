/// <reference types="vite/client" />

/** Build id injected by vite.config.ts (package version + git short sha). */
declare const __BUILD__: string;
declare const __PAGES_PWA__: boolean;

interface ImportMetaEnv {
  readonly VITE_PLATFORM?: 'crazygames' | 'poki';
  readonly VITE_UMAMI_HOST?: string;
  readonly VITE_UMAMI_WEBSITE_ID?: string;
  readonly VITE_UMAMI_ENDPOINT?: string;
  readonly VITE_UMAMI_DEV?: string;
  /** Where bug reports are POSTed as JSON; empty falls back to an Umami event. */
  readonly VITE_REPORT_ENDPOINT?: string;
  /** Save transfer worker (infra/transfer-worker); empty hides the short transfer code in the Save dialog. */
  readonly VITE_TRANSFER_ENDPOINT?: string;
}
