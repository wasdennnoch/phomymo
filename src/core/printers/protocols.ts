import { PX_PER_MM } from "@/core/schemas/label";
import { alignRasterToWidth } from "@/core/rendering/dither";
import { encodeEscPosMiniLzo, encodeTsplMode3MiniLzo, encodeTsplMode4MiniLzo } from "./minilzo";
import {
	MEDIA_TYPE_CONTINUOUS,
	MEDIA_TYPE_GAP,
	PHOMEMO_CMD,
	clampRasterWidth,
	padRasterRows,
	rotateRaster90CW,
	sendChunked,
} from "./protocolUtils";
import type { PrinterDefinition, PrinterDriver, PrinterTransport, RasterData } from "./types";

export { PHOMEMO_CMD };

const D_SERIES_DENSITY_VALUES = [1, 2, 4] as const;
const M110_DENSITY_VALUES = [2, 6, 13] as const;
// Phomemo 4.3.3 paired [1F 11 02 density, 1F 11 37 heat] values for Light/Normal/Dark/Extra Dark
const POCKET_DENSITY_HEAT_PAIRS: readonly (readonly [number, number])[] = [
	[0x01, 0x64],
	[0x02, 0x64],
	[0x04, 0x64],
	[0x04, 0x96],
];
const DEFAULT_D_SERIES_HEAD_BYTES = 12;
const DEFAULT_D_SERIES_FEED_LINES = 0x17;
const DEFAULT_M110_HEAD_BYTES = 48;
const DEFAULT_POCKET_FEED_COUNT = 16;

function map15StepDensity(density: number): number {
	return Math.max(1, Math.round((density / 8) * 15));
}

function mapDSeriesDensity(density: number): number {
	const idx = Math.min(D_SERIES_DENSITY_VALUES.length - 1, Math.max(0, Math.round(density) - 1));
	return D_SERIES_DENSITY_VALUES[idx];
}

function mapM110Density(density: number): number {
	const idx = Math.min(M110_DENSITY_VALUES.length - 1, Math.max(0, Math.round(density) - 1));
	return M110_DENSITY_VALUES[idx];
}

function mapPocketDensityHeat(density: number): readonly [number, number] {
	const idx = Math.min(POCKET_DENSITY_HEAT_PAIRS.length - 1, Math.max(0, Math.round(density) - 1));
	return POCKET_DENSITY_HEAT_PAIRS[idx];
}

export const ESCPOS_CMD = {
	INIT: new Uint8Array([0x1b, 0x40]),
	RASTER_HEADER: (widthBytes: number, heightLines: number) =>
		new Uint8Array([
			0x1d,
			0x76,
			0x30,
			0x00,
			widthBytes & 0xff,
			(widthBytes >> 8) & 0xff,
			heightLines & 0xff,
			(heightLines >> 8) & 0xff,
		]),
} as const;

export const D_SERIES_CMD = {
	MEDIA_TYPE: (continuous: boolean) => PHOMEMO_CMD.MEDIA_TYPE(continuous ? MEDIA_TYPE_CONTINUOUS : MEDIA_TYPE_GAP),
	HEADER: PHOMEMO_CMD.RASTER_INIT_HEADER,
	OFFSET: PHOMEMO_CMD.LEFT_OFFSET,
	COPIES: PHOMEMO_CMD.COPIES,
	FEED: PHOMEMO_CMD.FEED_LINES,
} as const;

export const POCKET_CMD = {
	HEAT: (param: number) => new Uint8Array([0x1f, 0x11, 0x37, param]),
	FEED_STEP: PHOMEMO_CMD.FEED_LINES(2),
} as const;

