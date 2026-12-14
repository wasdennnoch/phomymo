import { vi } from 'vitest';

export function mockCanvas2DContext() {
  const ctx = {
    fillStyle: '#ffffff',
    fillRect: vi.fn(),
    save: vi.fn(),
    restore: vi.fn(),
    scale: vi.fn(),
    getImageData: (_x: number, _y: number, w: number, h: number) => ({
      data: new Uint8ClampedArray(w * h * 4).fill(255),
      width: w,
      height: h,
    }),
  };

  const spy = vi
    .spyOn(HTMLCanvasElement.prototype, 'getContext')
    .mockReturnValue(ctx as unknown as CanvasRenderingContext2D);

  return {
    ctx,
    spy,
    restore: () => spy.mockRestore(),
  };
}
