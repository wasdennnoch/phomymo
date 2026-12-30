import { PX_PER_MM } from "@/core/schemas/label";
import { buildTapePresets } from "./presets";
import { PHOMEMO_CMD, padRasterRows, rotateRaster90CW, sendChunked } from "./protocolUtils";
import type { PrinterDefinition, PrinterDriver, PrinterTransport, PrintJobOptions, RasterData } from "./types";

const P12_DENSITY_VALUES = [1, 2, 4] as const;
const P12_CUT_PAD_MM = 9;
const P12_STRIP_GAP_MM = 4;

const P12_CMD = {
	DENSITY: PHOMEMO_CMD.DENSITY,
	HEADER: PHOMEMO_CMD.RASTER_INIT_HEADER,
} as const;

/**
 * Map UI density (1..3) to P12 hardware levels (1 = light, 2 = normal, 4 = dark).
 */
export function p12DensityLevel(density: number): number {
	const index = Math.min(P12_DENSITY_VALUES.length - 1, Math.max(0, Math.round(density) - 1));
	return P12_DENSITY_VALUES[index];
}

const DIGIT_GLYPHS: Record<number, string[]> = {
	1: ["..#..", ".##..", "..#..", "..#..", "..#..", "..#..", ".###."],
	2: [".###.", "#...#", "....#", "..##.", ".#...", "#....", "#####"],
	3: [".###.", "#...#", "....#", "..##.", "....#", "#...#", ".###."],
};

/**
 * Generate a 12mm-tall density calibration strip (level 1-4) with a bold digit,
 * solid black bar, and 50% checkerboard swatch for comparing P12 heat levels.
 */
function createP12DensityStripRaster(level: number): RasterData {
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

	// Draw bold scaled digit (5x scale = 25x35px) on the left side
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
	id: "p12",
	name: "P12 / P12 Pro",
	group: "Tape Printers",
	description: "12mm continuous tape label maker (203 DPI)",
	protocol: "p12",
	dpi: 203,
	widthBytes: 12,
	maxPrintWidthMm: 12,
	alignment: "center",
	densityLevels: 3,
	defaultDensity: 2,
	densityLabels: ["Light", "Normal", "Dark"],
	rotated: true,
	supportsContinuous: true,
	supportsAutoWidth: true,
	transports: ["ble"],
	tapeWidthsMm: [12],
	defaultTapeWidthMm: 12,
	namePatterns: [
		"P12 PRO",
		"P12PRO",
		"P12",
		"Q037",
		"Q090",
		"Q091",
		"Q094",
		"Q112",
		"Q113",
		"Q129",
		"Q245",
		"Q534",
		"Q905",
		"Q906",
		"Q930",
	],
	defaultPresetId: "continuous",
	presets: buildTapePresets([12]),
};

async function sendP12Raster(
	transport: PrinterTransport,
	raster: RasterData,
	onProgress?: (percent: number) => void,
): Promise<void> {
	await transport.send(P12_CMD.HEADER(raster.widthBytes, raster.heightLines));
	await sendChunked(transport, raster.data, 128, 20, onProgress);
}

export function createP12ProtocolDriver(definition: PrinterDefinition): PrinterDriver {
	return {
		definition,

		async print(transport: PrinterTransport, raster: RasterData, options: PrintJobOptions): Promise<void> {
			const rotated = rotateRaster90CW(raster);
			const leadRows = Math.round(options.leadMarginMm * PX_PER_MM);
			const cutPadMm = options.feedAfterPrint ? P12_CUT_PAD_MM : 0;
			const trailRows = Math.round((options.trailMarginMm + cutPadMm) * PX_PER_MM);
			const padded = padRasterRows(rotated, leadRows, trailRows);

			const level = p12DensityLevel(options.density);
			await transport.send(P12_CMD.DENSITY(level));
			await transport.delay(50);

			await sendP12Raster(transport, padded, options.onProgress);
		},

		async printDensityTest(transport: PrinterTransport, onProgress?: (percent: number) => void): Promise<void> {
			const totalLevels = P12_DENSITY_VALUES.length;
			for (let idx = 0; idx < totalLevels; idx++) {
				const uiLevel = idx + 1;
				await transport.send(P12_CMD.DENSITY(P12_DENSITY_VALUES[idx]));
				await transport.delay(50);

				const strip = rotateRaster90CW(createP12DensityStripRaster(uiLevel));
				const padMm = idx < totalLevels - 1 ? P12_STRIP_GAP_MM : P12_CUT_PAD_MM;
				const padded = padRasterRows(strip, 0, padMm * PX_PER_MM);

				await sendP12Raster(transport, padded, pct => {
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

export const p12Driver: PrinterDriver = createP12ProtocolDriver(p12PrinterDefinition);
