/** Browser-side screenshot preparation for bug reports (issue #567).
 *  Downscales onto a canvas (longest side <= 1600 px) and re-encodes as WebP (or JPEG fallback) under 400 KB,
 *  which also strips EXIF/GPS metadata. Pure scaling/encoding loop with an injectable codec for unit tests. */

import type { ReportImage, ReportImageMime } from '../platform/report';

export const SCREENSHOT_MAX_SIDE = 1600;
export const SCREENSHOT_MAX_BYTES = 400 * 1024;
export const SCREENSHOT_MAX_INPUT_BYTES = 25 * 1024 * 1024;

const QUALITIES = [0.85, 0.7, 0.55, 0.4] as const;
const SIDE_SCALES = [1, 0.75, 0.5] as const;

export interface PreparedScreenshot extends ReportImage {
  /** Base64 data: URL so the preview obeys `img-src 'self' data:` on GitHub Pages without blob: URLs. */
  readonly dataUrl: string;
  readonly width: number;
  readonly height: number;
  readonly bytes: number;
}

export type PrepareScreenshotFailure = 'invalid' | 'too_large';

export type PrepareScreenshotResult =
  | { ok: true; image: PreparedScreenshot }
  | { ok: false; reason: PrepareScreenshotFailure };

export interface DecodedImage {
  readonly width: number;
  readonly height: number;
  close?(): void;
}

export interface ImageCodec<T extends DecodedImage = DecodedImage> {
  decode(blob: Blob): Promise<T>;
  encode(image: T, width: number, height: number, mime: ReportImageMime, quality: number): Promise<{ mime: string; bytes: Uint8Array } | null>;
}

/** Scales `width` x `height` proportionally so the longest side is at most `maxSide` (never upscales). */
export function fitDimensions(width: number, height: number, maxSide = SCREENSHOT_MAX_SIDE): { width: number; height: number } {
  const w = Math.max(1, Math.round(width));
  const h = Math.max(1, Math.round(height));
  const longest = Math.max(w, h);
  if (longest <= maxSide) return { width: w, height: h };
  const scale = maxSide / longest;
  return {
    width: Math.max(1, Math.round(w * scale)),
    height: Math.max(1, Math.round(h * scale)),
  };
}

/** Encodes raw bytes to base64 in 32 KB slices so large buffers never overflow the call stack. */
export function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  }
  return btoa(binary);
}

/** Extracts the first image File from a paste event's DataTransfer, or null when the clipboard holds only text. */
export function imageFromClipboard(data: Pick<DataTransfer, 'items' | 'files'> | null | undefined): File | null {
  if (!data) return null;
  if (data.items) {
    for (let i = 0; i < data.items.length; i++) {
      const item = data.items[i];
      if (item.kind === 'file' && item.type.startsWith('image/')) {
        const file = item.getAsFile();
        if (file) return file;
      }
    }
  }
  if (data.files) {
    for (let i = 0; i < data.files.length; i++) {
      const file = data.files[i];
      if (file.type.startsWith('image/')) return file;
    }
  }
  return null;
}

async function blobToBytes(blob: Blob): Promise<Uint8Array> {
  if (typeof blob.arrayBuffer === 'function') {
    return new Uint8Array(await blob.arrayBuffer());
  }
  return new Promise<Uint8Array>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(new Uint8Array(reader.result as ArrayBuffer));
    reader.onerror = () => reject(reader.error ?? new Error('read failed'));
    reader.readAsArrayBuffer(blob);
  });
}

interface BrowserDecoded extends DecodedImage {
  readonly source: CanvasImageSource;
}

export const browserCodec: ImageCodec<BrowserDecoded> = {
  async decode(blob) {
    if (typeof createImageBitmap === 'function') {
      const bitmap = await createImageBitmap(blob);
      return { width: bitmap.width, height: bitmap.height, source: bitmap, close: () => bitmap.close() };
    }
    const bytes = await blobToBytes(blob);
    const dataUrl = `data:${blob.type || 'image/png'};base64,${bytesToBase64(bytes)}`;
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('decode failed'));
      el.src = dataUrl;
    });
    return { width: img.naturalWidth || img.width, height: img.naturalHeight || img.height, source: img };
  },
  async encode(decoded, width, height, mime, quality) {
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    if (mime === 'image/jpeg') {
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, width, height);
    }
    ctx.drawImage(decoded.source, 0, 0, width, height);
    const out = await new Promise<Blob | null>(resolve => canvas.toBlob(resolve, mime, quality));
    if (!out) return null;
    return { mime: out.type, bytes: await blobToBytes(out) };
  },
};

/** Downscales and re-encodes an image Blob under SCREENSHOT_MAX_BYTES (400 KB) and SCREENSHOT_MAX_SIDE (1600 px). */
export async function prepareScreenshot<T extends DecodedImage = BrowserDecoded>(
  input: Blob,
  codec: ImageCodec<T> = browserCodec as unknown as ImageCodec<T>,
): Promise<PrepareScreenshotResult> {
  if (!input || input.size <= 0) return { ok: false, reason: 'invalid' };
  if (input.size > SCREENSHOT_MAX_INPUT_BYTES) return { ok: false, reason: 'too_large' };
  if (input.type && (!input.type.startsWith('image/') || input.type === 'image/svg+xml')) {
    return { ok: false, reason: 'invalid' };
  }

  let decoded: T;
  try {
    decoded = await codec.decode(input);
  } catch {
    return { ok: false, reason: 'invalid' };
  }
  if (!Number.isFinite(decoded.width) || !Number.isFinite(decoded.height) || decoded.width <= 0 || decoded.height <= 0) {
    decoded.close?.();
    return { ok: false, reason: 'invalid' };
  }

  let tryWebp = true;
  try {
    for (const sideScale of SIDE_SCALES) {
      const cap = Math.max(1, Math.floor(SCREENSHOT_MAX_SIDE * sideScale));
      const { width, height } = fitDimensions(decoded.width, decoded.height, cap);
      for (const quality of QUALITIES) {
        let encoded = tryWebp ? await codec.encode(decoded, width, height, 'image/webp', quality) : null;
        if (!encoded || encoded.mime !== 'image/webp') {
          tryWebp = false;
          encoded = await codec.encode(decoded, width, height, 'image/jpeg', quality);
        }
        if (!encoded || (encoded.mime !== 'image/webp' && encoded.mime !== 'image/jpeg')) {
          return { ok: false, reason: 'invalid' };
        }
        if (encoded.bytes.byteLength > 0 && encoded.bytes.byteLength <= SCREENSHOT_MAX_BYTES) {
          const mime: ReportImageMime = encoded.mime;
          const copy = new Uint8Array(encoded.bytes.byteLength);
          copy.set(encoded.bytes);
          return {
            ok: true,
            image: {
              blob: new Blob([copy], { type: mime }),
              mime,
              dataUrl: `data:${mime};base64,${bytesToBase64(encoded.bytes)}`,
              width,
              height,
              bytes: encoded.bytes.byteLength,
            },
          };
        }
      }
    }
    return { ok: false, reason: 'too_large' };
  } catch {
    return { ok: false, reason: 'invalid' };
  } finally {
    decoded.close?.();
  }
}
