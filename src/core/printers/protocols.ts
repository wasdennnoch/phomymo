import { PX_PER_MM } from '@/core/schemas/label';
import { padRasterRows, rotateRaster90CW } from './p12Driver';
import type {
  PrinterDefinition,
  PrinterDriver,
  PrinterTransport,
  TransportKind,
} from './types';

const HEAT_TIMES = [40, 60, 80, 100, 120, 140, 160, 200] as const;

export function densityToHeatTime(density: number): number {
  const idx = Math.max(0, Math.min(HEAT_TIMES.length - 1, Math.round(density) - 1));
  return HEAT_TIMES[idx];
}

export const ESCPOS_CMD = {
  INIT: new Uint8Array([0x1b, 0x40]),
  FEED: (dots: number) => new Uint8Array([0x1b, 0x4a, Math.max(0, Math.min(255, Math.round(dots)))]),
  DENSITY: (level: number) => new Uint8Array([0x1d, 0x7c, level]),
  HEAT_SETTINGS: (maxDots: number, heatTime: number, heatInterval: number) =>
    new Uint8Array([0x1b, 0x37, maxDots, heatTime, heatInterval]),
  LINE_SPACING: (dots: number) => new Uint8Array([0x1b, 0x33, dots]),
  RASTER_HEADER: (widthBytes: number, heightLines: number) =>
    new Uint8Array([
      0x1d, 0x76, 0x30, 0x00,
      widthBytes & 0xff,
      (widthBytes >> 8) & 0xff,
      heightLines & 0xff,
      (heightLines >> 8) & 0xff,
    ]),
} as const;

export const D_SERIES_CMD = {
  MEDIA_TYPE: (continuous: boolean) => new Uint8Array([0x1f, 0x11, continuous ? 0x0b : 0x0a]),
  HEADER: (widthBytes: number, rows: number) =>
    new Uint8Array([
      0x1b, 0x40,
      0x1d, 0x76, 0x30, 0x00,
      widthBytes & 0xff,
      (widthBytes >> 8) & 0xff,
      rows & 0xff,
      (rows >> 8) & 0xff,
    ]),
  END: new Uint8Array([0x1b, 0x64, 0x00]),
} as const;

export const M02_CMD = {
  PREFIX: new Uint8Array([0x10, 0xff, 0xfe, 0x01]),
} as const;

export const M04_CMD = {
  DENSITY: (level: number) => new Uint8Array([0x1f, 0x11, 0x02, level]),
  HEAT: (param: number) => new Uint8Array([0x1f, 0x11, 0x37, param]),
  INIT: new Uint8Array([0x1f, 0x11, 0x0b]),
  COMPRESSION: (mode: number) => new Uint8Array([0x1f, 0x11, 0x35, mode]),
  FEED: new Uint8Array([0x1b, 0x64, 0x02]),
} as const;

export const M110_CMD = {
  SPEED: (speed: number) => new Uint8Array([0x1b, 0x4e, 0x0d, speed]),
  DENSITY: (density: number) => new Uint8Array([0x1b, 0x4e, 0x04, density]),
  MEDIA_TYPE: (type: number) => new Uint8Array([0x1f, 0x11, type]),
  FOOTER: new Uint8Array([0x1f, 0xf0, 0x05, 0x00, 0x1f, 0xf0, 0x03, 0x00]),
} as const;

const encoder = new TextEncoder();
export const TSPL_CMD = {
  SIZE: (widthMm: number, heightMm: number) => encoder.encode(`SIZE ${widthMm} mm, ${heightMm} mm\r\n`),
  GAP: (gapMm: number) => encoder.encode(`GAP ${gapMm} mm, 0 mm\r\n`),
  OFFSET: (mm: number) => encoder.encode(`OFFSET ${mm} mm\r\n`),
  DENSITY: (level: number) => encoder.encode(`DENSITY ${level}\r\n`),
  SPEED: (speed: number) => encoder.encode(`SPEED ${speed}\r\n`),
  DIRECTION: (dir: number, mirror = 0) => encoder.encode(`DIRECTION ${dir},${mirror}\r\n`),
  CLS: () => encoder.encode('CLS\r\n'),
  BITMAP_HEADER: (x: number, y: number, widthBytes: number, heightDots: number) =>
    encoder.encode(`BITMAP ${x},${y},${widthBytes},${heightDots},0,`),
  CRLF: encoder.encode('\r\n'),
  PRINT: (copies = 1) => encoder.encode(`PRINT ${copies}\r\n`),
  END: () => encoder.encode('END\r\n'),
} as const;

