import type { MediaTrackingMode } from "@/core/schemas/label";
import { alignRasterToWidth } from "@/core/rendering/dither";
import { encodeEscPosMiniLzo } from "../minilzo";
import {
	ESCPOS_CMD,
	MEDIA_TYPE_CONTINUOUS,
	MEDIA_TYPE_GAP,
	PHOMEMO_CMD,
	mapDensityFromTable,
	resolveEscPosMediaByte,
	sendChunked,
} from "../protocolUtils";
import type { PrinterDefinition, PrinterDriver, PrinterTransport, RasterData } from "../types";

const M110_DENSITY_VALUES = [2, 6, 13] as const;
const DEFAULT_M110_HEAD_BYTES = 48;
const E600_PAGE_FOOTER = new Uint8Array([0x00, 0x00, 0x00, 0x1f, 0xf0, 0x05, 0x00]);
const E600_JOB_FOOTER = new Uint8Array([0x00, 0x00, 0x00, 0x1f, 0xf0, 0x03, 0x00]);
const USB_PAGE_FOOTER = new Uint8Array([0x1f, 0xf0, 0x05, 0x00]);
const USB_JOB_FOOTER = new Uint8Array([0x1f, 0xf0, 0x03, 0x00]);
const M108_USB_PREAMBLE = new Uint8Array([0x1f, 0x11, 0x11]);
const M108_USB_CONTINUOUS_TRAILER = new Uint8Array([0x0a, 0x0a, 0x0a]);

function isM108FamilyDevice(deviceName: string): boolean {
	const upper = deviceName.trim().toUpperCase();
	return upper.startsWith("M102") || upper.startsWith("M105") || upper.startsWith("M108");
}

interface MSeriesPageConfig {
	copies: number;
	headBytes: number;
	useLeftOffset: boolean;
	useHardwareCopies: boolean;
	useMiniLzo: boolean;
	sendCompressionOffBeforeInit: boolean;
	continuousFeedLines?: number;
	usbContinuousFeedLines?: number;
	e600Footer: boolean;
	continuous: boolean;
	isUsb: boolean;
	onProgress?: (percent: number) => void;
}

async function sendMSeriesSetup(
	transport: PrinterTransport,
	density: number,
	densityValues: readonly number[],
	continuous: boolean,
	mediaTracking?: MediaTrackingMode,
	printSpeed?: number,
	isUsb = false,
): Promise<void> {
	await transport.send(PHOMEMO_CMD.DENSITY(mapDensityFromTable(density, densityValues)));
	await transport.delay(30);
	if (printSpeed && printSpeed > 0) {
		await transport.send(isUsb ? PHOMEMO_CMD.SPEED_USB(printSpeed) : PHOMEMO_CMD.SPEED_BLE(printSpeed));
		await transport.delay(30);
	}
	const defaultMedia = continuous ? MEDIA_TYPE_CONTINUOUS : MEDIA_TYPE_GAP;
	await transport.send(PHOMEMO_CMD.MEDIA_TYPE(resolveEscPosMediaByte(mediaTracking, defaultMedia)));
	await transport.delay(30);
}

async function sendE600Job(transport: PrinterTransport, raster: RasterData, config: MSeriesPageConfig): Promise<void> {
	const useMiniLzo = !config.isUsb;
	const payload = useMiniLzo ? encodeEscPosMiniLzo(raster.data) : raster.data;
	const chunkSize = config.isUsb ? 512 : 128;
	const chunkDelay = config.isUsb ? 10 : 20;

	await transport.send(ESCPOS_CMD.INIT);
	for (let copy = 0; copy < config.copies; copy++) {
		await transport.send(PHOMEMO_CMD.COMPRESSION(useMiniLzo));
		await transport.delay(20);
		await transport.send(ESCPOS_CMD.RASTER_HEADER(raster.widthBytes, raster.heightLines));
		await sendChunked(transport, payload, chunkSize, chunkDelay, pct => {
			config.onProgress?.(Math.round(((copy + pct / 100) / config.copies) * 100));
		});
		if (useMiniLzo) {
			await transport.send(PHOMEMO_CMD.COMPRESSION(false));
		}
		await transport.send(config.isUsb ? USB_PAGE_FOOTER : E600_PAGE_FOOTER);
	}
	await transport.send(config.isUsb ? USB_JOB_FOOTER : E600_JOB_FOOTER);
}

