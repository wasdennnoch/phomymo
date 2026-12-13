import type { DitherAlgorithm, LabelElement } from '@/core/schemas/label';
import type { PrinterAlignment, RasterData } from '@/core/printers/types';

// Normalized 4x4 Bayer threshold matrix scaled to 0..255
const BAYER_4X4 = [
  [0, 128, 32, 160],
  [192, 64, 224, 96],
  [48, 176, 16, 144],
  [240, 112, 208, 80],
] as const;

export function rgbaToGrayscale(
  rgba: Uint8ClampedArray,
  width: number,
  height: number
): Float32Array {
  const count = width * height;
  const gray = new Float32Array(count);

  for (let i = 0; i < count; i++) {
    const idx = i * 4;
    const alpha = rgba[idx + 3] / 255;
    // Composite transparent pixels over white thermal paper.
    const r = rgba[idx] * alpha + 255 * (1 - alpha);
    const g = rgba[idx + 1] * alpha + 255 * (1 - alpha);
    const b = rgba[idx + 2] * alpha + 255 * (1 - alpha);
    gray[i] = 0.299 * r + 0.587 * g + 0.114 * b;
  }

  return gray;
}

export function applyBrightnessContrast(
  gray: Float32Array,
  brightness: number,
  contrast: number
): Float32Array {
  if (brightness === 0 && contrast === 0) {
    return gray;
  }

  const out = new Float32Array(gray.length);
  const brightOffset = (brightness / 100) * 255;
  const c = (contrast / 100) * 255;
  const factor = (259 * (c + 255)) / (255 * (259 - c));

  for (let i = 0; i < gray.length; i++) {
    let val = gray[i] + brightOffset;
    val = factor * (val - 128) + 128;
    out[i] = Math.max(0, Math.min(255, val));
  }

  return out;
}

/** Returns 1 for black dot, 0 for white dot. */
export function thresholdDither(
  gray: Float32Array,
  width: number,
  height: number,
  threshold = 128
): Uint8Array {
  const bits = new Uint8Array(width * height);
  for (let i = 0; i < bits.length; i++) {
    bits[i] = gray[i] < threshold ? 1 : 0;
  }
  return bits;
}

export function floydSteinbergDither(
  gray: Float32Array,
  width: number,
  height: number
): Uint8Array {
  const buf = new Float32Array(gray);
  const bits = new Uint8Array(width * height);

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = y * width + x;
      const oldVal = buf[i];
      const newVal = oldVal < 128 ? 0 : 255;
      bits[i] = newVal === 0 ? 1 : 0;
      const err = oldVal - newVal;

      if (x + 1 < width) buf[i + 1] += err * (7 / 16);
      if (y + 1 < height) {
        if (x > 0) buf[i + width - 1] += err * (3 / 16);
        buf[i + width] += err * (5 / 16);
        if (x + 1 < width) buf[i + width + 1] += err * (1 / 16);
      }
    }
  }

  return bits;
}

export function atkinsonDither(
  gray: Float32Array,
  width: number,
  height: number
): Uint8Array {
  const buf = new Float32Array(gray);
  const bits = new Uint8Array(width * height);

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = y * width + x;
      const oldVal = buf[i];
      const newVal = oldVal < 128 ? 0 : 255;
      bits[i] = newVal === 0 ? 1 : 0;
      const err = (oldVal - newVal) / 8;

      if (x + 1 < width) buf[i + 1] += err;
      if (x + 2 < width) buf[i + 2] += err;
      if (y + 1 < height) {
        if (x > 0) buf[i + width - 1] += err;
        buf[i + width] += err;
        if (x + 1 < width) buf[i + width + 1] += err;
      }
      if (y + 2 < height) {
        buf[i + width * 2] += err;
      }
    }
  }

  return bits;
}

export function orderedDither(
  gray: Float32Array,
  width: number,
  height: number
): Uint8Array {
  const bits = new Uint8Array(width * height);

  for (let y = 0; y < height; y++) {
    const row = BAYER_4X4[y & 3];
    for (let x = 0; x < width; x++) {
      const i = y * width + x;
      bits[i] = gray[i] < row[x & 3] + 8 ? 1 : 0;
    }
  }

  return bits;
}

export function ditherGrayscale(
  gray: Float32Array,
  width: number,
  height: number,
  algorithm: DitherAlgorithm
): Uint8Array {
  switch (algorithm) {
    case 'threshold':
      return thresholdDither(gray, width, height);
    case 'atkinson':
      return atkinsonDither(gray, width, height);
    case 'ordered':
      return orderedDither(gray, width, height);
    case 'floyd-steinberg':
    default:
      return floydSteinbergDither(gray, width, height);
  }
}

export function packBitsToRaster(bits: Uint8Array, width: number, height: number): RasterData {
  const widthBytes = Math.ceil(width / 8);
  const data = new Uint8Array(widthBytes * height);

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (bits[y * width + x]) {
        const byteIdx = y * widthBytes + (x >> 3);
        const bitIdx = 7 - (x & 7);
        data[byteIdx] |= 1 << bitIdx;
      }
    }
  }

  return {
    data,
    widthBytes,
    heightLines: height,
  };
}

/**
 * Pad or crop packed 1-bit raster rows to match a fixed printer head width in bytes.
 */
export function alignRasterToWidth(
  raster: RasterData,
  targetWidthBytes: number,
  alignment: PrinterAlignment = 'center'
): RasterData {
  if (targetWidthBytes <= 0 || raster.widthBytes === targetWidthBytes) {
    return raster;
  }

  const out = new Uint8Array(targetWidthBytes * raster.heightLines);
  const copyBytes = Math.min(raster.widthBytes, targetWidthBytes);

  if (raster.widthBytes < targetWidthBytes) {
    const padBytes = targetWidthBytes - raster.widthBytes;
    const dstOffset =
      alignment === 'left' ? 0 : alignment === 'right' ? padBytes : Math.floor(padBytes / 2);

    for (let y = 0; y < raster.heightLines; y++) {
      const srcStart = y * raster.widthBytes;
      out.set(raster.data.subarray(srcStart, srcStart + copyBytes), y * targetWidthBytes + dstOffset);
    }
  } else {
    const excessBytes = raster.widthBytes - targetWidthBytes;
    const srcOffset =
      alignment === 'left' ? 0 : alignment === 'right' ? excessBytes : Math.floor(excessBytes / 2);

    for (let y = 0; y < raster.heightLines; y++) {
      const srcStart = y * raster.widthBytes + srcOffset;
      out.set(raster.data.subarray(srcStart, srcStart + copyBytes), y * targetWidthBytes);
    }
  }

  return {
    data: out,
    widthBytes: targetWidthBytes,
    heightLines: raster.heightLines,
  };
}

export function bitsToRgba(bits: Uint8Array, width: number, height: number): Uint8ClampedArray {
  const rgba = new Uint8ClampedArray(width * height * 4);
  for (let i = 0; i < bits.length; i++) {
    const v = bits[i] ? 0 : 255;
    const idx = i * 4;
    rgba[idx] = v;
    rgba[idx + 1] = v;
    rgba[idx + 2] = v;
    rgba[idx + 3] = 255;
  }
  return rgba;
}

export function shouldUseDithering(elements: LabelElement[]): boolean {
  return elements.some(
    (el) =>
      el.type === 'image' ||
      (el.type === 'shape' && el.fill.startsWith('dither-'))
  );
}