async function sendChunked(
  transport: PrinterTransport,
  data: Uint8Array,
  chunkSize: number,
  delayMs: number,
  onProgress?: (percent: number) => void
): Promise<void> {
  const total = data.length;
  for (let i = 0; i < total; i += chunkSize) {
    const chunk = data.slice(i, Math.min(i + chunkSize, total));
    await transport.send(chunk);
    await transport.delay(delayMs);
    if (onProgress && total > 0) {
      onProgress(Math.round(((i + chunk.length) / total) * 100));
    }
  }
}

async function printEscPosDensityTest(
  transport: PrinterTransport,
  onProgress?: (percent: number) => void,
  transportKind?: TransportKind
): Promise<void> {
  const isUsb = (transportKind ?? transport.kind) === 'usb';
  const stripHeight = 30;
  const widthBytes = 40; // 320px = 40mm
  const stripData = new Uint8Array(widthBytes * stripHeight).fill(0xff);

  for (let density = 1; density <= 8; density++) {
    onProgress?.(Math.round(((density - 1) / 8) * 100));
    await transport.send(ESCPOS_CMD.INIT);
    await transport.delay(50);
    await transport.send(ESCPOS_CMD.HEAT_SETTINGS(7, densityToHeatTime(density), 2));
    await transport.delay(30);
    await transport.send(ESCPOS_CMD.DENSITY(density));
    await transport.delay(30);
    await transport.send(ESCPOS_CMD.RASTER_HEADER(widthBytes, stripHeight));
    await sendChunked(transport, stripData, isUsb ? 512 : 128, isUsb ? 10 : 20);

    if (density < 8) {
      await transport.delay(200);
      await transport.send(ESCPOS_CMD.FEED(8));
      await transport.delay(300);
    }
  }

  await transport.delay(300);
  await transport.send(ESCPOS_CMD.FEED(48));
  await transport.delay(500);
  onProgress?.(100);
}

/** D-series (D30, D35, D50, Q30, Q30S): rotated 90° CW with continuous/die-cut media flag. */
export function createDSeriesDriver(definition: PrinterDefinition): PrinterDriver {
  return {
    definition,
    async print(transport, raster, options) {
      const rotated = rotateRaster90CW(raster);
      let printRaster = rotated;

      if (options.continuous) {
        // D30 has ~7mm (56 dots) head-to-cutter offset; ESC J is ignored in continuous mode.
        const leadRows = Math.round((options.leadMarginMm ?? 0) * PX_PER_MM);
        const cutterOffset = options.feedAfterPrint !== false ? 56 : 0;
        const trailRows = cutterOffset + Math.round((options.trailMarginMm ?? 0) * PX_PER_MM);
        printRaster = padRasterRows(rotated, leadRows, trailRows);
      }

      // Send both confirmed 1F 11 02 (clamped to safe 1..4 range) and ESC 7 heat timing.
      const dSeriesDensity = Math.min(4, Math.max(1, Math.ceil(options.density / 2)));
      await transport.send(M04_CMD.DENSITY(dSeriesDensity));
      await transport.delay(30);
      await transport.send(ESCPOS_CMD.HEAT_SETTINGS(7, densityToHeatTime(options.density), 2));
      await transport.delay(30);
      await transport.send(D_SERIES_CMD.MEDIA_TYPE(options.continuous));
      await transport.delay(30);
      await transport.send(D_SERIES_CMD.HEADER(printRaster.widthBytes, printRaster.heightLines));
      await sendChunked(transport, printRaster.data, 128, 20, options.onProgress);
      await transport.delay(100);
      await transport.send(D_SERIES_CMD.END);
    },
    async printDensityTest(transport, onProgress) {
      const tapeBytes = definition.defaultTapeWidthMm ?? 12;
      const stripRows = 32; // 4mm bar per density level
      const gapRows = 16; // 2mm gap between bars
      for (let density = 1; density <= 8; density++) {
        onProgress?.(Math.round(((density - 1) / 8) * 100));
        const bar = {
          data: new Uint8Array(tapeBytes * stripRows).fill(0xff),
          widthBytes: tapeBytes,
          heightLines: stripRows,
        };
        const padded = padRasterRows(bar, 0, density === 8 ? 56 : gapRows);
        const dSeriesDensity = Math.min(4, Math.max(1, Math.ceil(density / 2)));
        await transport.send(M04_CMD.DENSITY(dSeriesDensity));
        await transport.delay(30);
        await transport.send(ESCPOS_CMD.HEAT_SETTINGS(7, densityToHeatTime(density), 2));
        await transport.delay(30);
        await transport.send(D_SERIES_CMD.MEDIA_TYPE(true));
        await transport.delay(30);
        await transport.send(D_SERIES_CMD.HEADER(padded.widthBytes, padded.heightLines));
        await sendChunked(transport, padded.data, 128, 20);
        await transport.delay(80);
      }
      await transport.send(D_SERIES_CMD.END);
      onProgress?.(100);
    },
  };
}

