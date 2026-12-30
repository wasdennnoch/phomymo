import type { AntiCreaseLevel, MediaTrackingMode } from "@/core/schemas/label";
import { encodeEscPosMiniLzo } from "../minilzo";
import {
	ESCPOS_CMD,
	MEDIA_TYPE_CONTINUOUS,
	PHOMEMO_CMD,
	mapDensityFromTable,
	padRasterRows,
	resolveEscPosMediaByte,
	rotateRaster90CCW,
	sendChunked,
} from "../protocolUtils";
import type { PrinterDefinition, PrinterDriver, PrinterTransport, RasterData } from "../types";

// Phomemo 4.3.3 paired [1F 11 02 density, 1F 11 37 heat] values for Light/Normal/Dark/Extra Dark
const POCKET_DENSITY_HEAT_PAIRS: readonly (readonly [number, number])[] = [
	[0x01, 0x64],
	[0x02, 0x64],
	[0x04, 0x64],
	[0x04, 0x96],
];
const DEFAULT_POCKET_FEED_COUNT = 16;
const MEDIA_TYPE_SHEET = 0x38;

export const POCKET_CMD = {
	HEAT: (param: number) => new Uint8Array([0x1f, 0x11, 0x37, param]),
	PAPER_SIZE: (code: number) => new Uint8Array([0x1b, 0x4e, 0x17, code]),
	ROLL_SHEET_MODE: (isWideRoll: boolean) => new Uint8Array([0x1f, 0x11, 0x3c, isWideRoll ? 0x02 : 0x00]),
	FEED_STEP: PHOMEMO_CMD.FEED_LINES(2),
} as const;

function resolvePaperSizeCode(widthMm?: number, heightMm?: number, rotateA5 = false): number {
	const w = widthMm ?? 210;
	const h = heightMm ?? 297;
	if (w >= 214 && h <= 285) return 0x04; // US Letter
	if (w <= 155) return rotateA5 ? 0x01 : 0x03; // A5 (0x01 = rotated -90 deg on S821)
	if (w <= 185) return 0x02; // B5
	return 0x00; // A4
}

function resolveTargetSheetDots(
	sheetHeightDots: { a4: number; letter?: number } | undefined,
	widthMm?: number,
	heightMm?: number,
): number {
	if (!sheetHeightDots || widthMm === undefined || heightMm === undefined) return 0;
	if (widthMm >= 214 && heightMm <= 285) return sheetHeightDots.letter ?? 0;
	if (widthMm >= 200 && heightMm >= 270) return sheetHeightDots.a4;
	return 0;
}

interface PocketPageConfig {
	density: number;
	continuous: boolean;
	mediaTracking?: MediaTrackingMode;
	antiCrease?: AntiCreaseLevel;
	paperSensorEnabled?: boolean;
	sheetMediaType: number;
	useMiniLzo: boolean;
	sendPaperSize: boolean;
	sendRollSheetMode: boolean;
	rotateA5: boolean;
	labelWidthMm?: number;
	labelHeightMm?: number;
	chunkSize: number;
	chunkDelayMs: number;
	onProgress?: (percent: number) => void;
}

async function sendPocketPage(
	transport: PrinterTransport,
	raster: RasterData,
	config: PocketPageConfig,
): Promise<void> {
	const [densityByte, heatByte] = mapDensityFromTable(config.density, POCKET_DENSITY_HEAT_PAIRS);
	const defaultMedia = config.continuous ? MEDIA_TYPE_CONTINUOUS : config.sheetMediaType;
	const mediaType = resolveEscPosMediaByte(config.mediaTracking, defaultMedia);

	await transport.send(ESCPOS_CMD.INIT);
	await transport.delay(20);
	await transport.send(PHOMEMO_CMD.DENSITY(densityByte));
	await transport.delay(20);
	await transport.send(POCKET_CMD.HEAT(heatByte));
	await transport.delay(20);
	await transport.send(PHOMEMO_CMD.MEDIA_TYPE(mediaType));
	await transport.delay(20);

	if (config.antiCrease && config.antiCrease !== "off") {
		await transport.send(PHOMEMO_CMD.ANTI_CREASE(config.antiCrease));
		await transport.delay(20);
	}
	if (config.paperSensorEnabled === false) {
		await transport.send(PHOMEMO_CMD.PAPER_SENSOR(false));
		await transport.delay(20);
	}

	if (config.sendPaperSize && !config.continuous) {
		await transport.send(
			POCKET_CMD.PAPER_SIZE(resolvePaperSizeCode(config.labelWidthMm, config.labelHeightMm, config.rotateA5)),
		);
		await transport.delay(20);
	}
	if (config.sendRollSheetMode) {
		const isWideRoll = config.continuous && (config.labelWidthMm ?? 0) >= 200;
		await transport.send(POCKET_CMD.ROLL_SHEET_MODE(isWideRoll));
		await transport.delay(20);
	}

	await transport.send(PHOMEMO_CMD.COMPRESSION(config.useMiniLzo));
	await transport.delay(20);
	await transport.send(ESCPOS_CMD.RASTER_HEADER(raster.widthBytes, raster.heightLines));
	const payload = config.useMiniLzo ? encodeEscPosMiniLzo(raster.data) : raster.data;
	await sendChunked(transport, payload, config.chunkSize, config.chunkDelayMs, config.onProgress);
}