const encoder = new TextEncoder();
const TSPL_CMD = {
	CRLF: encoder.encode("\r\n"),
	DENSITY: (level: number) => encoder.encode(`DENSITY ${level}\r\n`),
	SPEED: (speed: number) => encoder.encode(`SPEED ${speed}\r\n`),
	REFERENCE: (x = 0, y = 0) => encoder.encode(`REFERENCE ${x},${y}\r\n`),
	OFFSET: (mm: number) => encoder.encode(`OFFSET ${mm} mm\r\n`),
	SIZE: (widthMm: number, heightMm: number) => encoder.encode(`SIZE ${widthMm} mm,${heightMm} mm\r\n`),
	GAP: (gapMm: number) => encoder.encode(`GAP ${gapMm.toFixed(2)} mm,0.00 mm\r\n`),
	DIRECTION: (dir: number, mirror = 0) => encoder.encode(`DIRECTION ${dir},${mirror}\r\n`),
	CLS: () => encoder.encode("CLS\r\n"),
	BITMAP_HEADER: (
		x: number,
		y: number,
		widthBytes: number,
		heightDots: number,
		mode: 0 | 3 | 4,
		compressedLen?: number,
	) =>
		encoder.encode(
			mode === 3 && compressedLen !== undefined
				? `BITMAP ${x},${y},${widthBytes},${heightDots},3,${compressedLen},`
				: `BITMAP ${x},${y},${widthBytes},${heightDots},${mode},`,
		),
	PRINT: (copies = 1) => encoder.encode(`PRINT 1,${Math.max(1, Math.round(copies))}\r\n`),
} as const;

async function sendDSeriesSetup(transport: PrinterTransport, density: number, continuous: boolean): Promise<void> {
	await transport.send(PHOMEMO_CMD.DENSITY(mapDSeriesDensity(density)));
	await transport.delay(30);
	await transport.send(D_SERIES_CMD.MEDIA_TYPE(continuous));
	await transport.delay(30);
}

/** D-series & A30 (D30, D35, Q30, Q30S, D50, A30): rotated 90 deg CW with dual continuous/die-cut protocol. */
export function createDSeriesDriver(definition: PrinterDefinition): PrinterDriver {
	const headBytes = definition.dSeries?.headBytes ?? DEFAULT_D_SERIES_HEAD_BYTES;
	const continuousFeedLines = definition.dSeries?.continuousFeedLines ?? DEFAULT_D_SERIES_FEED_LINES;
	const continuousPadMm = definition.dSeries?.continuousPadMm ?? 0;
	const feedOnceAtEnd = definition.dSeries?.feedOnceAtEnd ?? false;
	const dotsPerMm = definition.dpi / 25.4;

	return {
		definition,
		handlesCopies: true,
		async print(transport, raster, options) {
			const copies = Math.max(1, Math.round(options.copies ?? 1));
			const rotated = clampRasterWidth(rotateRaster90CW(raster), headBytes);

			await sendDSeriesSetup(transport, options.density, options.continuous);

			if (options.continuous) {
				const leadRows = Math.round(options.leadMarginMm * dotsPerMm);
				const padMm = options.feedAfterPrint ? continuousPadMm : 0;
				const trailRows = Math.round((options.trailMarginMm + padMm) * dotsPerMm);
				const printRaster = padRasterRows(rotated, leadRows, trailRows);

				if (feedOnceAtEnd) {
					await transport.send(ESCPOS_CMD.INIT);
					for (let copy = 0; copy < copies; copy++) {
						await transport.send(ESCPOS_CMD.RASTER_HEADER(printRaster.widthBytes, printRaster.heightLines));
						await sendChunked(transport, printRaster.data, 128, 20, pct => {
							options.onProgress?.(Math.round(((copy + pct / 100) / copies) * 100));
						});
					}
					if (options.feedAfterPrint) {
						await transport.delay(100);
						await transport.send(D_SERIES_CMD.FEED(continuousFeedLines));
					}
				} else {
					for (let copy = 0; copy < copies; copy++) {
						await transport.send(D_SERIES_CMD.HEADER(printRaster.widthBytes, printRaster.heightLines));
						await sendChunked(transport, printRaster.data, 128, 20, pct => {
							options.onProgress?.(Math.round(((copy + pct / 100) / copies) * 100));
						});
						if (options.feedAfterPrint) {
							await transport.delay(100);
							await transport.send(D_SERIES_CMD.FEED(continuousFeedLines));
						}
					}
				}
				return;
			}

			// Die-cut mode: hardware left offset + init + optional hardware copies + raster (no ESC d footer)
			const leftOffsetBytes = Math.max(0, headBytes - rotated.widthBytes);
			await transport.send(D_SERIES_CMD.OFFSET(leftOffsetBytes));
			await transport.delay(20);
			await transport.send(ESCPOS_CMD.INIT);
			if (copies > 1 || feedOnceAtEnd) {
				await transport.send(D_SERIES_CMD.COPIES(copies));
			}
			await transport.send(ESCPOS_CMD.RASTER_HEADER(rotated.widthBytes, rotated.heightLines));
			await sendChunked(transport, rotated.data, 128, 20, options.onProgress);
		},
		async printDensityTest(transport, onProgress) {
			const stripBytes = Math.min(definition.defaultTapeWidthMm ?? headBytes, headBytes);
			const stripRows = Math.round(4 * dotsPerMm);
			const gapRows = Math.round(2 * dotsPerMm);
			const totalLevels = D_SERIES_DENSITY_VALUES.length;

			for (let idx = 0; idx < totalLevels; idx++) {
				const uiLevel = idx + 1;
				onProgress?.(Math.round((idx / totalLevels) * 100));
				const bar = {
					data: new Uint8Array(stripBytes * stripRows).fill(0xff),
					widthBytes: stripBytes,
					heightLines: stripRows,
				};
				const padded = padRasterRows(bar, 0, idx < totalLevels - 1 ? gapRows : 0);
				await sendDSeriesSetup(transport, uiLevel, true);
				await transport.send(D_SERIES_CMD.HEADER(padded.widthBytes, padded.heightLines));
				await sendChunked(transport, padded.data, 128, 20);
				await transport.delay(80);
			}
			await transport.send(D_SERIES_CMD.FEED(continuousFeedLines));
			onProgress?.(100);
		},
	};
}

