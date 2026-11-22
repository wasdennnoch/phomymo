import type {
  DitherFill,
  ImageElement,
  LabelElement,
  ShapeElement,
} from '@/core/schemas/label';
import type { RasterData } from '@/core/printers/types';
import { drawTextElement } from './textMetrics';
import {
  applyBrightnessContrast,
  bitsToRgba,
  ditherGrayscale,
  packBitsToRaster,
  rgbaToGrayscale,
  thresholdDither,
} from './dither';
import { renderBarcodeCanvas, renderQrCanvas } from './barcode';

const imageCache = new Map<string, HTMLImageElement>();
const imagePending = new Map<string, Promise<HTMLImageElement>>();

export function getCachedImage(src: string): HTMLImageElement | null {
  const img = imageCache.get(src);
  return img && img.complete && img.naturalWidth > 0 ? img : null;
}

export function loadImage(src: string): Promise<HTMLImageElement> {
  const cached = getCachedImage(src);
  if (cached) return Promise.resolve(cached);

  const existing = imagePending.get(src);
  if (existing) return existing;

  const promise = new Promise<HTMLImageElement>((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      imageCache.set(src, img);
      imagePending.delete(src);
      resolve(img);
    };
    img.onerror = (err) => {
      imagePending.delete(src);
      reject(err);
    };
    img.src = src;
  });

  imagePending.set(src, promise);
  return promise;
}

const DITHER_PATTERNS: Record<'dither-25' | 'dither-50' | 'dither-75', number[][]> = {
  'dither-25': [
    [1, 0, 0, 0],
    [0, 0, 0, 0],
    [0, 0, 1, 0],
    [0, 0, 0, 0],
  ],
  'dither-50': [
    [1, 0, 1, 0],
    [0, 1, 0, 1],
    [1, 0, 1, 0],
    [0, 1, 0, 1],
  ],
  'dither-75': [
    [1, 1, 1, 0],
    [1, 0, 1, 1],
    [1, 1, 1, 0],
    [1, 0, 1, 1],
  ],
};

export function resolveShapeFillStyle(
  ctx: CanvasRenderingContext2D,
  fill: DitherFill
): string | CanvasPattern | null {
  if (fill === 'none') return null;
  if (fill === 'black') return '#000000';
  if (fill === 'white') return '#ffffff';

  const matrix = DITHER_PATTERNS[fill];
  const tile = document.createElement('canvas');
  tile.width = 4;
  tile.height = 4;
  const tctx = tile.getContext('2d');
  if (!tctx) return '#888888';

  tctx.fillStyle = '#ffffff';
  tctx.fillRect(0, 0, 4, 4);
  tctx.fillStyle = '#000000';
  for (let y = 0; y < 4; y++) {
    for (let x = 0; x < 4; x++) {
      if (matrix[y][x]) {
        tctx.fillRect(x, y, 1, 1);
      }
    }
  }
  return ctx.createPattern(tile, 'repeat');
}

export function drawShapeElement(ctx: CanvasRenderingContext2D, el: ShapeElement): void {
  const { width, height, shapeType, fill, stroke, strokeWidth, cornerRadius } = el;
  const fillStyle = resolveShapeFillStyle(ctx, fill);
  const hasStroke = stroke !== 'none' && strokeWidth > 0;
  const strokeStyle = stroke === 'white' ? '#ffffff' : '#000000';

  ctx.save();

  if (shapeType === 'line') {
    ctx.strokeStyle = hasStroke ? strokeStyle : '#000000';
    ctx.lineWidth = Math.max(1, strokeWidth);
    ctx.lineCap = 'square';
    ctx.beginPath();
    ctx.moveTo(0, height / 2);
    ctx.lineTo(width, height / 2);
    ctx.stroke();
    ctx.restore();
    return;
  }

  ctx.beginPath();
  if (shapeType === 'rectangle') {
    const r = Math.min(cornerRadius, width / 2, height / 2);
    if (r > 0 && typeof ctx.roundRect === 'function') {
      ctx.roundRect(0, 0, width, height, r);
    } else if (r > 0) {
      ctx.moveTo(r, 0);
      ctx.arcTo(width, 0, width, height, r);
      ctx.arcTo(width, height, 0, height, r);
      ctx.arcTo(0, height, 0, 0, r);
      ctx.arcTo(0, 0, width, 0, r);
      ctx.closePath();
    } else {
      ctx.rect(0, 0, width, height);
    }
  } else if (shapeType === 'ellipse') {
    ctx.ellipse(width / 2, height / 2, width / 2, height / 2, 0, 0, Math.PI * 2);
  } else if (shapeType === 'triangle') {
    ctx.moveTo(width / 2, 0);
    ctx.lineTo(width, height);
    ctx.lineTo(0, height);
    ctx.closePath();
  }

  if (fillStyle) {
    ctx.fillStyle = fillStyle;
    ctx.fill();
  }
  if (hasStroke) {
    ctx.strokeStyle = strokeStyle;
    ctx.lineWidth = strokeWidth;
    ctx.stroke();
  }

  ctx.restore();
}

