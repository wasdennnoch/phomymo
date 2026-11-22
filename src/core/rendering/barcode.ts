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

function setCache(key: string, value: CodeRenderResult) {
  if (codeCache.size >= MAX_CACHE_ENTRIES) {
    const oldestKey = codeCache.keys().next().value;
    if (oldestKey !== undefined) {
      codeCache.delete(oldestKey);
    }
  }
  codeCache.set(key, value);
}

export function renderBarcodeCanvas(el: Pick<BarcodeElement, 'barcodeData' | 'barcodeFormat' | 'showText' | 'width' | 'height'>): CodeRenderResult {
  const data = el.barcodeData.trim();
  const key = `bc:${el.barcodeFormat}:${el.showText ? 1 : 0}:${Math.round(el.width)}x${Math.round(el.height)}:${data}`;
  const cached = codeCache.get(key);
  if (cached) return cached;

  if (!data) {
    return { canvas: null, error: 'Enter barcode data', tooSmall: false };
  }

  try {
    const canvas = document.createElement('canvas');
    const barHeightMm = Math.max(4, Math.round((el.height * (el.showText ? 0.65 : 0.88)) / 3.5));

    const options: bwipjs.RenderOptions = {
      bcid: BCID_MAP[el.barcodeFormat],
      text: data,
      scale: 2,
      height: barHeightMm,
      includetext: el.showText,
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

    const tooSmall = canvas.width > el.width * 2.5 || el.width < 60;
    const result: CodeRenderResult = { canvas, error: null, tooSmall };
    setCache(key, result);
    return result;
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Invalid barcode data';
    return { canvas: null, error: message, tooSmall: false };
  }
}

export function renderQrCanvas(el: Pick<QrElement, 'qrData' | 'errorCorrection' | 'width' | 'height'>): CodeRenderResult {
  const data = el.qrData.trim();
  const key = `qr:${el.errorCorrection}:${Math.round(el.width)}x${Math.round(el.height)}:${data}`;
  const cached = codeCache.get(key);
  if (cached) return cached;

  if (!data) {
    return { canvas: null, error: 'Enter QR data', tooSmall: false };
  }

  try {
    const canvas = document.createElement('canvas');
    const qrOptions: bwipjs.RenderOptions & { eclevel?: string } = {
      bcid: 'qrcode',
      text: data,
      eclevel: el.errorCorrection,
      scale: 3,
      backgroundcolor: 'ffffff',
      barcolor: '000000',
      monochrome: true,
      paddingwidth: 1,
      paddingheight: 1,
    };
    bwipjs.toCanvas(canvas, qrOptions);

    const minDim = Math.min(el.width, el.height);
    const tooSmall = minDim < 40;
    const result: CodeRenderResult = { canvas, error: null, tooSmall };
    setCache(key, result);
    return result;
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Invalid QR data';
    return { canvas: null, error: message, tooSmall: false };
  }
}