async function sendMSeriesPage(
	transport: PrinterTransport,
	raster: RasterData,
	config: MSeriesPageConfig,
): Promise<void> {
	if (config.e600Footer) {
		await sendE600Job(transport, raster, config);
		return;
	}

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

	// Official QY_Printer Linux & ChromeOS USB drivers send uncompressed raster with 1F F0 05/03 footers
	const useMiniLzo = config.useMiniLzo && !config.isUsb;
	const isM108Usb = config.isUsb && isM108FamilyDevice(transport.getDeviceName());

	if (isM108Usb) {
		await transport.send(M108_USB_PREAMBLE);
		await transport.delay(20);
	}

	if (config.sendCompressionOffBeforeInit || config.isUsb) {
		await transport.send(PHOMEMO_CMD.COMPRESSION(false));
		await transport.delay(20);
	}

	await transport.send(ESCPOS_CMD.INIT);
	if (useMiniLzo) {
		await transport.send(PHOMEMO_CMD.COMPRESSION(true));
		await transport.delay(20);
	}
	if (config.useHardwareCopies) {
		await transport.send(PHOMEMO_CMD.COPIES(config.copies));
		await transport.delay(20);
	}
	await transport.send(ESCPOS_CMD.RASTER_HEADER(printRaster.widthBytes, printRaster.heightLines));
	const payload = useMiniLzo ? encodeEscPosMiniLzo(printRaster.data) : printRaster.data;
	await sendChunked(transport, payload, config.isUsb ? 512 : 128, config.isUsb ? 10 : 20, config.onProgress);

	if (useMiniLzo) {
		await transport.send(PHOMEMO_CMD.COMPRESSION(false));
	}
	const feedLines = config.isUsb
		? (config.usbContinuousFeedLines ?? config.continuousFeedLines)
		: config.continuousFeedLines;
	if (config.continuous && feedLines !== undefined) {
		await transport.send(PHOMEMO_CMD.FEED_LINES(feedLines));
	}
	if (config.isUsb) {
		await transport.send(USB_PAGE_FOOTER);
		if (config.continuous && isM108Usb) {
			await transport.send(M108_USB_CONTINUOUS_TRAILER);
		}
		await transport.send(USB_JOB_FOOTER);
	}
}

/** Print Master QuinPrinter commercial M-series & industrial E-series drivers. */
export function createMSeriesDriver(definition: PrinterDefinition): PrinterDriver {
	const cfg = definition.mSeries;
	const headBytes = cfg?.headBytes ?? definition.widthBytes ?? DEFAULT_M110_HEAD_BYTES;
	const densityValues = cfg?.densityValues ?? M110_DENSITY_VALUES;
	const useLeftOffset = cfg?.useLeftOffset ?? false;
	const useHardwareCopies = cfg?.useHardwareCopies ?? false;
	const useMiniLzo = cfg?.useMiniLzo ?? false;
	const sendCompressionOffBeforeInit = cfg?.sendCompressionOffBeforeInit ?? false;
	const continuousFeedLines = cfg?.continuousFeedLines;
	const usbContinuousFeedLines = cfg?.usbContinuousFeedLines;
	const e600Footer = cfg?.e600Footer ?? false;
	const handlesCopies = useHardwareCopies || e600Footer;

	return {
		definition,
		handlesCopies,
		async print(transport, raster, options) {
			const isUsb = (options.transportKind ?? transport.kind) === "usb";
			const copies = Math.max(1, Math.round(options.copies ?? 1));

			await sendMSeriesSetup(
				transport,
				options.density,
				densityValues,
				options.continuous,
				options.mediaTracking,
				options.printSpeed,
				isUsb,
			);
			await sendMSeriesPage(transport, raster, {
				copies,
				headBytes,
				useLeftOffset,
				useHardwareCopies,
				useMiniLzo,
				sendCompressionOffBeforeInit,
				continuousFeedLines,
				usbContinuousFeedLines,
				e600Footer,
				continuous: options.continuous,
				isUsb,
				onProgress: options.onProgress,
			});

			const printTimeMs = Math.max(2500, Math.ceil((raster.heightLines / 150) * 1000) + 1500);
			if (transport.waitForPrintComplete) {
				await transport.waitForPrintComplete(printTimeMs);
			} else if (!handlesCopies) {
				await transport.delay(printTimeMs);
			}
			if (!handlesCopies) {
				await transport.delay(500);
			}
		},
		async printDensityTest(transport, onProgress, transportKind) {
			const isUsb = (transportKind ?? transport.kind) === "usb";
			const stripHeight = 24;
			const gapHeight = 8;
			const barData = new Uint8Array(headBytes * stripHeight).fill(0xff);
			const gapData = new Uint8Array(headBytes * gapHeight);
			const uiLevels =
				densityValues.length <= 4
					? densityValues.map((_, idx) => idx + 1)
					: [1, Math.ceil(densityValues.length / 2), densityValues.length];

			for (let idx = 0; idx < uiLevels.length; idx++) {
				onProgress?.(Math.round((idx / uiLevels.length) * 100));
				await sendMSeriesSetup(transport, uiLevels[idx], densityValues, true);
				const isLast = idx === uiLevels.length - 1;
				const data = isLast ? barData : new Uint8Array([...barData, ...gapData]);
				const heightLines = isLast ? stripHeight : stripHeight + gapHeight;
				await sendMSeriesPage(
					transport,
					{ data, widthBytes: headBytes, heightLines },
					{
						copies: 1,
						headBytes,
						useLeftOffset,
						useHardwareCopies,
						useMiniLzo,
						sendCompressionOffBeforeInit,
						continuousFeedLines: isLast ? continuousFeedLines : undefined,
						e600Footer,
						continuous: true,
						isUsb,
					},
				);
				await transport.delay(100);
			}

			onProgress?.(100);
		},
	};
}