export function renderDitheredImageCanvas(
  el: ImageElement,
  img: HTMLImageElement
): HTMLCanvasElement {
  const w = Math.max(1, Math.round(el.width));
  const h = Math.max(1, Math.round(el.height));
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return canvas;

  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, w, h);
  ctx.drawImage(img, 0, 0, w, h);

  const imgData = ctx.getImageData(0, 0, w, h);
  const gray = applyBrightnessContrast(
    rgbaToGrayscale(imgData.data, w, h),
    el.brightness,
    el.contrast
  );
  const bits = ditherGrayscale(gray, w, h, el.dither);
  const rgba = bitsToRgba(bits, w, h);
  ctx.putImageData(new ImageData(new Uint8ClampedArray(rgba), w, h), 0, 0);

  return canvas;
}

export function drawElement(
  ctx: CanvasRenderingContext2D,
  el: LabelElement,
  loadedImages?: Map<string, HTMLImageElement>
): void {
  ctx.save();
  const cx = el.x + el.width / 2;
  const cy = el.y + el.height / 2;
  ctx.translate(cx, cy);
  if (el.rotation) {
    ctx.rotate((el.rotation * Math.PI) / 180);
  }
  ctx.translate(-el.width / 2, -el.height / 2);

  switch (el.type) {
    case 'text':
      drawTextElement(ctx, el);
      break;
    case 'shape':
      drawShapeElement(ctx, el);
      break;
    case 'barcode': {
      const res = renderBarcodeCanvas(el);
      if (res.canvas) {
        ctx.imageSmoothingEnabled = false;
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, el.width, el.height);
        ctx.drawImage(res.canvas, 0, 0, el.width, el.height);
      }
      break;
    }
    case 'qr': {
      const res = renderQrCanvas(el);
      if (res.canvas) {
        ctx.imageSmoothingEnabled = false;
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, el.width, el.height);
        const side = Math.min(el.width, el.height);
        const offsetX = (el.width - side) / 2;
        const offsetY = (el.height - side) / 2;
        ctx.drawImage(res.canvas, offsetX, offsetY, side, side);
      }
      break;
    }
    case 'image': {
      const img = loadedImages?.get(el.imageData) ?? getCachedImage(el.imageData);
      if (img) {
        const dithered = renderDitheredImageCanvas(el, img);
        ctx.imageSmoothingEnabled = false;
        ctx.drawImage(dithered, 0, 0, el.width, el.height);
      }
      break;
    }
  }

  ctx.restore();
}

export async function preloadElementImages(
  elements: LabelElement[]
): Promise<Map<string, HTMLImageElement>> {
  const map = new Map<string, HTMLImageElement>();
  const imageEls = elements.filter((el): el is ImageElement => el.type === 'image');
  await Promise.all(
    imageEls.map(async (el) => {
      try {
        const img = await loadImage(el.imageData);
        map.set(el.imageData, img);
      } catch {
        // Ignore broken images during rasterization
      }
    })
  );
  return map;
}

export function renderElementsToCanvas(
  elements: LabelElement[],
  widthPx: number,
  heightPx: number,
  shape: 'rect' | 'round' = 'rect',
  loadedImages?: Map<string, HTMLImageElement>
): HTMLCanvasElement {
  const w = Math.max(1, Math.round(widthPx));
  const h = Math.max(1, Math.round(heightPx));
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return canvas;

  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, w, h);

  if (shape === 'round') {
    ctx.save();
    ctx.beginPath();
    ctx.ellipse(w / 2, h / 2, w / 2, h / 2, 0, 0, Math.PI * 2);
    ctx.clip();
  }

  for (const el of elements) {
    drawElement(ctx, el, loadedImages);
  }

  if (shape === 'round') {
    ctx.restore();
  }

  return canvas;
}

export async function rasterizeLabel(
  elements: LabelElement[],
  widthPx: number,
  heightPx: number,
  shape: 'rect' | 'round' = 'rect'
): Promise<RasterData> {
  const loadedImages = await preloadElementImages(elements);
  const canvas = renderElementsToCanvas(elements, widthPx, heightPx, shape, loadedImages);
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) {
    return { data: new Uint8Array(0), widthBytes: 0, heightLines: 0 };
  }

  const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height);
  const gray = rgbaToGrayscale(imgData.data, canvas.width, canvas.height);
  // Per-element dithering is already applied to images and dither-filled shapes,
  // so thresholding at 128 preserves both exact dither dots and razor-sharp text/barcodes.
  const bits = thresholdDither(gray, canvas.width, canvas.height, 128);
  return packBitsToRaster(bits, canvas.width, canvas.height);
}

export function renderDitherPreviewCanvas(
  elements: LabelElement[],
  widthPx: number,
  heightPx: number,
  shape: 'rect' | 'round' = 'rect'
): HTMLCanvasElement {
  const canvas = renderElementsToCanvas(elements, widthPx, heightPx, shape);
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return canvas;

  const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height);
  const gray = rgbaToGrayscale(imgData.data, canvas.width, canvas.height);
  const bits = thresholdDither(gray, canvas.width, canvas.height, 128);
  const rgba = bitsToRgba(bits, canvas.width, canvas.height);
  ctx.putImageData(new ImageData(new Uint8ClampedArray(rgba), canvas.width, canvas.height), 0, 0);
  return canvas;
}
