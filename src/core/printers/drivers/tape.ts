import {
	PHOMEMO_CMD,
	clampRasterWidth,
	mapDensityFromTable,
	padRasterRows,
	rotateRaster180,
	rotateRaster90CW,
	sendChunked,
} from "../protocolUtils";
import type { PrinterDefinition, PrinterDriver, PrinterTransport, PrintJobOptions, RasterData } from "../types";

const P12_DENSITY_VALUES = [1, 2, 4] as const;
const DEFAULT_TAPE_CUT_PAD_MM = 9;
const P12_STRIP_GAP_MM = 4;

export function p12DensityLevel(density: number): number {
	return mapDensityFromTable(density, P12_DENSITY_VALUES);
}

const DIGIT_GLYPHS: Record<number, string[]> = {
	1: ["..#..", ".##..", "..#..", "..#..", "..#..", "..#..", ".###."],
	2: [".###.", "#...#", "....#", "..##.", ".#...", "#....", "#####"],
	3: [".###.", "#...#", "....#", "..##.", "....#", "#...#", ".###."],
};

function createP12DensityStripRaster(level: number): RasterData {
	const widthPx = 112;
	const heightPx = 96;
	const widthBytes = widthPx / 8;
	const data = new Uint8Array(widthBytes * heightPx);

	const setPixel = (x: number, y: number) => {
		if (x < 0 || x >= widthPx || y < 0 || y >= heightPx) return;
		const byteIdx = y * widthBytes + (x >> 3);
		const bitIdx = 7 - (x & 7);
		data[byteIdx] |= 1 << bitIdx;
	};

	const glyph = DIGIT_GLYPHS[level] ?? DIGIT_GLYPHS[1];
	const scale = 5;
	const digitOriginX = 6;
	const digitOriginY = Math.floor((heightPx - glyph.length * scale) / 2);
	for (let gy = 0; gy < glyph.length; gy++) {
		for (let gx = 0; gx < glyph[gy].length; gx++) {
			if (glyph[gy][gx] === "#") {
				for (let sy = 0; sy < scale; sy++) {
					for (let sx = 0; sx < scale; sx++) {
						setPixel(digitOriginX + gx * scale + sx, digitOriginY + gy * scale + sy);
					}
				}
			}
		}
	}

	for (let y = 8; y < heightPx - 8; y++) {
		for (let x = 40; x < 76; x++) setPixel(x, y);
		for (let x = 82; x < 106; x++) {
			if (((x + y) & 1) === 0) setPixel(x, y);
		}
	}

	return { data, widthBytes, heightLines: heightPx };
}

async function sendTapeRaster(
	transport: PrinterTransport,
	raster: RasterData,
	isUsb: boolean,
	onProgress?: (percent: number) => void,
): Promise<void> {
	await transport.send(PHOMEMO_CMD.RASTER_INIT_HEADER(raster.widthBytes, raster.heightLines));
	await sendChunked(transport, raster.data, isUsb ? 512 : 128, isUsb ? 10 : 20, onProgress);
}

