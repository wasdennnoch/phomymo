import type { MediaTrackingMode } from "@/core/schemas/label";
import {
	ESCPOS_CMD,
	MEDIA_TYPE_CONTINUOUS,
	MEDIA_TYPE_GAP,
	PHOMEMO_CMD,
	clampRasterWidth,
	mapDensityFromTable,
	padRasterRows,
	resolveEscPosMediaByte,
	rotateRaster90CW,
	sendChunked,
} from "../protocolUtils";
import type { PrinterDefinition, PrinterDriver, PrinterTransport } from "../types";

const D_SERIES_DENSITY_VALUES = [1, 2, 4] as const;
const DEFAULT_D_SERIES_HEAD_BYTES = 12;
const DEFAULT_D_SERIES_FEED_LINES = 0x17;
const USB_PAGE_FOOTER = new Uint8Array([0x1f, 0xf0, 0x05, 0x00]);

async function sendDSeriesSetup(
	transport: PrinterTransport,
	density: number,
	continuous: boolean,
	mediaTracking?: MediaTrackingMode,
): Promise<void> {
	await transport.send(PHOMEMO_CMD.DENSITY(mapDensityFromTable(density, D_SERIES_DENSITY_VALUES)));
	await transport.delay(30);
	const defaultMedia = continuous ? MEDIA_TYPE_CONTINUOUS : MEDIA_TYPE_GAP;
	await transport.send(PHOMEMO_CMD.MEDIA_TYPE(resolveEscPosMediaByte(mediaTracking, defaultMedia)));
	await transport.delay(30);
}

/** D-series & A30 (D30, D35, Q30, Q30S, D50, A30): rotated 90 deg CW with dual continuous/die-cut protocol. */
export function createDSeriesDriver(definition: PrinterDefinition): PrinterDriver {
	const headBytes = definition.dSeries?.headBytes ?? DEFAULT_D_SERIES_HEAD_BYTES;
	const continuousFeedLines = definition.dSeries?.continuousFeedLines ?? DEFAULT_D_SERIES_FEED_LINES;
	const continuousPadMm = definition.dSeries?.continuousPadMm ?? 0;
	const feedOnceAtEnd = definition.dSeries?.feedOnceAtEnd ?? false;
	const usbPageFooter = definition.dSeries?.usbPageFooter ?? false;
	const dotsPerMm = definition.dpi / 25.4;

	return {
		definition,
		handlesCopies: true,
		async print(transport, raster, options) {
			const isUsb = (options.transportKind ?? transport.kind) === "usb";
			const chunkSize = isUsb ? 512 : 128;
			const chunkDelay = isUsb ? 10 : 20;
			const copies = Math.max(1, Math.round(options.copies ?? 1));
			const rotated = clampRasterWidth(rotateRaster90CW(raster), headBytes);

			await sendDSeriesSetup(transport, options.density, options.continuous, options.mediaTracking);

			if (options.continuous) {
				const leadRows = Math.round(options.leadMarginMm * dotsPerMm);
				const padMm = options.feedAfterPrint ? continuousPadMm : 0;
				const trailRows = Math.round((options.trailMarginMm + padMm) * dotsPerMm);
				const printRaster = padRasterRows(rotated, leadRows, trailRows);

				if (feedOnceAtEnd) {
					await transport.send(ESCPOS_CMD.INIT);
					for (let copy = 0; copy < copies; copy++) {
						await transport.send(ESCPOS_CMD.RASTER_HEADER(printRaster.widthBytes, printRaster.heightLines));
						await sendChunked(transport, printRaster.data, chunkSize, chunkDelay, pct => {
							options.onProgress?.(Math.round(((copy + pct / 100) / copies) * 100));
						});
					}
					if (options.feedAfterPrint) {
						await transport.delay(100);
						await transport.send(PHOMEMO_CMD.FEED_LINES(continuousFeedLines));
					}
				} else {
					for (let copy = 0; copy < copies; copy++) {
						await transport.send(PHOMEMO_CMD.RASTER_INIT_HEADER(printRaster.widthBytes, printRaster.heightLines));
						await sendChunked(transport, printRaster.data, chunkSize, chunkDelay, pct => {
							options.onProgress?.(Math.round(((copy + pct / 100) / copies) * 100));
						});
						if (options.feedAfterPrint) {
							await transport.delay(100);
							await transport.send(PHOMEMO_CMD.FEED_LINES(continuousFeedLines));
						}
						if (isUsb && usbPageFooter) {
							await transport.send(USB_PAGE_FOOTER);
						}
					}
				}
				return;
			}

			// Die-cut mode: hardware left offset + init + optional hardware copies + raster (no ESC d footer)
			const leftOffsetBytes = Math.max(0, headBytes - rotated.widthBytes);
			await transport.send(PHOMEMO_CMD.LEFT_OFFSET(leftOffsetBytes));
			await transport.delay(20);
			await transport.send(ESCPOS_CMD.INIT);
			if (copies > 1 || feedOnceAtEnd) {
				await transport.send(PHOMEMO_CMD.COPIES(copies));
			}
			await transport.send(ESCPOS_CMD.RASTER_HEADER(rotated.widthBytes, rotated.heightLines));
			await sendChunked(transport, rotated.data, chunkSize, chunkDelay, options.onProgress);
			if (isUsb && usbPageFooter) {
				await transport.send(USB_PAGE_FOOTER);
			}
		},
		async printDensityTest(transport, onProgress, transportKind) {
			const isUsb = (transportKind ?? transport.kind) === "usb";
			const chunkSize = isUsb ? 512 : 128;
			const chunkDelay = isUsb ? 10 : 20;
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
				await transport.send(PHOMEMO_CMD.RASTER_INIT_HEADER(padded.widthBytes, padded.heightLines));
				await sendChunked(transport, padded.data, chunkSize, chunkDelay);
				await transport.delay(80);
			}
			await transport.send(PHOMEMO_CMD.FEED_LINES(continuousFeedLines));
			onProgress?.(100);
		},
	};
}