/** Standard M-series ESC/POS (M03, T02, M200, M220, M221, M250, M260) over BLE or USB. */
export function createMSeriesDriver(definition: PrinterDefinition): PrinterDriver {
  const isM200Family = definition.group === 'M200 Series';
  return {
    definition,
    async print(transport, raster, options) {
      const isUsb = (options.transportKind ?? transport.kind) === 'usb';
      const feedDots = options.feedAfterPrint
        ? Math.min(255, Math.round((options.trailMarginMm ?? 4) * PX_PER_MM))
        : 0;

      await transport.send(ESCPOS_CMD.INIT);
      await transport.delay(100);

      if (isM200Family) {
        // M200/M220/M221/M250/M260 belong to the M110 ESC N density family (0x01..0x0F).
        const escNDensity = Math.round(5 + options.density * 1.25);
        await transport.send(M110_CMD.DENSITY(escNDensity));
        await transport.delay(30);
      } else {
        // M03/T02 belong to the M02 1F 11 02 density family (0x01..0x0F).
        const miniDensity = Math.max(1, Math.round((options.density / 8) * 15));
        await transport.send(M04_CMD.DENSITY(miniDensity));
        await transport.delay(30);
      }

      if (isUsb) {
        await transport.send(ESCPOS_CMD.DENSITY(options.density));
        await transport.send(ESCPOS_CMD.LINE_SPACING(0));
        await transport.send(ESCPOS_CMD.FEED(12));
        await transport.delay(50);
      } else {
        await transport.send(ESCPOS_CMD.HEAT_SETTINGS(7, densityToHeatTime(options.density), 2));
        await transport.delay(30);
        await transport.send(ESCPOS_CMD.DENSITY(options.density));
        await transport.delay(50);
      }

      await transport.send(ESCPOS_CMD.RASTER_HEADER(raster.widthBytes, raster.heightLines));
      await sendChunked(transport, raster.data, isUsb ? 512 : 128, 20, options.onProgress);

      if (feedDots > 0) {
        await transport.delay(isUsb ? 100 : 300);
        await transport.send(ESCPOS_CMD.FEED(feedDots));
        if (!isUsb) await transport.delay(500);
      }
    },
    printDensityTest: printEscPosDensityTest,
  };
}

/** M02 series (M02 / M02S / M02X / M02 Pro): prefix + ESC/POS + 1F 11 02 density + minimal feed. */
export function createM02Driver(definition: PrinterDefinition): PrinterDriver {
  return {
    definition,
    async print(transport, raster, options) {
      const m02Density = Math.max(1, Math.round((options.density / 8) * 15));
      await transport.send(M02_CMD.PREFIX);
      await transport.delay(50);
      await transport.send(ESCPOS_CMD.INIT);
      await transport.delay(100);
      await transport.send(M04_CMD.DENSITY(m02Density));
      await transport.delay(30);
      await transport.send(ESCPOS_CMD.HEAT_SETTINGS(7, densityToHeatTime(options.density), 2));
      await transport.delay(30);
      await transport.send(ESCPOS_CMD.RASTER_HEADER(raster.widthBytes, raster.heightLines));
      await sendChunked(transport, raster.data, 128, 20, options.onProgress);

      if (options.feedAfterPrint !== false) {
        await transport.delay(300);
        const feedDots = Math.max(8, Math.min(255, Math.round((options.trailMarginMm ?? 1) * PX_PER_MM)));
        await transport.send(ESCPOS_CMD.FEED(feedDots));
        await transport.delay(300);
      }
    },
    printDensityTest: printEscPosDensityTest,
  };
}