async function sendPocketFeeds(transport: PrinterTransport, count: number): Promise<void> {
	for (let i = 0; i < count; i++) {
		await transport.send(POCKET_CMD.FEED_STEP);
		await transport.delay(20);
	}
}

/** Phomemo 4.3.3 pocket roll and portable A4 thermal/transfer printers. */
export function createPocketDriver(definition: PrinterDefinition): PrinterDriver {
	const cfg = definition.pocket;
	const feedCount = cfg?.feedCount ?? DEFAULT_POCKET_FEED_COUNT;
	const useMiniLzo = cfg?.useMiniLzo ?? false;
	const sheetMediaType = cfg?.sheetMediaType ?? MEDIA_TYPE_SHEET;
	const sendPaperSize = cfg?.sendPaperSize ?? false;
	const sendRollSheetMode = cfg?.sendRollSheetMode ?? false;
	const sheetBottomPadMm = cfg?.sheetBottomPadMm ?? 0;
	const sheetHeightDots = cfg?.sheetHeightDots;
	const rotateA5 = cfg?.rotateA5 ?? false;
	const supportsAntiCrease = cfg?.supportsAntiCrease ?? false;
	const supportsSensorToggle = cfg?.supportsSensorToggle ?? false;
	const dotsPerMm = definition.dpi / 25.4;
	const chunkSize = definition.dpi >= 300 || useMiniLzo ? 256 : 128;

	return {
		definition,
		handlesCopies: true,
		async print(transport, raster, options) {
			const isUsb = (options.transportKind ?? transport.kind) === "usb";
			const effectiveChunkSize = isUsb ? 512 : chunkSize;
			const chunkDelayMs = isUsb ? 10 : 20;
			const copies = Math.max(1, Math.round(options.copies ?? 1));
			const shouldRotateA5 = rotateA5 && !options.continuous && (options.labelWidthMm ?? 210) <= 155;
			const orientedRaster = shouldRotateA5 ? rotateRaster90CCW(raster) : raster;
			const extraPadMm = !options.continuous ? sheetBottomPadMm : 0;
			let trailRows = Math.round((options.trailMarginMm + extraPadMm) * dotsPerMm);
			if (!options.continuous && !shouldRotateA5) {
				const targetDots = resolveTargetSheetDots(sheetHeightDots, options.labelWidthMm, options.labelHeightMm);
				if (targetDots > orientedRaster.heightLines + trailRows) {
					trailRows = targetDots - orientedRaster.heightLines;
				}
			}
			const printRaster = padRasterRows(orientedRaster, 0, trailRows);

			for (let copy = 0; copy < copies; copy++) {
				await sendPocketPage(transport, printRaster, {
					density: options.density,
					continuous: options.continuous,
					mediaTracking: options.mediaTracking,
					antiCrease: supportsAntiCrease ? options.antiCrease : undefined,
					paperSensorEnabled: supportsSensorToggle ? options.paperSensorEnabled : undefined,
					sheetMediaType,
					useMiniLzo,
					sendPaperSize,
					sendRollSheetMode,
					rotateA5,
					labelWidthMm: options.labelWidthMm,
					labelHeightMm: options.labelHeightMm,
					chunkSize: effectiveChunkSize,
					chunkDelayMs,
					onProgress: pct => {
						options.onProgress?.(Math.round(((copy + pct / 100) / copies) * 100));
					},
				});

				if (options.continuous && copy + 1 < copies) {
					await sendPocketFeeds(transport, 1);
				}

				if (transport.waitForPrintComplete) {
					const timeoutMs = Math.max(3000, Math.ceil((printRaster.heightLines / 120) * 1000) + 1500);
					await transport.waitForPrintComplete(timeoutMs);
				}

				if (!options.continuous && copy + 1 < copies && transport.waitForNextSheet) {
					options.onWaitingForSheet?.(copy + 2, copies);
					try {
						const sheetState = await transport.waitForNextSheet({ signal: options.signal });
						if (sheetState === "cancelled") {
							throw new Error("Print job cancelled while waiting for next sheet");
						}
						if (sheetState === "timeout") {
							throw new Error("Timed out waiting for next sheet to be loaded");
						}
					} finally {
						options.onWaitingForSheet?.(0, copies);
					}
				}
			}

			if (options.continuous && options.feedAfterPrint && feedCount > 0) {
				await transport.delay(100);
				await sendPocketFeeds(transport, feedCount);
			}
		},
		async printDensityTest(transport, onProgress, transportKind) {
			const isUsb = (transportKind ?? transport.kind) === "usb";
			const effectiveChunkSize = isUsb ? 512 : chunkSize;
			const chunkDelayMs = isUsb ? 10 : 20;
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
				await sendPocketPage(
					transport,
					{ data, widthBytes, heightLines },
					{
						density: uiLevel,
						continuous: true,
						sheetMediaType,
						useMiniLzo,
						sendPaperSize: false,
						sendRollSheetMode,
						rotateA5: false,
						chunkSize: effectiveChunkSize,
						chunkDelayMs,
					},
				);
				await transport.delay(80);
			}

			if (feedCount > 0) {
				await sendPocketFeeds(transport, feedCount);
			}
			onProgress?.(100);
		},
	};
}
