// @vitest-environment jsdom
import { cleanup, fireEvent, render, waitFor } from '@testing-library/preact';
import { h } from 'preact';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createUmami, noAnalytics, type PageContext } from '../src/platform/analytics';
import { readConsent, writeConsent } from '../src/platform/consent';
import { REPORT_COOLDOWN_MS, createReporter } from '../src/platform/report';
import { ReportDialog } from '../src/ui/components/ReportDialog';
import { consent, setConsent } from '../src/ui/consent';
import { t } from '../src/ui/i18n';
import { dialog } from '../src/ui/store';

vi.mock('../src/ui/analytics', async importOriginal => {
  const actual = await importOriginal<typeof import('../src/ui/analytics')>();
  const { createUmami } = await import('../src/platform/analytics');
  const { readConsent } = await import('../src/platform/consent');
  return {
    ...actual,
    analytics: createUmami({ host: 'https://stats.example.com', website: 'game' }, undefined, undefined, () => readConsent() === 'on'),
    startAnalytics: vi.fn(),
  };
});

const endpoint = 'https://reports.example.com/report';
const key = 'drukarnia-report-at';
const description = 'The counter shows NaN after printing';
const context = { build: '1.0', lang: 'en', min: 4, line: 2, goal: 3, phase: 1, view: '1280x720' };
const page = (): PageContext => ({ hostname: 'h', url: '/', title: 't', referrer: '', language: 'pl', screen: '1x1' });

function setup(reportEndpoint?: string) {
  let clock = 1_000_000;
  const fetch = vi.fn<typeof globalThis.fetch>().mockResolvedValue(new Response(null, { status: 202 }));
  vi.stubGlobal('fetch', fetch);
  const analytics = createUmami({ host: 'https://stats.example.com', website: 'game' }, page, undefined, () => readConsent() === 'on');
  const r = createReporter({ endpoint: reportEndpoint, analytics, now: () => clock });
  return { r, fetch, tick: (ms: number) => { clock += ms; } };
}

beforeEach(() => {
  localStorage.clear();
  consent.value = 'unset';
});
afterEach(() => {
  cleanup();
  dialog.value = null;
  vi.unstubAllGlobals();
});

describe('bug reporter', () => {
  it('posts the trimmed description and context to the endpoint even with statistics off', async () => {
    writeConsent('off');
    const { r, fetch } = setup(endpoint);
    expect(r.available).toBe(true);
    expect(await r.send(`  ${description}  `, context)).toEqual({ ok: true });
    expect(fetch).toHaveBeenCalledOnce();
    const [url, request] = fetch.mock.calls[0];
    expect(url).toBe(endpoint);
    expect(JSON.parse(String(request?.body))).toEqual({ ...context, type: 'bug_report', description, at: new Date(1_000_000).toISOString() });
    expect(r.attachments).toBe(true);
  });

  it('sends multipart/form-data without keepalive when a screenshot is attached', async () => {
    const { r, fetch } = setup(endpoint);
    const shot = { blob: new Blob([new Uint8Array([0x52, 0x49, 0x46, 0x46])], { type: 'image/webp' }), mime: 'image/webp' as const };
    expect(await r.send(description, context, shot)).toEqual({ ok: true });
    expect(fetch).toHaveBeenCalledOnce();
    const [url, request] = fetch.mock.calls[0];
    expect(url).toBe(endpoint);
    expect(request?.keepalive).toBeUndefined();
    const form = request?.body as FormData;
    expect(form).toBeInstanceOf(FormData);
    expect(JSON.parse(String(form.get('report')))).toEqual({
      ...context, type: 'bug_report', description, at: new Date(1_000_000).toISOString(),
    });
    const file = form.get('image') as File;
    expect(file.name).toBe('screenshot.webp');
    expect(file.type).toBe('image/webp');
  });

  it('disables attachments on the Umami fallback and without an endpoint', () => {
    expect(setup().r.attachments).toBe(false);
    expect(createReporter({ analytics: noAnalytics }).attachments).toBe(false);
  });

  it('sends a consented Umami event with context and 200-character text parts', async () => {
    const { r, fetch } = setup();
    writeConsent('on');
    expect(r.available).toBe(true);
    expect(await r.send('x'.repeat(450), context)).toEqual({ ok: true });
    const [url, request] = fetch.mock.calls[0];
    expect(url).toBe('https://stats.example.com/api/send');
    expect(JSON.parse(String(request?.body))).toEqual({
      type: 'event', payload: { website: 'game', ...page(), name: 'bug_report', data: { ...context, d1: 'x'.repeat(200), d2: 'x'.repeat(200), d3: 'x'.repeat(50) } },
    });
  });

  it.each(['unset', 'off'] as const)('blocks the Umami fallback with consent %s', async state => {
    if (state === 'off') writeConsent('off');
    const { r, fetch } = setup();
    expect(r.enabled).toBe(true);
    expect(r.available).toBe(false);
    expect(await r.send(description)).toEqual({ ok: false, reason: 'unavailable' });
    expect(fetch).not.toHaveBeenCalled();
    expect(r.wait()).toBe(0);
  });

  it('is unavailable with neither an endpoint nor analytics', async () => {
    writeConsent('on');
    const r = createReporter({ analytics: noAnalytics });
    expect(r.enabled).toBe(false);
    expect(r.available).toBe(false);
    expect(await r.send(description)).toEqual({ ok: false, reason: 'unavailable' });
  });

  it('does not claim success when analytics drops the report', async () => {
    const analytics = createUmami({ host: 'https://stats.example.com', website: 'game' }, page, undefined, () => false);
    const r = createReporter({ analytics, consent: () => 'on' });
    expect(await r.send(description)).toEqual({ ok: false, reason: 'failed' });
    expect(r.wait()).toBe(0);
  });

  it('keeps the endpoint retryable after a rejected response or a network failure', async () => {
    const { r, fetch } = setup(endpoint);
    fetch.mockResolvedValueOnce(new Response(null, { status: 422 })).mockRejectedValueOnce(new Error('offline'));
    for (let attempt = 0; attempt < 2; attempt++) {
      expect(await r.send(description)).toEqual({ ok: false, reason: 'failed' });
      expect(r.wait()).toBe(0);
      expect(localStorage.getItem(key)).toBeNull();
    }
    expect(await r.send(description)).toEqual({ ok: true });
    expect(fetch).toHaveBeenCalledTimes(3);
  });

  it('allows one in-flight submission and one accepted report per 15 seconds', async () => {
    const { r, fetch, tick } = setup(endpoint);
    const first = r.send(description);
    expect(await r.send(description)).toEqual({ ok: false, reason: 'busy' });
    expect(await first).toEqual({ ok: true });
    tick(5000);
    expect(await r.send(description)).toEqual({ ok: false, reason: 'cooldown', waitMs: REPORT_COOLDOWN_MS - 5000 });
    tick(REPORT_COOLDOWN_MS - 5000);
    expect(await r.send(description)).toEqual({ ok: true });
    expect(fetch).toHaveBeenCalledTimes(2);
  });

  it('rejects too-short descriptions and caps long ones', async () => {
    const { r, fetch } = setup(endpoint);
    expect(await r.send('short')).toEqual({ ok: false, reason: 'short' });
    expect(r.wait()).toBe(0);
    expect(await r.send('y'.repeat(5000))).toEqual({ ok: true });
    expect(JSON.parse(String(fetch.mock.calls[0][1]?.body)).description).toHaveLength(600);
  });
});