/** M04 series (M04S 53/80/110mm, 300 DPI): proprietary 1F 11 init & raw raster. */
export function createM04Driver(definition: PrinterDefinition): PrinterDriver {
  return {
    definition,
    async print(transport, raster, options) {
      const m04Density = Math.round((options.density / 8) * 15);
      const m04Heat = Math.round(100 + ((options.density - 1) * 50) / 3);

      await transport.send(M04_CMD.DENSITY(m04Density));
      await transport.delay(30);
      await transport.send(M04_CMD.HEAT(m04Heat));
      await transport.delay(30);
      await transport.send(M04_CMD.INIT);
      await transport.delay(30);
      await transport.send(M04_CMD.COMPRESSION(0x00));
      await transport.delay(30);
      await transport.send(ESCPOS_CMD.RASTER_HEADER(raster.widthBytes, raster.heightLines));
      await sendChunked(transport, raster.data, 256, 20, options.onProgress);

      if (options.feedAfterPrint !== false) {
        await transport.delay(300);
        const feedDots = Math.round((options.trailMarginMm ?? 4) * PX_PER_MM);
        const feedCount = Math.max(1, Math.round(feedDots / 16));
        for (let i = 0; i < feedCount; i++) {
          await transport.send(M04_CMD.FEED);
          await transport.delay(30);
        }
        await transport.delay(300);
      }
    },
    async printDensityTest(transport, onProgress) {
      const widthBytes = definition.widthBytes ?? 75;
      const stripHeight = 36; // ~3mm at 300 DPI
      const stripData = new Uint8Array(widthBytes * stripHeight).fill(0xff);
      const gapData = new Uint8Array(widthBytes * 12);
      for (let density = 1; density <= 8; density++) {
        onProgress?.(Math.round(((density - 1) / 8) * 100));
        const m04Density = Math.round((density / 8) * 15);
        const m04Heat = Math.round(100 + ((density - 1) * 50) / 3);
        await transport.send(M04_CMD.DENSITY(m04Density));
        await transport.delay(30);
        await transport.send(M04_CMD.HEAT(m04Heat));
        await transport.delay(30);
        await transport.send(M04_CMD.INIT);
        await transport.delay(30);
        await transport.send(M04_CMD.COMPRESSION(0x00));
        await transport.delay(30);
        const payload = density < 8 ? new Uint8Array([...stripData, ...gapData]) : stripData;
        await transport.send(
          ESCPOS_CMD.RASTER_HEADER(widthBytes, density < 8 ? stripHeight + 12 : stripHeight)
        );
        await sendChunked(transport, payload, 256, 20);
        await transport.delay(100);
      }
      await transport.send(M04_CMD.FEED);
      await transport.delay(30);
      await transport.send(M04_CMD.FEED);
      onProgress?.(100);
    },
  };
}

