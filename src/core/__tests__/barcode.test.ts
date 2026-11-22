import { describe, expect, it, vi } from 'vitest';

const toCanvasSpy = vi.fn((canvas: HTMLCanvasElement, opts: Record<string, unknown>) => {
  const scale = typeof opts.scale === 'number' ? opts.scale : 1;
  canvas.width = 100 * scale;
  canvas.height = 40 * scale;
});

vi.mock('bwip-js/browser', () => ({
  default: {
    toCanvas: (canvas: HTMLCanvasElement, opts: Record<string, unknown>) =>
      toCanvasSpy(canvas, opts),
  },
}));

import { renderBarcodeCanvas } from '../rendering/barcode';

describe('barcode rendering options', () => {
  it('picks crisp integer scale fitting element width and omits textxalign=center for EAN13/UPCA', () => {
    toCanvasSpy.mockClear();
    renderBarcodeCanvas({
      barcodeData: '5901234123457',
      barcodeFormat: 'EAN13',
      showText: true,
      width: 240,
      height: 96,
    });
    // Last call is the final render (after unit-width probe)
    const eanOpts = toCanvasSpy.mock.calls.at(-1)?.[1] as Record<string, unknown>;
    expect(eanOpts.bcid).toBe('ean13');
    expect(eanOpts.scale).toBe(2); // floor(240 / 100) = 2
    expect(eanOpts.includetext).toBe(true);
    expect(eanOpts.textxalign).toBeUndefined();

    toCanvasSpy.mockClear();
    renderBarcodeCanvas({
      barcodeData: '012345678905',
      barcodeFormat: 'UPCA',
      showText: true,
      width: 240,
      height: 96,
    });
    const upcOpts = toCanvasSpy.mock.calls.at(-1)?.[1] as Record<string, unknown>;
    expect(upcOpts.bcid).toBe('upca');
    expect(upcOpts.scale).toBe(2);
    expect(upcOpts.textxalign).toBeUndefined();

    toCanvasSpy.mockClear();
    renderBarcodeCanvas({
      barcodeData: '12345678',
      barcodeFormat: 'CODE128',
      showText: true,
      width: 180,
      height: 96,
    });
    const c128Opts = toCanvasSpy.mock.calls.at(-1)?.[1] as Record<string, unknown>;
    expect(c128Opts.bcid).toBe('code128');
    expect(c128Opts.scale).toBe(1); // floor(180 / 100) = 1 -> zero downscaling
    expect(c128Opts.textxalign).toBe('center');
  });
});
