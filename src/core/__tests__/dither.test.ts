import { describe, expect, it } from 'vitest';
import {
  applyBrightnessContrast,
  atkinsonDither,
  bitsToRgba,
  floydSteinbergDither,
  orderedDither,
  packBitsToRaster,
  rgbaToGrayscale,
  thresholdDither,
} from '../rendering/dither';

describe('dither and raster packing', () => {
  it('composites transparent RGBA pixels over white background', () => {
    const rgba = new Uint8ClampedArray([
      0, 0, 0, 255,       // solid black -> 0
      255, 255, 255, 255, // solid white -> 255
      0, 0, 0, 0,         // transparent -> 255 (white paper)
    ]);
    const gray = rgbaToGrayscale(rgba, 3, 1);
    expect(gray[0]).toBeCloseTo(0);
    expect(gray[1]).toBeCloseTo(255);
    expect(gray[2]).toBeCloseTo(255);
  });

  it('applies brightness and contrast clamped to [0, 255]', () => {
    const gray = new Float32Array([0, 128, 255]);
    const brighter = applyBrightnessContrast(gray, 50, 0);
    expect(brighter[0]).toBeGreaterThan(100);
    expect(brighter[2]).toBe(255);

    const highContrast = applyBrightnessContrast(new Float32Array([100, 150]), 0, 80);
    expect(highContrast[0]).toBeLessThan(100);
    expect(highContrast[1]).toBeGreaterThan(150);
  });

  it('produces ~50% black dots for mid-gray across all dither algorithms', () => {
    const w = 16;
    const h = 16;
    const midGray = new Float32Array(w * h).fill(127);

    const fs = floydSteinbergDither(midGray, w, h);
    const atk = atkinsonDither(midGray, w, h);
    const ord = orderedDither(midGray, w, h);

    const sum = (arr: Uint8Array) => arr.reduce((a, b) => a + b, 0);
    expect(sum(fs)).toBeGreaterThan(100);
    expect(sum(fs)).toBeLessThan(156);
    expect(sum(atk)).toBeGreaterThan(100);
    expect(sum(atk)).toBeLessThan(156);
    expect(sum(ord)).toBeGreaterThan(100);
    expect(sum(ord)).toBeLessThan(156);
  });

  it('packs 1-bit pixel rows MSB-first into bytes', () => {
    // 10 pixels wide -> 2 bytes per row
    const gray = new Float32Array([
      0, 255, 0, 255, 255, 255, 255, 0, 0, 255, // bits: 10100001 10(000000) -> 0xA1, 0x80
    ]);
    const bits = thresholdDither(gray, 10, 1);
    const raster = packBitsToRaster(bits, 10, 1);

    expect(raster.widthBytes).toBe(2);
    expect(raster.heightLines).toBe(1);
    expect(Array.from(raster.data)).toEqual([0xa1, 0x80]);

    const rgba = bitsToRgba(bits, 10, 1);
    expect(rgba[0]).toBe(0);   // black pixel
    expect(rgba[4]).toBe(255); // white pixel
  });
});
