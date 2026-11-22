import { describe, expect, it, vi } from 'vitest';

const toCanvasSpy = vi.fn();
vi.mock('bwip-js/browser', () => ({
  default: {
    toCanvas: (...args: unknown[]) => toCanvasSpy(...args),
  },
}));

import { renderBarcodeCanvas } from '../rendering/barcode';

describe('barcode rendering options', () => {
  it('omits textxalign=center for EAN13 and UPCA so center guard bars do not overlap digits', () => {
    toCanvasSpy.mockClear();
    renderBarcodeCanvas({
      barcodeData: '5901234123457',
      barcodeFormat: 'EAN13',
      showText: true,
      width: 180,
      height: 96,
    });
    expect(toCanvasSpy).toHaveBeenCalledTimes(1);
    const eanOpts = toCanvasSpy.mock.calls[0][1] as Record<string, unknown>;
    expect(eanOpts.bcid).toBe('ean13');
    expect(eanOpts.includetext).toBe(true);
    expect(eanOpts.textxalign).toBeUndefined();

    toCanvasSpy.mockClear();
    renderBarcodeCanvas({
      barcodeData: '012345678905',
      barcodeFormat: 'UPCA',
      showText: true,
      width: 180,
      height: 96,
    });
    const upcOpts = toCanvasSpy.mock.calls[0][1] as Record<string, unknown>;
    expect(upcOpts.bcid).toBe('upca');
    expect(upcOpts.textxalign).toBeUndefined();

    toCanvasSpy.mockClear();
    renderBarcodeCanvas({
      barcodeData: '12345678',
      barcodeFormat: 'CODE128',
      showText: true,
      width: 180,
      height: 96,
    });
    const c128Opts = toCanvasSpy.mock.calls[0][1] as Record<string, unknown>;
    expect(c128Opts.bcid).toBe('code128');
    expect(c128Opts.textxalign).toBe('center');
  });
});
