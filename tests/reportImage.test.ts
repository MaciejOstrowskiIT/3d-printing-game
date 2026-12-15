// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import {
  SCREENSHOT_MAX_BYTES,
  SCREENSHOT_MAX_INPUT_BYTES,
  SCREENSHOT_MAX_SIDE,
  browserCodec,
  bytesToBase64,
  fitDimensions,
  imageFromClipboard,
  prepareScreenshot,
  type DecodedImage,
  type ImageCodec,
} from '../src/ui/reportImage';

const WEBP_HEADER = new Uint8Array([0x52, 0x49, 0x46, 0x46, 0x10, 0, 0, 0, 0x57, 0x45, 0x42, 0x50]);
const JPEG_HEADER = new Uint8Array([0xff, 0xd8, 0xff, 0xe0]);

function makeBytes(header: Uint8Array, totalLength: number): Uint8Array {
  const out = new Uint8Array(Math.max(header.length, totalLength));
  out.set(header);
  for (let i = header.length; i < out.length; i++) out[i] = (i * 31) & 0xff;
  return out;
}

describe('fitDimensions', () => {
  it('keeps dimensions at or below 1600 px untouched', () => {
    expect(fitDimensions(800, 600)).toEqual({ width: 800, height: 600 });
    expect(fitDimensions(1600, 1600)).toEqual({ width: 1600, height: 1600 });
  });

  it('downscales landscape and portrait images so the longest side is at most 1600 px', () => {
    expect(fitDimensions(3840, 2160)).toEqual({ width: 1600, height: 900 });
    expect(fitDimensions(1800, 3600)).toEqual({ width: 800, height: 1600 });
    expect(fitDimensions(10_000, 2)).toEqual({ width: 1600, height: 1 });
  });
});

