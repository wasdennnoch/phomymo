import { PX_PER_MM } from "@/core/schemas/label";
import { PHOMEMO_CMD, mapDensityFromTable, padRasterRows, rotateRaster90CW, sendChunked } from "../protocolUtils";
import type { PrinterDefinition, PrinterDriver, PrinterTransport, PrintJobOptions, RasterData } from "../types";

const P12_DENSITY_VALUES = [1, 2, 4] as const;
const P12_CUT_PAD_MM = 9;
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
	onProgress?: (percent: number) => void,
): Promise<void> {
	await transport.send(PHOMEMO_CMD.RASTER_INIT_HEADER(raster.widthBytes, raster.heightLines));
	await sendChunked(transport, raster.data, 128, 20, onProgress);
}

/** Continuous rotated-tape printers (P12 / P12 Pro and tape-series siblings). */
export function createTapeDriver(definition: PrinterDefinition): PrinterDriver {
	return {
		definition,

		async print(transport: PrinterTransport, raster: RasterData, options: PrintJobOptions): Promise<void> {
			const rotated = rotateRaster90CW(raster);
			const leadRows = Math.round(options.leadMarginMm * PX_PER_MM);
			const cutPadMm = options.feedAfterPrint ? P12_CUT_PAD_MM : 0;
			const trailRows = Math.round((options.trailMarginMm + cutPadMm) * PX_PER_MM);
			const padded = padRasterRows(rotated, leadRows, trailRows);

			await transport.send(PHOMEMO_CMD.DENSITY(p12DensityLevel(options.density)));
			await transport.delay(50);

			await sendTapeRaster(transport, padded, options.onProgress);
		},

		async printDensityTest(transport: PrinterTransport, onProgress?: (percent: number) => void): Promise<void> {
			const totalLevels = P12_DENSITY_VALUES.length;
			for (let idx = 0; idx < totalLevels; idx++) {
				const uiLevel = idx + 1;
				await transport.send(PHOMEMO_CMD.DENSITY(P12_DENSITY_VALUES[idx]));
				await transport.delay(50);

				const strip = rotateRaster90CW(createP12DensityStripRaster(uiLevel));
				const padMm = idx < totalLevels - 1 ? P12_STRIP_GAP_MM : P12_CUT_PAD_MM;
				const padded = padRasterRows(strip, 0, padMm * PX_PER_MM);

				await sendTapeRaster(transport, padded, pct => {
					if (onProgress) {
						onProgress(Math.round(((idx + pct / 100) / totalLevels) * 100));
					}
				});
				await transport.delay(100);
			}

			onProgress?.(100);
		},
	};
}