/** Continuous rotated-tape printers (P12, LT12, F12, D1600, LM1600, M950/960, P1000/3100/3200, D480/680BT, P780BT). */
export function createTapeDriver(definition: PrinterDefinition): PrinterDriver {
	const tape = definition.tape;
	const cutPadMm = tape?.cutPadMm ?? DEFAULT_TAPE_CUT_PAD_MM;
	const flip180 = tape?.flip180 ?? false;
	const densityValues = tape?.densityValues ?? P12_DENSITY_VALUES;
	const perCopyFeedLines = tape?.perCopyFeedLines;
	const endFeedLines = tape?.endFeedLines;
	const endFeedRepeats = tape?.endFeedRepeats ?? 1;
	const cutBetweenCopies = tape?.cutBetweenCopies ?? false;
	const useP12CalibrationStrip = tape?.useP12CalibrationStrip ?? false;
	const supportsCutterModes = tape?.supportsCutterModes ?? false;
	const dotsPerMm = definition.dpi / 25.4;
	const headBytes = definition.widthBytes ?? 12;
	const handlesCopies = cutBetweenCopies || endFeedLines !== undefined || perCopyFeedLines !== undefined;

	return {
		definition,
		handlesCopies,

		async print(transport: PrinterTransport, raster: RasterData, options: PrintJobOptions): Promise<void> {
			const isUsb = (options.transportKind ?? transport.kind) === "usb";
			const copies = handlesCopies ? Math.max(1, Math.round(options.copies ?? 1)) : 1;
			let rotated = rotateRaster90CW(raster);
			if (flip180) {
				rotated = rotateRaster180(rotated);
			}
			rotated = clampRasterWidth(rotated, headBytes);

			const leadRows = Math.round(options.leadMarginMm * dotsPerMm);
			const padMm = options.feedAfterPrint ? cutPadMm : 0;
			const trailRows = Math.round((options.trailMarginMm + padMm) * dotsPerMm);
			const padded = padRasterRows(rotated, leadRows, trailRows);

			await transport.send(PHOMEMO_CMD.DENSITY(mapDensityFromTable(options.density, densityValues)));
			await transport.delay(50);

			if (supportsCutterModes) {
				await transport.send(PHOMEMO_CMD.AUTO_CUT(options.autoCut ?? true));
				await transport.delay(20);
				await transport.send(PHOMEMO_CMD.HALF_CUT(options.halfCut ?? false));
				await transport.delay(20);
				await transport.send(PHOMEMO_CMD.CHAIN_PRINT(options.chainPrint ?? false));
				await transport.delay(20);
			}

			for (let copy = 0; copy < copies; copy++) {
				await sendTapeRaster(transport, padded, isUsb, pct => {
					options.onProgress?.(Math.round(((copy + pct / 100) / copies) * 100));
				});

				if (perCopyFeedLines !== undefined && options.feedAfterPrint) {
					await transport.delay(50);
					await transport.send(PHOMEMO_CMD.FEED_LINES(perCopyFeedLines));
				}
				if (cutBetweenCopies && copy + 1 < copies) {
					await transport.delay(50);
					await transport.send(PHOMEMO_CMD.CUT);
				}
			}

			if (endFeedLines !== undefined && options.feedAfterPrint) {
				await transport.delay(50);
				for (let i = 0; i < endFeedRepeats; i++) {
					await transport.send(PHOMEMO_CMD.FEED_LINES(endFeedLines));
					await transport.delay(30);
				}
			}
		},

		async printDensityTest(
			transport: PrinterTransport,
			onProgress?: (percent: number) => void,
			transportKind?: "ble" | "usb",
		): Promise<void> {
			const isUsb = (transportKind ?? transport.kind) === "usb";
			if (useP12CalibrationStrip) {
				const totalLevels = densityValues.length;
				for (let idx = 0; idx < totalLevels; idx++) {
					const uiLevel = idx + 1;
					await transport.send(PHOMEMO_CMD.DENSITY(densityValues[idx]));
					await transport.delay(50);

					const strip = rotateRaster90CW(createP12DensityStripRaster(uiLevel));
					const padMm = idx < totalLevels - 1 ? P12_STRIP_GAP_MM : cutPadMm;
					const padded = padRasterRows(strip, 0, Math.round(padMm * dotsPerMm));

					await sendTapeRaster(transport, padded, isUsb, pct => {
						onProgress?.(Math.round(((idx + pct / 100) / totalLevels) * 100));
					});
					await transport.delay(100);
				}
				onProgress?.(100);
				return;
			}

			const testLevels =
				densityValues.length <= 4
					? densityValues
					: [
							densityValues[0],
							densityValues[Math.floor(densityValues.length / 2)],
							densityValues[densityValues.length - 1],
						];
			const stripRows = Math.round(4 * dotsPerMm);
			const gapRows = Math.round(2 * dotsPerMm);
			const endRows = Math.round(cutPadMm * dotsPerMm);

			for (let idx = 0; idx < testLevels.length; idx++) {
				onProgress?.(Math.round((idx / testLevels.length) * 100));
				await transport.send(PHOMEMO_CMD.DENSITY(testLevels[idx]));
				await transport.delay(50);

				const bar: RasterData = {
					data: new Uint8Array(headBytes * stripRows).fill(0xff),
					widthBytes: headBytes,
					heightLines: stripRows,
				};
				const padded = padRasterRows(bar, 0, idx < testLevels.length - 1 ? gapRows : endRows);
				await sendTapeRaster(transport, padded, isUsb);
				await transport.delay(80);
			}
			if (endFeedLines !== undefined) {
				await transport.send(PHOMEMO_CMD.FEED_LINES(endFeedLines));
			}
			onProgress?.(100);
		},
	};
}
