import { encodeEscPosMiniLzo } from "../minilzo";
import {
	ESCPOS_CMD,
	MEDIA_TYPE_CONTINUOUS,
	PHOMEMO_CMD,
	mapDensityFromTable,
	padRasterRows,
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

export const POCKET_CMD = {
	HEAT: (param: number) => new Uint8Array([0x1f, 0x11, 0x37, param]),
	FEED_STEP: PHOMEMO_CMD.FEED_LINES(2),
} as const;

async function sendPocketPage(
	transport: PrinterTransport,
	raster: RasterData,
	density: number,
	useMiniLzo: boolean,
	chunkSize: number,
	onProgress?: (percent: number) => void,
): Promise<void> {
	const [densityByte, heatByte] = mapDensityFromTable(density, POCKET_DENSITY_HEAT_PAIRS);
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
export function createPocketDriver(definition: PrinterDefinition): PrinterDriver {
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