async function sendPocketPage(
	transport: PrinterTransport,
	raster: RasterData,
	density: number,
	useMiniLzo: boolean,
	chunkSize: number,
	onProgress?: (percent: number) => void,
): Promise<void> {
	const [densityByte, heatByte] = mapPocketDensityHeat(density);
	await transport.send(ESCPOS_CMD.INIT);
	await transport.delay(20);
	await transport.send(PHOMEMO_CMD.DENSITY(densityByte));
	await transport.delay(20);
	await transport.send(POCKET_CMD.HEAT(heatByte));
	await transport.delay(20);
	await transport.send(PHOMEMO_CMD.MEDIA_TYPE(MEDIA_TYPE_CONTINUOUS));
	await transport.delay(20);
	await transport.send(PHOMEMO_CMD.COMPRESSION(useMiniLzo));
	await transport.delay(20);
	await transport.send(ESCPOS_CMD.RASTER_HEADER(raster.widthBytes, raster.heightLines));
	const payload = useMiniLzo ? encodeEscPosMiniLzo(raster.data) : raster.data;
	await sendChunked(transport, payload, chunkSize, 20, onProgress);
}

async function sendPocketFeeds(transport: PrinterTransport, count: number): Promise<void> {
	for (let i = 0; i < count; i++) {
		await transport.send(POCKET_CMD.FEED_STEP);
		await transport.delay(20);
	}
}

/** Phomemo 4.3.3 pocket/mini roll printers (M02, M02S, M02 Pro, M03, T02, M04S/M04AS). */
export function createM02Driver(definition: PrinterDefinition): PrinterDriver {
	const feedCount = definition.pocket?.feedCount ?? DEFAULT_POCKET_FEED_COUNT;
	const useMiniLzo = definition.pocket?.useMiniLzo ?? false;
	const dotsPerMm = definition.dpi / 25.4;
	const chunkSize = definition.dpi >= 300 || useMiniLzo ? 256 : 128;

	return {
		definition,
		handlesCopies: true,
		async print(transport, raster, options) {
			const copies = Math.max(1, Math.round(options.copies ?? 1));
			const trailRows = Math.round(options.trailMarginMm * dotsPerMm);
			const printRaster = padRasterRows(raster, 0, trailRows);

			for (let copy = 0; copy < copies; copy++) {
				await sendPocketPage(transport, printRaster, options.density, useMiniLzo, chunkSize, pct => {
					options.onProgress?.(Math.round(((copy + pct / 100) / copies) * 100));
				});

				if (copy + 1 < copies) {
					await sendPocketFeeds(transport, 1);
				}

				if (transport.waitForPrintComplete) {
					const timeoutMs = Math.max(3000, Math.ceil((printRaster.heightLines / 120) * 1000) + 1500);
					await transport.waitForPrintComplete(timeoutMs);
				}
			}

			if (options.feedAfterPrint) {
				await transport.delay(100);
				await sendPocketFeeds(transport, feedCount);
			}
		},
		async printDensityTest(transport, onProgress) {
			const defaultPreset = definition.presets.find(p => p.id === definition.defaultPresetId);
			const widthBytes = defaultPreset?.widthBytes ?? definition.widthBytes ?? 48;
			const stripHeight = Math.round(3 * dotsPerMm);
			const gapHeight = Math.round(1.5 * dotsPerMm);
			const barData = new Uint8Array(widthBytes * stripHeight).fill(0xff);
			const gapData = new Uint8Array(widthBytes * gapHeight);
			const totalLevels = POCKET_DENSITY_HEAT_PAIRS.length;

			for (let idx = 0; idx < totalLevels; idx++) {
				const uiLevel = idx + 1;
				onProgress?.(Math.round((idx / totalLevels) * 100));
				const isLast = idx === totalLevels - 1;
				const data = isLast ? barData : new Uint8Array([...barData, ...gapData]);
				const heightLines = isLast ? stripHeight : stripHeight + gapHeight;
				await sendPocketPage(transport, { data, widthBytes, heightLines }, uiLevel, useMiniLzo, chunkSize);
				await transport.delay(80);
			}

			await sendPocketFeeds(transport, feedCount);
			onProgress?.(100);
		},
	};
}

