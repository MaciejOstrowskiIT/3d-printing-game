// @vitest-environment jsdom
import { cleanup, fireEvent, render, waitFor } from '@testing-library/preact';
import { h } from 'preact';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ReportImage } from '../src/platform/report';
import { ReportDialog } from '../src/ui/components/ReportDialog';
import { prefs, t } from '../src/ui/i18n';
import type { PreparedScreenshot, PrepareScreenshotResult } from '../src/ui/reportImage';
import { dialog } from '../src/ui/store';

const mockReporter = {
  enabled: true,
  available: true,
  viaAnalytics: false,
  attachments: true,
  wait: vi.fn(() => 0),
  send: vi.fn<(d: string, c?: Record<string, unknown>, img?: ReportImage | null) => Promise<{ ok: true } | { ok: false; reason: 'failed' }>>(),
};

const prepareMock = vi.fn<(input: Blob) => Promise<PrepareScreenshotResult>>();

vi.mock('../src/ui/report', () => ({
  get reporter() { return mockReporter; },
}));

vi.mock('../src/ui/reportImage', async importOriginal => {
  const actual = await importOriginal<typeof import('../src/ui/reportImage')>();
  return {
    ...actual,
    prepareScreenshot: (blob: Blob) => prepareMock(blob),
  };
});

// jsdom has no modal dialogs: open/close just toggle the attribute.
HTMLDialogElement.prototype.showModal = function () { this.setAttribute('open', ''); };
HTMLDialogElement.prototype.close = function () { this.removeAttribute('open'); };

const sampleShot = (): PreparedScreenshot => ({
  blob: new Blob([new Uint8Array([1, 2, 3, 4])], { type: 'image/webp' }),
  mime: 'image/webp',
  dataUrl: 'data:image/webp;base64,AQIDBA==',
  width: 1280,
  height: 720,
  bytes: 24_576,
});

beforeEach(() => {
  prefs.value = { ...prefs.value, lang: 'en' };
  mockReporter.enabled = true;
  mockReporter.available = true;
  mockReporter.viaAnalytics = false;
  mockReporter.attachments = true;
  mockReporter.wait.mockReturnValue(0);
  mockReporter.send.mockReset().mockResolvedValue({ ok: true });
  prepareMock.mockReset().mockImplementation(async () => ({ ok: true, image: sampleShot() }));
});

afterEach(() => {
  cleanup();
  dialog.value = null;
});

describe('report dialog screenshot attachment', () => {
  it('hides the screenshot control when there is no report endpoint (Umami fallback)', () => {
    mockReporter.attachments = false;
    mockReporter.viaAnalytics = true;
    dialog.value = 'report';
    const view = render(h(ReportDialog, {}));
    expect(view.container.querySelector('.report-shot')).toBeNull();
    expect(view.queryByLabelText(t('rAttach'))).toBeNull();
  });

  it('attaches via file picker, previews and removes, and renders localized Polish labels', async () => {
    prefs.value = { ...prefs.value, lang: 'pl' };
    dialog.value = 'report';
    const view = render(h(ReportDialog, {}));

    const input = view.getByLabelText('Dołącz zrzut ekranu') as HTMLInputElement;
    const file = new File([new Uint8Array([1, 2, 3])], 'bug.png', { type: 'image/png' });
    fireEvent.change(input, { target: { files: [file] } });

    const preview = await view.findByAltText('Podgląd dołączonego zrzutu ekranu') as HTMLImageElement;
    expect(preview.getAttribute('src')).toBe('data:image/webp;base64,AQIDBA==');
    expect(prepareMock).toHaveBeenCalledWith(file);

    const remove = view.getByRole('button', { name: 'Usuń zrzut ekranu' });
    fireEvent.click(remove);
    expect(view.queryByAltText('Podgląd dołączonego zrzutu ekranu')).toBeNull();
    expect(view.getByLabelText('Dołącz zrzut ekranu')).toBeTruthy();
  });

  it('attaches an image pasted from the clipboard, keeps it across a failed send, and clears it after success', async () => {
    mockReporter.send.mockResolvedValueOnce({ ok: false, reason: 'failed' }).mockResolvedValueOnce({ ok: true });
    dialog.value = 'report';
    const view = render(h(ReportDialog, {}));

    const textarea = view.getByRole('textbox') as HTMLTextAreaElement;
    fireEvent.input(textarea, { target: { value: 'The filament counter shows NaN' } });

    const pastedFile = new File([new Uint8Array([9, 8, 7])], 'clip.png', { type: 'image/png' });
    const pasteEvent = new Event('paste', { bubbles: true, cancelable: true }) as ClipboardEvent;
    Object.defineProperty(pasteEvent, 'clipboardData', {
      value: { items: [{ kind: 'file', type: 'image/png', getAsFile: () => pastedFile }], files: [] },
    });
    fireEvent(textarea, pasteEvent);
    expect(pasteEvent.defaultPrevented).toBe(true);

    const preview = await view.findByAltText(t('rPreviewAlt'));
    expect(preview).toBeTruthy();

    const sendBtn = view.getByRole('button', { name: t('rSend') });
    fireEvent.click(sendBtn);
    await waitFor(() => expect(view.getByRole('status').textContent).toBe(t('rFailed')));
    // Both description and screenshot remain attached so the player can retry immediately.
    expect(textarea.value).toBe('The filament counter shows NaN');
    expect(view.queryByAltText(t('rPreviewAlt'))).not.toBeNull();
    expect(mockReporter.send.mock.calls[0][2]).toMatchObject({ mime: 'image/webp' });

    fireEvent.click(sendBtn);
    await waitFor(() => expect(view.getByRole('status').textContent).toBe(t('rSent')));
    expect(textarea.value).toBe('');
    expect(view.queryByAltText(t('rPreviewAlt'))).toBeNull();
  });

  it('announces an error in role=status when an invalid or oversized image is picked', async () => {
    prepareMock.mockResolvedValueOnce({ ok: false, reason: 'invalid' }).mockResolvedValueOnce({ ok: false, reason: 'too_large' });
    dialog.value = 'report';
    const view = render(h(ReportDialog, {}));
    const input = view.getByLabelText(t('rAttach')) as HTMLInputElement;

    fireEvent.change(input, { target: { files: [new File(['bad'], 'bad.txt', { type: 'text/plain' })] } });
    await waitFor(() => expect(view.getByRole('status').textContent).toBe(t('rImageInvalid')));

    fireEvent.change(input, { target: { files: [new File(['big'], 'big.png', { type: 'image/png' })] } });
    await waitFor(() => expect(view.getByRole('status').textContent).toBe(t('rImageTooLarge')));
  });
});
