import { describe, expect, it, vi } from 'vitest';
import {
  alignRasterToWidth,
  applyBrightnessContrast,
  atkinsonDither,
  bitsToRgba,
  floydSteinbergDither,
  orderedDither,
  packBitsToRaster,
  rgbaToGrayscale,
  thresholdDither,
} from '../rendering/dither';
import { dpiToCanvasScale, rasterizeLabel } from '../rendering/rasterizer';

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

  it.each([
    { alignment: 'left' as const, expectedRow0: [0xaa, 0x55, 0x00, 0x00, 0x00], expectedRow1: [0x11, 0x22, 0x00, 0x00, 0x00] },
    { alignment: 'center' as const, expectedRow0: [0x00, 0xaa, 0x55, 0x00, 0x00], expectedRow1: [0x00, 0x11, 0x22, 0x00, 0x00] },
    { alignment: 'right' as const, expectedRow0: [0x00, 0x00, 0x00, 0xaa, 0x55], expectedRow1: [0x00, 0x00, 0x00, 0x11, 0x22] },
  ])('pads narrower rasters with $alignment alignment', ({ alignment, expectedRow0, expectedRow1 }) => {
    const src = {
      data: new Uint8Array([0xaa, 0x55, 0x11, 0x22]),
      widthBytes: 2,
      heightLines: 2,
    };
    const aligned = alignRasterToWidth(src, 5, alignment);
    expect(aligned.widthBytes).toBe(5);
    expect(aligned.heightLines).toBe(2);
    expect(Array.from(aligned.data)).toEqual([...expectedRow0, ...expectedRow1]);
  });

  it.each([
    { alignment: 'left' as const, expected: [0x10, 0x20] },
    { alignment: 'center' as const, expected: [0x20, 0x30] },
    { alignment: 'right' as const, expected: [0x30, 0x40] },
  ])('crops wider rasters with $alignment alignment', ({ alignment, expected }) => {
    const src = {
      data: new Uint8Array([0x10, 0x20, 0x30, 0x40]),
      widthBytes: 4,
      heightLines: 1,
    };
    const aligned = alignRasterToWidth(src, 2, alignment);
    expect(aligned.widthBytes).toBe(2);
    expect(Array.from(aligned.data)).toEqual(expected);
  });

  it('returns the original raster when width already matches target', () => {
    const src = { data: new Uint8Array([0xff, 0x00]), widthBytes: 2, heightLines: 1 };
    expect(alignRasterToWidth(src, 2, 'right')).toBe(src);
  });

  it('scales canvas dimensions for 300 DPI printers and aligns raster output', async () => {
    expect(dpiToCanvasScale(203)).toBe(1);
    expect(dpiToCanvasScale(undefined)).toBe(1);
    expect(dpiToCanvasScale(300)).toBeCloseTo(300 / 203, 5);

    const scaleSpy = vi.fn();
    const fakeCtx = {
      fillStyle: '#ffffff',
      fillRect: vi.fn(),
      save: vi.fn(),
      restore: vi.fn(),
      scale: scaleSpy,
      getImageData: (_x: number, _y: number, w: number, h: number) => ({
        data: new Uint8ClampedArray(w * h * 4).fill(255),
        width: w,
        height: h,
      }),
    };
    const getContextSpy = vi
      .spyOn(HTMLCanvasElement.prototype, 'getContext')
      .mockReturnValue(fakeCtx as unknown as CanvasRenderingContext2D);

    try {
      const raster = await rasterizeLabel([], 160, 80, 'rect', {
        dpi: 300,
        targetWidthBytes: 78,
        alignment: 'left',
      });
      expect(scaleSpy).toHaveBeenCalledWith(300 / 203, 300 / 203);
      expect(raster.widthBytes).toBe(78);
      expect(raster.heightLines).toBe(Math.round(80 * (300 / 203)));
    } finally {
      getContextSpy.mockRestore();
    }
  });
});