describe('prepareScreenshot', () => {
  it('downscales an oversized image, re-encodes as WebP under 400 KB, strips input metadata and closes the bitmap', async () => {
    const close = vi.fn();
    const calls: { width: number; height: number; mime: string; quality: number }[] = [];
    const codec: ImageCodec = {
      decode: async () => ({ width: 3200, height: 2000, close }),
      encode: async (_img, width, height, mime, quality) => {
        calls.push({ width, height, mime, quality });
        return { mime: 'image/webp', bytes: makeBytes(WEBP_HEADER, 48_000) };
      },
    };
    // Simulate a JPEG containing EXIF GPS tags in the raw input bytes; canvas re-encoding produces fresh pixels only.
    const inputWithExif = new Blob(['\xff\xd8\xff\xe1Exif\0\0GPS-SECRET-LOCATION-DATA'], { type: 'image/jpeg' });
    const res = await prepareScreenshot(inputWithExif, codec);

    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.image.width).toBe(1600);
    expect(res.image.height).toBe(1000);
    expect(res.image.mime).toBe('image/webp');
    expect(res.image.bytes).toBe(48_000);
    expect(res.image.bytes).toBeLessThanOrEqual(SCREENSHOT_MAX_BYTES);
    expect(Math.max(res.image.width, res.image.height)).toBeLessThanOrEqual(SCREENSHOT_MAX_SIDE);
    expect(res.image.dataUrl.startsWith('data:image/webp;base64,')).toBe(true);
    expect(atob(res.image.dataUrl.split(',')[1])).not.toContain('GPS-SECRET');
    expect(calls).toEqual([{ width: 1600, height: 1000, mime: 'image/webp', quality: 0.85 }]);
    expect(close).toHaveBeenCalledOnce();
  });

  it('falls back to JPEG when WebP encoding is unsupported by the canvas', async () => {
    const mimes: string[] = [];
    const codec: ImageCodec = {
      decode: async () => ({ width: 1024, height: 768 }),
      encode: async (_img, _w, _h, mime) => {
        mimes.push(mime);
        // Browsers without WebP encoding silently return image/png from canvas.toBlob(..., 'image/webp').
        if (mime === 'image/webp') return { mime: 'image/png', bytes: new Uint8Array([1, 2, 3]) };
        return { mime: 'image/jpeg', bytes: makeBytes(JPEG_HEADER, 32_000) };
      },
    };
    const res = await prepareScreenshot(new Blob(['raw'], { type: 'image/png' }), codec);
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.image.mime).toBe('image/jpeg');
    expect(res.image.dataUrl.startsWith('data:image/jpeg;base64,')).toBe(true);
    expect(mimes).toEqual(['image/webp', 'image/jpeg']);
  });

  it('lowers quality and then dimensions until the encoded image fits under 400 KB', async () => {
    const attempts: { width: number; quality: number }[] = [];
    const codec: ImageCodec = {
      decode: async () => ({ width: 2400, height: 1600 }),
      encode: async (_img, width, _height, mime, quality) => {
        attempts.push({ width, quality });
        // Stay over 400 KB at 1600 px for all qualities, then fit on the first quality at 1200 px (0.75x).
        const size = width > 1200 ? SCREENSHOT_MAX_BYTES + 5000 : SCREENSHOT_MAX_BYTES - 1024;
        return { mime, bytes: makeBytes(WEBP_HEADER, size) };
      },
    };
    const res = await prepareScreenshot(new Blob(['raw'], { type: 'image/png' }), codec);
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.image.width).toBe(1200);
    expect(res.image.height).toBe(800);
    expect(res.image.bytes).toBeLessThanOrEqual(SCREENSHOT_MAX_BYTES);
    expect(attempts.map(a => a.width)).toEqual([1600, 1600, 1600, 1600, 1200]);
  });

  it('refuses images that still exceed 400 KB after every quality and scale step, or exceed the input cap', async () => {
    const codec: ImageCodec = {
      decode: async () => ({ width: 1600, height: 1600 }),
      encode: async (_img, _w, _h, mime) => ({ mime, bytes: makeBytes(WEBP_HEADER, SCREENSHOT_MAX_BYTES + 1) }),
    };
    expect(await prepareScreenshot(new Blob(['raw'], { type: 'image/png' }), codec)).toEqual({ ok: false, reason: 'too_large' });

    const huge = { size: SCREENSHOT_MAX_INPUT_BYTES + 1, type: 'image/png' } as Blob;
    expect(await prepareScreenshot(huge, codec)).toEqual({ ok: false, reason: 'too_large' });
  });

  it('refuses empty files, non-image files, SVG and corrupt image data', async () => {
    const codec: ImageCodec<DecodedImage> = {
      decode: async () => { throw new Error('corrupt'); },
      encode: async () => null,
    };
    expect(await prepareScreenshot(new Blob([]), codec)).toEqual({ ok: false, reason: 'invalid' });
    expect(await prepareScreenshot(new Blob(['hello'], { type: 'text/plain' }), codec)).toEqual({ ok: false, reason: 'invalid' });
    expect(await prepareScreenshot(new Blob(['<svg></svg>'], { type: 'image/svg+xml' }), codec)).toEqual({ ok: false, reason: 'invalid' });
    expect(await prepareScreenshot(new Blob(['not-a-png'], { type: 'image/png' }), codec)).toEqual({ ok: false, reason: 'invalid' });
  });

  it('encodes through an HTML canvas in browserCodec and chunks large base64 buffers safely', async () => {
    const big = makeBytes(WEBP_HEADER, 100_000);
    expect(atob(bytesToBase64(big)).length).toBe(100_000);

    const drawImage = vi.fn();
    const fillRect = vi.fn();
    const getContext = vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({
      drawImage,
      fillRect,
      fillStyle: '',
    } as unknown as CanvasRenderingContext2D);
    const toBlob = vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation(function (cb, type) {
      cb(new Blob([JPEG_HEADER], { type: type || 'image/jpeg' }));
    });
    try {
      const fakeSource = {} as CanvasImageSource;
      const out = await browserCodec.encode({ width: 400, height: 300, source: fakeSource }, 400, 300, 'image/jpeg', 0.85);
      expect(out?.mime).toBe('image/jpeg');
      expect(out?.bytes).toEqual(JPEG_HEADER);
      expect(fillRect).toHaveBeenCalledWith(0, 0, 400, 300);
      expect(drawImage).toHaveBeenCalledWith(fakeSource, 0, 0, 400, 300);
    } finally {
      getContext.mockRestore();
      toBlob.mockRestore();
    }
  });
});

describe('imageFromClipboard', () => {
  it('picks the first image file from clipboard items or files, ignoring plain text', () => {
    const img = new File([WEBP_HEADER], 'paste.webp', { type: 'image/webp' });
    const textOnly = {
      items: [{ kind: 'string', type: 'text/plain', getAsFile: () => null }] as unknown as DataTransferItemList,
      files: [] as unknown as FileList,
    };
    expect(imageFromClipboard(null)).toBeNull();
    expect(imageFromClipboard(textOnly)).toBeNull();

    const withItem = {
      items: [
        { kind: 'string', type: 'text/plain', getAsFile: () => null },
        { kind: 'file', type: 'image/webp', getAsFile: () => img },
      ] as unknown as DataTransferItemList,
      files: [] as unknown as FileList,
    };
    expect(imageFromClipboard(withItem)).toBe(img);

    const withFilesFallback = {
      items: [] as unknown as DataTransferItemList,
      files: [img] as unknown as FileList,
    };
    expect(imageFromClipboard(withFilesFallback)).toBe(img);
  });
});
