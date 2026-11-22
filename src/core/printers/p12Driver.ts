import type { PrinterDefinition, PrinterDriver, PrinterTransport, PrintJobOptions, RasterData } from './types';

export const P12_CMD = {
  // 6-packet proprietary init sequence (soburi/phomemo_p12 protocol)
  INIT_SEQUENCE: [
    new Uint8Array([0x1f, 0x11, 0x38]),
    new Uint8Array([0x1f, 0x11, 0x11, 0x1f, 0x11, 0x12, 0x1f, 0x11, 0x09, 0x1f, 0x11, 0x13]),
    new Uint8Array([0x1f, 0x11, 0x09]),
    new Uint8Array([0x1f, 0x11, 0x19, 0x1f, 0x11, 0x11]),
    new Uint8Array([0x1f, 0x11, 0x19]),
    new Uint8Array([0x1f, 0x11, 0x07]),
  ],
  // 1F 11 02 nn (nn = 1 light ... 4 very dark). Persists until power-off (upstream PR #53).
  DENSITY: (level: number) => new Uint8Array([0x1f, 0x11, 0x02, level]),
  // ESC @ + GS v 0 \0 + 16-bit LE widthBytes + 16-bit LE rows
  HEADER: (widthBytes: number, rows: number) =>
    new Uint8Array([
      0x1b, 0x40,
      0x1d, 0x76, 0x30, 0x00,
      widthBytes & 0xff,
      (widthBytes >> 8) & 0xff,
      rows & 0xff,
      (rows >> 8) & 0xff,
    ]),
  // ESC d 13 (feed 13 lines)
  FEED: new Uint8Array([0x1b, 0x64, 0x0d]),
} as const;

/**
 * Map UI density (1-8) to the P12's four density levels (1-4):
 * 1-2 -> 1 (light), 3-4 -> 2, 5-6 -> 3, 7-8 -> 4 (very dark)
 */
export function p12DensityLevel(density: number): number {
  return Math.min(4, Math.max(1, Math.ceil(density / 2)));
}

/**
 * Rotate 1-bit packed raster data 90 degrees clockwise.
 * Tape printers (P12, D30) feed lengthwise, so landscape designs rotate sideways.
 */
export function rotateRaster90CW(raster: RasterData): RasterData {
  const { data, widthBytes, heightLines } = raster;
  const srcWidthPx = widthBytes * 8;
  const srcHeightPx = heightLines;

  const dstWidthPx = srcHeightPx;
  const dstHeightPx = srcWidthPx;
  const dstWidthBytes = Math.ceil(dstWidthPx / 8);
  const rotated = new Uint8Array(dstWidthBytes * dstHeightPx);

  for (let srcY = 0; srcY < srcHeightPx; srcY++) {
    for (let srcX = 0; srcX < srcWidthPx; srcX++) {
      const srcByteIdx = srcY * widthBytes + (srcX >> 3);
      const srcBitIdx = 7 - (srcX & 7);
      if ((data[srcByteIdx] >> srcBitIdx) & 1) {
        const dstX = srcHeightPx - 1 - srcY;
        const dstY = srcX;
        const dstByteIdx = dstY * dstWidthBytes + (dstX >> 3);
        const dstBitIdx = 7 - (dstX & 7);
        rotated[dstByteIdx] |= 1 << dstBitIdx;
      }
    }
  }

  return {
    data: rotated,
    widthBytes: dstWidthBytes,
    heightLines: dstHeightPx,
  };
}

export const p12PrinterDefinition: PrinterDefinition = {
  id: 'p12',
  name: 'Phomemo P12 / P12 Pro',
  group: 'Tape Printers',
  description: '12mm continuous tape label maker (203 DPI)',
  dpi: 203,
  maxPrintWidthMm: 12,
  rotated: true,
  supportsContinuous: true,
  tapeWidthsMm: [12],
  defaultTapeWidthMm: 12,
  namePatterns: ['P12 PRO', 'P12PRO', 'P12'],
  defaultPresetId: 'continuous',
  presets: [
    {
      id: 'continuous',
      label: 'Continuous (12mm)',
      widthMm: 40,
      heightMm: 12,
      shape: 'rect',
      continuous: true,
      autoWidth: true,
    },
    { id: '40x12', label: '40 × 12 mm', widthMm: 40, heightMm: 12, shape: 'rect', continuous: true, autoWidth: false },
    { id: '30x12', label: '30 × 12 mm', widthMm: 30, heightMm: 12, shape: 'rect', continuous: true, autoWidth: false },
    { id: '22x12', label: '22 × 12 mm', widthMm: 22, heightMm: 12, shape: 'rect', continuous: true, autoWidth: false },
    { id: '12x12', label: '12 × 12 mm', widthMm: 12, heightMm: 12, shape: 'rect', continuous: true, autoWidth: false },
  ],
};

export const p12Driver: PrinterDriver = {
  definition: p12PrinterDefinition,

  async print(transport: PrinterTransport, raster: RasterData, options: PrintJobOptions): Promise<void> {
    const rotated = rotateRaster90CW(raster);

    for (const packet of P12_CMD.INIT_SEQUENCE) {
      await transport.send(packet);
      if (transport.waitForResponse) {
        await transport.waitForResponse(500);
      } else {
        await transport.delay(100);
      }
    }

    const level = p12DensityLevel(options.density);
    await transport.send(P12_CMD.DENSITY(level));
    await transport.delay(50);

    await transport.send(P12_CMD.HEADER(rotated.widthBytes, rotated.heightLines));

    const chunkSize = 128;
    const total = rotated.data.length;
    for (let i = 0; i < total; i += chunkSize) {
      const chunk = rotated.data.slice(i, Math.min(i + chunkSize, total));
      await transport.send(chunk);
      await transport.delay(20);
      if (options.onProgress && total > 0) {
        options.onProgress(Math.round(((i + chunk.length) / total) * 100));
      }
    }

    await transport.delay(100);
    await transport.send(P12_CMD.FEED);
    await transport.delay(50);
    await transport.send(P12_CMD.FEED);
  },
};