describe('report dialog', () => {
  it('updates with consent and keeps the draft until a submission is accepted', async () => {
    const { fetch } = setup();
    fetch.mockResolvedValueOnce(new Response(null, { status: 500 }));
    dialog.value = 'report';
    const view = render(h(ReportDialog, {}));
    const field = view.getByRole('textbox') as HTMLTextAreaElement;
    const button = view.getByRole('button', { name: t('rSend') }) as HTMLButtonElement;
    fireEvent.input(field, { target: { value: description } });
    expect(button.disabled).toBe(true);
    expect(view.getByRole('status').textContent).toBe(t('rConsentRequired'));

    setConsent('on');
    await waitFor(() => expect(button.disabled).toBe(false));
    setConsent('off');
    await waitFor(() => expect(button.disabled).toBe(true));
    expect(field.value).toBe(description);
    expect(fetch).not.toHaveBeenCalled();

    setConsent('on');
    await waitFor(() => expect(button.disabled).toBe(false));
    fireEvent.click(button);
    await waitFor(() => expect(view.getByRole('status').textContent).toBe(t('rFailed')));
    expect(field.value).toBe(description);
    expect(button.disabled).toBe(false);

    fireEvent.click(button);
    await waitFor(() => expect(view.getByRole('status').textContent).toBe(t('rSent')));
    expect(field.value).toBe('');
    expect(button.disabled).toBe(true);
  });
});

it('persists staging cooldown separately from the live cooldown', async () => {
  const clock = 1_000_000;
  const storage = localStorage;
  storage.setItem(key, String(clock - 5000));
  vi.stubGlobal('location', { pathname: '/3d-printing-game/staging/' });
  vi.stubGlobal('fetch', vi.fn<typeof globalThis.fetch>().mockResolvedValue(new Response(null, { status: 202 })));
  vi.resetModules();
  const { createReporter } = await import('../src/platform/report');
  const deps = { endpoint, analytics: noAnalytics, now: () => clock };
  const staging = createReporter(deps);
  expect(staging.wait()).toBe(0);
  expect(await staging.send(description)).toEqual({ ok: true });
  expect(storage.getItem(key)).toBe(String(clock - 5000));
  expect(storage.getItem(`staging:${key}`)).toBe(String(clock));
  expect(createReporter(deps).wait()).toBe(REPORT_COOLDOWN_MS);
});