/** M110 / M110S / M120 (phomemo-tools protocol): ESC N speed/density + gap detection + footer. */
export function createM110Driver(definition: PrinterDefinition): PrinterDriver {
  return {
    definition,
    async print(transport, raster, options) {
      const m110Density = Math.round(5 + options.density * 1.25);

      await transport.send(M110_CMD.SPEED(5));
      await transport.delay(30);
      await transport.send(M110_CMD.DENSITY(m110Density));
      await transport.delay(30);
      await transport.send(M110_CMD.MEDIA_TYPE(options.continuous ? 0x0b : 0x0a));
      await transport.delay(30);
      await transport.send(ESCPOS_CMD.RASTER_HEADER(raster.widthBytes, raster.heightLines));
      await sendChunked(transport, raster.data, 128, 20, options.onProgress);
      await transport.delay(300);
      await transport.send(M110_CMD.FOOTER);

      // Wait for page completion before returning so multi-copy/repeated jobs don't
      // desynchronize M110's raster parser and trigger a blank feed loop.
      const printTimeMs = Math.max(2500, Math.ceil((raster.heightLines / 150) * 1000) + 1500);
      if (transport.waitForPrintComplete) {
        await transport.waitForPrintComplete(printTimeMs);
      } else {
        await transport.delay(printTimeMs);
      }
      await transport.delay(500);
    },
    async printDensityTest(transport, onProgress) {
      const widthBytes = definition.widthBytes ?? 48;
      const stripHeight = 24; // 3mm bar per level (8 bars + gaps ≈ 31mm total)
      const gapHeight = 8; // 1mm gap
      const barData = new Uint8Array(widthBytes * stripHeight).fill(0xff);
      const gapData = new Uint8Array(widthBytes * gapHeight);

      for (let density = 1; density <= 8; density++) {
        onProgress?.(Math.round(((density - 1) / 8) * 100));
        const m110Density = Math.round(5 + density * 1.25);
        await transport.send(M110_CMD.SPEED(5));
        await transport.delay(30);
        await transport.send(M110_CMD.DENSITY(m110Density));
        await transport.delay(30);
        // Use continuous media flag during multi-band stream so bands stay contiguous on one label.
        await transport.send(M110_CMD.MEDIA_TYPE(0x0b));
        await transport.delay(30);
        const payload = density < 8 ? new Uint8Array([...barData, ...gapData]) : barData;
        await transport.send(
          ESCPOS_CMD.RASTER_HEADER(widthBytes, density < 8 ? stripHeight + gapHeight : stripHeight)
        );
        await sendChunked(transport, payload, 128, 20);
        await transport.delay(100);
      }

      await transport.send(M110_CMD.FOOTER);
      await transport.delay(300);
      onProgress?.(100);
    },
  };
}

/** TSPL protocol for shipping/die-cut label printers (PM-241-BT, D520). */
export function createTsplDriver(definition: PrinterDefinition): PrinterDriver {
  return {
    definition,
    async print(transport, raster, options) {
      const widthMm = Math.round(options.labelWidthMm ?? raster.widthBytes);
      const heightMm = Math.round(options.labelHeightMm ?? raster.heightLines / PX_PER_MM);
      const tsplDensity = Math.round((options.density / 8) * 15);
      const gapMm = options.continuous ? 0 : (definition.tspl?.gapMm ?? 3);
      const offsetMm = definition.tspl?.offsetMm ?? -3;
      const sendEnd = definition.tspl?.sendEnd ?? true;

      await transport.send(TSPL_CMD.SIZE(widthMm, heightMm));
      await transport.delay(50);
      await transport.send(TSPL_CMD.GAP(gapMm));
      await transport.delay(50);
      await transport.send(TSPL_CMD.OFFSET(offsetMm));
      await transport.delay(50);
      await transport.send(TSPL_CMD.DENSITY(tsplDensity));
      await transport.delay(50);
      await transport.send(TSPL_CMD.SPEED(4));
      await transport.delay(50);
      await transport.send(TSPL_CMD.DIRECTION(0, 0));
      await transport.delay(50);
      await transport.send(TSPL_CMD.CLS());
      await transport.delay(50);
      await transport.send(TSPL_CMD.BITMAP_HEADER(0, 0, raster.widthBytes, raster.heightLines));

      // TSPL expects 0 = black, 1 = white (inverted relative to ESC/POS 1 = black)
      const inverted = new Uint8Array(raster.data.length);
      for (let i = 0; i < raster.data.length; i++) {
        inverted[i] = raster.data[i] ^ 0xff;
      }

      const isUsb = (options.transportKind ?? transport.kind) === 'usb';
      await sendChunked(transport, inverted, isUsb ? 512 : 128, isUsb ? 10 : 20, options.onProgress);

      await transport.send(TSPL_CMD.CRLF);
      await transport.delay(50);
      await transport.send(TSPL_CMD.PRINT(1));
      await transport.delay(50);
      if (sendEnd) {
        await transport.send(TSPL_CMD.END());
      }
    },
  };
}
