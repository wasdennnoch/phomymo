import bwipjs from 'bwip-js/browser';
import type { BarcodeElement, BarcodeFormat, QrElement } from '@/core/schemas/label';

export interface CodeRenderResult {
  canvas: HTMLCanvasElement | null;
  error: string | null;
  tooSmall: boolean;
}

const BCID_MAP: Record<BarcodeFormat, string> = {
  CODE128: 'code128',
  EAN13: 'ean13',
  CODE39: 'code39',
  UPCA: 'upca',
};

const MAX_CACHE_ENTRIES = 64;
const codeCache = new Map<string, CodeRenderResult>();
const unitWidthCache = new Map<string, number>();

function setCache(key: string, value: CodeRenderResult) {
  if (codeCache.size >= MAX_CACHE_ENTRIES) {
    const oldestKey = codeCache.keys().next().value;
    if (oldestKey !== undefined) {
      codeCache.delete(oldestKey);
    }
  }
  codeCache.set(key, value);
}

function measureUnitWidth(bcid: string, text: string, extra?: Record<string, unknown>): number {
  const key = `${bcid}:${JSON.stringify(extra ?? {})}:${text}`;
  const cached = unitWidthCache.get(key);
  if (cached !== undefined) return cached;

  const probe = document.createElement('canvas');
  bwipjs.toCanvas(probe, {
    bcid,
    text,
    scale: 1,
    height: 8,
    paddingwidth: 2,
    paddingheight: 1,
    ...extra,
  } as bwipjs.RenderOptions);

  const w = probe.width || 100;
  if (unitWidthCache.size >= MAX_CACHE_ENTRIES) {
    const oldest = unitWidthCache.keys().next().value;
    if (oldest !== undefined) unitWidthCache.delete(oldest);
  }
  unitWidthCache.set(key, w);
  return w;
}

export function renderBarcodeCanvas(
  el: Pick<BarcodeElement, 'barcodeData' | 'barcodeFormat' | 'showText' | 'width' | 'height'>
): CodeRenderResult {
  const data = el.barcodeData.trim();
  const targetW = Math.max(1, Math.round(el.width));
  const targetH = Math.max(1, Math.round(el.height));
  const key = `bc:${el.barcodeFormat}:${el.showText ? 1 : 0}:${targetW}x${targetH}:${data}`;
  const cached = codeCache.get(key);
  if (cached) return cached;

  if (!data) {
    return { canvas: null, error: 'Enter barcode data', tooSmall: false };
  }

  try {
    const bcid = BCID_MAP[el.barcodeFormat];
    const unitWidth = measureUnitWidth(bcid, data, { includetext: el.showText });
    // Choose the largest integer dot-scale that fits horizontally so every bar and glyph renders 1:1.
    const scale = Math.max(1, Math.floor(targetW / Math.max(1, unitWidth)));
    const textsize = scale === 1 ? 13 : 11;
    const textReservePx = el.showText ? Math.round(textsize * scale * 1.15) : 0;
    const padPx = 4 * scale;
    const barHeightMm = Math.max(
      4,
      Math.floor((targetH - textReservePx - padPx) / (2.8346 * scale))
    );

    const canvas = document.createElement('canvas');
    const options: bwipjs.RenderOptions = {
      bcid,
      text: data,
      scale,
      height: barHeightMm,
      includetext: el.showText,
      textsize,
      backgroundcolor: 'ffffff',
      barcolor: '000000',
      monochrome: true,
      paddingwidth: 2,
      paddingheight: 1,
    };

    // EAN-13 and UPC-A have built-in split-digit cutouts around the center guard bars;
    // forcing textxalign='center' collapses digits into one string across those bars.
    if (el.barcodeFormat !== 'EAN13' && el.barcodeFormat !== 'UPCA') {
      options.textxalign = 'center';
    }

    bwipjs.toCanvas(canvas, options);

    const tooSmall = canvas.width > targetW || targetW < 60;
    const result: CodeRenderResult = { canvas, error: null, tooSmall };
    setCache(key, result);
    return result;
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Invalid barcode data';
    return { canvas: null, error: message, tooSmall: false };
  }
}

export function renderQrCanvas(
  el: Pick<QrElement, 'qrData' | 'errorCorrection' | 'width' | 'height'>
): CodeRenderResult {
  const data = el.qrData.trim();
  const side = Math.max(1, Math.round(Math.min(el.width, el.height)));
  const key = `qr:${el.errorCorrection}:${side}:${data}`;
  const cached = codeCache.get(key);
  if (cached) return cached;

  if (!data) {
    return { canvas: null, error: 'Enter QR data', tooSmall: false };
  }

  try {
    const unitWidth = measureUnitWidth('qrcode', data, {
      eclevel: el.errorCorrection,
      paddingwidth: 1,
      paddingheight: 1,
    });
    const scale = Math.max(1, Math.floor(side / Math.max(1, unitWidth)));

    const canvas = document.createElement('canvas');
    const qrOptions: bwipjs.RenderOptions & { eclevel?: string } = {
      bcid: 'qrcode',
      text: data,
      eclevel: el.errorCorrection,
      scale,
      backgroundcolor: 'ffffff',
      barcolor: '000000',
      monochrome: true,
      paddingwidth: 1,
      paddingheight: 1,
    };
    bwipjs.toCanvas(canvas, qrOptions);

    const tooSmall = side < 40 || canvas.width > side;
    const result: CodeRenderResult = { canvas, error: null, tooSmall };
    setCache(key, result);
    return result;
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Invalid QR data';
    return { canvas: null, error: message, tooSmall: false };
  }
}

/**
 * Draw a rendered barcode/QR canvas inside its element box at exact 1:1 native pixel
 * resolution whenever it fits, avoiding nearest-neighbor downscaling artifacts on text/bars.
 */
export function drawCodeCanvasInBox(
  ctx: CanvasRenderingContext2D,
  codeCanvas: HTMLCanvasElement,
  boxWidth: number,
  boxHeight: number
): void {
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, boxWidth, boxHeight);

  const cw = codeCanvas.width;
  const ch = codeCanvas.height;
  if (cw <= 0 || ch <= 0) return;

  ctx.imageSmoothingEnabled = false;
  if (cw <= boxWidth && ch <= boxHeight) {
    const dx = Math.floor((boxWidth - cw) / 2);
    const dy = Math.floor((boxHeight - ch) / 2);
    ctx.drawImage(codeCanvas, dx, dy, cw, ch);
  } else {
    const ratio = Math.min(boxWidth / cw, boxHeight / ch);
    const drawW = Math.max(1, Math.floor(cw * ratio));
    const drawH = Math.max(1, Math.floor(ch * ratio));
    const dx = Math.floor((boxWidth - drawW) / 2);
    const dy = Math.floor((boxHeight - drawH) / 2);
    ctx.drawImage(codeCanvas, dx, dy, drawW, drawH);
  }
}