async function sendM110Setup(transport: PrinterTransport, density: number, continuous: boolean): Promise<void> {
	await transport.send(PHOMEMO_CMD.DENSITY(mapM110Density(density)));
	await transport.delay(30);
	await transport.send(PHOMEMO_CMD.MEDIA_TYPE(continuous ? MEDIA_TYPE_CONTINUOUS : MEDIA_TYPE_GAP));
	await transport.delay(30);
}

interface M110PageConfig {
	copies: number;
	headBytes: number;
	useLeftOffset: boolean;
	useHardwareCopies: boolean;
	useMiniLzo: boolean;
	isUsb: boolean;
	onProgress?: (percent: number) => void;
}

async function sendM110Page(transport: PrinterTransport, raster: RasterData, config: M110PageConfig): Promise<void> {
	let printRaster = raster;
	if (config.useLeftOffset) {
		const gapBytes = config.headBytes - raster.widthBytes;
		if (gapBytes > 2) {
			await transport.send(PHOMEMO_CMD.LEFT_OFFSET(gapBytes));
			await transport.delay(20);
		} else {
			if (gapBytes !== 0) {
				printRaster = alignRasterToWidth(raster, config.headBytes, "right");
			}
			await transport.send(PHOMEMO_CMD.LEFT_OFFSET(0));
			await transport.delay(20);
		}
	}

	await transport.send(ESCPOS_CMD.INIT);
	if (config.useMiniLzo) {
		await transport.send(PHOMEMO_CMD.COMPRESSION(true));
		await transport.delay(20);
	}
	if (config.useHardwareCopies) {
		await transport.send(PHOMEMO_CMD.COPIES(config.copies));
		await transport.delay(20);
	}
	await transport.send(ESCPOS_CMD.RASTER_HEADER(printRaster.widthBytes, printRaster.heightLines));
	const payload = config.useMiniLzo ? encodeEscPosMiniLzo(printRaster.data) : printRaster.data;
	await sendChunked(transport, payload, config.isUsb ? 512 : 128, config.isUsb ? 10 : 20, config.onProgress);

	if (config.useMiniLzo) {
		await transport.send(PHOMEMO_CMD.COMPRESSION(false));
	}
}

