import { PX_PER_MM } from '@/core/schemas/label';
import type {
  PrinterDefinition,
  PrinterDriver,
  PrinterTransport,
  PrintJobOptions,
  RasterData,
} from './types';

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
 * Clamp density to the P12's four hardware levels (1 = light ... 4 = very dark).
 */
export function p12DensityLevel(density: number): number {
  return Math.min(4, Math.max(1, Math.round(density)));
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

/**
 * Prepend/append blank raster rows along the tape feed axis for exact mm leading/trailing gaps.
 */
export function padRasterRows(
  raster: RasterData,
  leadRows: number,
  trailRows: number
): RasterData {
  const safeLead = Math.max(0, Math.round(leadRows));
  const safeTrail = Math.max(0, Math.round(trailRows));
  if (safeLead === 0 && safeTrail === 0) return raster;

  const totalRows = safeLead + raster.heightLines + safeTrail;
  const padded = new Uint8Array(raster.widthBytes * totalRows);
  padded.set(raster.data, safeLead * raster.widthBytes);

  return {
    data: padded,
    widthBytes: raster.widthBytes,
    heightLines: totalRows,
  };
}

// 5x7 pixel glyphs for density test labels 1-4 (pure bitmap so tests need no DOM canvas)
const DIGIT_GLYPHS: Record<number, string[]> = {
  1: ['..#..', '.##..', '..#..', '..#..', '..#..', '..#..', '.###.'],
  2: ['.###.', '#...#', '....#', '..##.', '.#...', '#....', '#####'],
  3: ['.###.', '#...#', '....#', '..##.', '....#', '#...#', '.###.'],
  4: ['...#.', '..##.', '.#.#.', '#..#.', '#####', '...#.', '...#.'],
};

/**
 * Generate a 12mm-tall density calibration strip (level 1-4) with a bold digit,
 * solid black bar, and 50% checkerboard swatch for comparing P12 heat levels.
 */
export function createP12DensityStripRaster(level: number): RasterData {
  const widthPx = 112; // 14mm wide strip
  const heightPx = 96; // 12mm tape height
  const widthBytes = widthPx / 8;
  const data = new Uint8Array(widthBytes * heightPx);

  const setPixel = (x: number, y: number) => {
    if (x < 0 || x >= widthPx || y < 0 || y >= heightPx) return;
    const byteIdx = y * widthBytes + (x >> 3);
    const bitIdx = 7 - (x & 7);
    data[byteIdx] |= 1 << bitIdx;
  };

  // Draw bold scaled digit (4x scale = 20x28px) on the left side
  const glyph = DIGIT_GLYPHS[level] ?? DIGIT_GLYPHS[1];
  const scale = 5;
  const digitOriginX = 6;
  const digitOriginY = Math.floor((heightPx - glyph.length * scale) / 2);
  for (let gy = 0; gy < glyph.length; gy++) {
    for (let gx = 0; gx < glyph[gy].length; gx++) {
      if (glyph[gy][gx] === '#') {
        for (let sy = 0; sy < scale; sy++) {
          for (let sx = 0; sx < scale; sx++) {
            setPixel(digitOriginX + gx * scale + sx, digitOriginY + gy * scale + sy);
          }
        }
      }
    }
  }

  // Solid black bar (x = 40..76)
  for (let y = 8; y < heightPx - 8; y++) {
    for (let x = 40; x < 76; x++) {
      setPixel(x, y);
    }
  }

  // 50% checkerboard dither swatch (x = 82..106)
  for (let y = 8; y < heightPx - 8; y++) {
    for (let x = 82; x < 106; x++) {
      if (((x + y) & 1) === 0) setPixel(x, y);
    }
  }

  return { data, widthBytes, heightLines: heightPx };
}

export const p12PrinterDefinition: PrinterDefinition = {
  id: 'p12',
  name: 'Phomemo P12 / P12 Pro',
  group: 'Tape Printers',
  description: '12mm continuous tape label maker (203 DPI)',
  dpi: 203,
  maxPrintWidthMm: 12,
  densityLevels: 4,
  defaultDensity: 3,
  densityLabels: ['Light', 'Medium', 'Dark', 'Very Dark'],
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

async function sendP12InitSequence(transport: PrinterTransport): Promise<void> {
  for (const packet of P12_CMD.INIT_SEQUENCE) {
    await transport.send(packet);
    if (transport.waitForResponse) {
      await transport.waitForResponse(500);
    } else {
      await transport.delay(100);
    }
  }
}

async function sendP12Raster(
  transport: PrinterTransport,
  raster: RasterData,
  onProgress?: (percent: number) => void
): Promise<void> {
  await transport.send(P12_CMD.HEADER(raster.widthBytes, raster.heightLines));

  const chunkSize = 128;
  const total = raster.data.length;
  for (let i = 0; i < total; i += chunkSize) {
    const chunk = raster.data.slice(i, Math.min(i + chunkSize, total));
    await transport.send(chunk);
    await transport.delay(20);
    if (onProgress && total > 0) {
      onProgress(Math.round(((i + chunk.length) / total) * 100));
    }
  }
}

export const p12Driver: PrinterDriver = {
  definition: p12PrinterDefinition,

  async print(transport: PrinterTransport, raster: RasterData, options: PrintJobOptions): Promise<void> {
    const rotated = rotateRaster90CW(raster);
    const leadRows = Math.round((options.leadMarginMm ?? 0) * PX_PER_MM);
    const trailRows = Math.round((options.trailMarginMm ?? 0) * PX_PER_MM);
    const padded = padRasterRows(rotated, leadRows, trailRows);

    await sendP12InitSequence(transport);

    const level = p12DensityLevel(options.density);
    await transport.send(P12_CMD.DENSITY(level));
    await transport.delay(50);

    await sendP12Raster(transport, padded, options.onProgress);

    if (options.feedAfterPrint !== false) {
      await transport.delay(100);
      await transport.send(P12_CMD.FEED);
      await transport.delay(50);
      await transport.send(P12_CMD.FEED);
    }
  },

  async printDensityTest(
    transport: PrinterTransport,
    onProgress?: (percent: number) => void
  ): Promise<void> {
    await sendP12InitSequence(transport);

    // P12 has 4 hardware density levels (1 = lightest, 4 = darkest)
    for (let level = 1; level <= 4; level++) {
      await transport.send(P12_CMD.DENSITY(level));
      await transport.delay(50);

      const strip = rotateRaster90CW(createP12DensityStripRaster(level));
      // Add 3mm blank gap between strips so levels are visually distinct
      const padded = padRasterRows(strip, 0, level < 4 ? 3 * PX_PER_MM : 0);

      await sendP12Raster(transport, padded, (pct) => {
        if (onProgress) {
          onProgress(Math.round(((level - 1 + pct / 100) / 4) * 100));
        }
      });
      await transport.delay(100);
    }

    await transport.send(P12_CMD.FEED);
    await transport.delay(50);
    await transport.send(P12_CMD.FEED);
    onProgress?.(100);
  },
};