/** Print Master QuinPrinter M-series (M110, M110S, M120, M200, M220, M221/M250/M260). */
export function createM110Driver(definition: PrinterDefinition): PrinterDriver {
	const headBytes = definition.mSeries?.headBytes ?? definition.widthBytes ?? DEFAULT_M110_HEAD_BYTES;
	const useLeftOffset = definition.mSeries?.useLeftOffset ?? false;
	const useHardwareCopies = definition.mSeries?.useHardwareCopies ?? false;
	const useMiniLzo = definition.mSeries?.useMiniLzo ?? false;

	return {
		definition,
		handlesCopies: useHardwareCopies,
		async print(transport, raster, options) {
			const isUsb = (options.transportKind ?? transport.kind) === "usb";
			const copies = Math.max(1, Math.round(options.copies ?? 1));

			await sendM110Setup(transport, options.density, options.continuous);
			await sendM110Page(transport, raster, {
				copies,
				headBytes,
				useLeftOffset,
				useHardwareCopies,
				useMiniLzo,
				isUsb,
				onProgress: options.onProgress,
			});

			// Wait for page completion before returning so multi-copy/repeated jobs don't
			// desynchronize the raster parser on M110-family firmware.
			const printTimeMs = Math.max(2500, Math.ceil((raster.heightLines / 150) * 1000) + 1500);
			if (transport.waitForPrintComplete) {
				await transport.waitForPrintComplete(printTimeMs);
			} else if (!useHardwareCopies) {
				await transport.delay(printTimeMs);
			}
			if (!useHardwareCopies) {
				await transport.delay(500);
			}
		},
		async printDensityTest(transport, onProgress, transportKind) {
			const isUsb = (transportKind ?? transport.kind) === "usb";
			const stripHeight = 24;
			const gapHeight = 8;
			const barData = new Uint8Array(headBytes * stripHeight).fill(0xff);
			const gapData = new Uint8Array(headBytes * gapHeight);
			const totalLevels = M110_DENSITY_VALUES.length;

			for (let idx = 0; idx < totalLevels; idx++) {
				const uiLevel = idx + 1;
				onProgress?.(Math.round((idx / totalLevels) * 100));
				await sendM110Setup(transport, uiLevel, true);
				const isLast = idx === totalLevels - 1;
				const data = isLast ? barData : new Uint8Array([...barData, ...gapData]);
				const heightLines = isLast ? stripHeight : stripHeight + gapHeight;
				await sendM110Page(
					transport,
					{ data, widthBytes: headBytes, heightLines },
					{
						copies: 1,
						headBytes,
						useLeftOffset,
						useHardwareCopies,
						useMiniLzo,
						isUsb,
					},
				);
				await transport.delay(100);
			}

			onProgress?.(100);
		},
	};
}

function resolveTsplBitmapMode(definition: PrinterDefinition, transport: PrinterTransport): 0 | 3 | 4 {
	const configured = definition.tspl?.bitmapMode ?? "auto";
	if (configured !== "auto") return configured;
	return transport.getPrinterInfo?.().bitmapMode === 4 ? 4 : 3;
}

/** Labelife 5.8.0 TSPL protocol for shipping/die-cut label printers (PM-241-BT, D520). */
export function createTsplDriver(definition: PrinterDefinition): PrinterDriver {
	return {
		definition,
		handlesCopies: true,
		async print(transport, raster, options) {
			const widthMm = Math.round(options.labelWidthMm ?? raster.widthBytes);
			const heightMm = Math.round(options.labelHeightMm ?? raster.heightLines / PX_PER_MM);
			const copies = Math.max(1, Math.round(options.copies ?? 1));
			const tsplDensity = map15StepDensity(options.density);
			const gapMm = options.continuous ? 0 : (definition.tspl?.gapMm ?? 3);
			const bitmapMode = resolveTsplBitmapMode(definition, transport);

			// TSPL expects 0 = black, 1 = white (inverted relative to ESC/POS 1 = black)
			const inverted = new Uint8Array(raster.data.length);
			for (let i = 0; i < raster.data.length; i++) {
				inverted[i] = raster.data[i] ^ 0xff;
			}

			const payload =
				bitmapMode === 4
					? encodeTsplMode4MiniLzo(inverted)
					: bitmapMode === 3
						? encodeTsplMode3MiniLzo(inverted)
						: inverted;

			await transport.send(TSPL_CMD.CRLF);
			await transport.send(TSPL_CMD.DENSITY(tsplDensity));
			await transport.delay(20);
			await transport.send(TSPL_CMD.SPEED(4));
			await transport.delay(20);
			await transport.send(TSPL_CMD.REFERENCE(0, 0));
			await transport.send(TSPL_CMD.OFFSET(0));
			await transport.delay(20);
			await transport.send(TSPL_CMD.SIZE(widthMm, heightMm));
			await transport.delay(20);
			await transport.send(TSPL_CMD.GAP(gapMm));
			await transport.delay(20);
			await transport.send(TSPL_CMD.DIRECTION(0, 0));
			await transport.delay(20);
			await transport.send(TSPL_CMD.CLS());
			await transport.delay(20);
			await transport.send(
				TSPL_CMD.BITMAP_HEADER(
					0,
					0,
					raster.widthBytes,
					raster.heightLines,
					bitmapMode,
					bitmapMode === 3 ? payload.length : undefined,
				),
			);

			const isUsb = (options.transportKind ?? transport.kind) === "usb";
			await sendChunked(transport, payload, isUsb ? 512 : 128, isUsb ? 10 : 20, options.onProgress);

			await transport.send(TSPL_CMD.CRLF);
			await transport.delay(20);
			await transport.send(TSPL_CMD.PRINT(copies));
		},
	};
}
