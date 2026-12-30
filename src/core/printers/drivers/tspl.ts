import { PX_PER_MM } from "@/core/schemas/label";
import { encodeTsplMode3MiniLzo, encodeTsplMode4MiniLzo } from "../minilzo";
import { mapDensityFromTable, mapLinearDensity, sendChunked } from "../protocolUtils";
import type { PrinterDefinition, PrinterDriver, PrinterTransport } from "../types";

const encoder = new TextEncoder();

type TsplBitmapMode = 0 | 1 | 3 | 4;

const TSPL_ROUND_SENSOR_OFFSET_MM = 8;
const QF368B_USB_PREAMBLE = new Uint8Array([0x1f, 0x1b, 0x1f, 0xfc]);

export const TSPL_CALIBRATE_CMD = encoder.encode("INITIALPRINTER\r\n");
export const TSPL_SELFTEST_CMD = encoder.encode("SELFTEST\r\n");

const TSPL_CMD = {
	CRLF: encoder.encode("\r\n"),
	DENSITY: (level: number) => encoder.encode(`DENSITY ${level}\r\n`),
	SPEED: (speed: number) => encoder.encode(`SPEED ${speed}\r\n`),
	REFERENCE: (x = 0, y = 0) => encoder.encode(`REFERENCE ${x},${y}\r\n`),
	OFFSET: (mm: number) => encoder.encode(`OFFSET ${Number(mm.toFixed(2))} mm\r\n`),
	SIZE: (widthMm: number, heightMm: number) => encoder.encode(`SIZE ${widthMm} mm,${heightMm} mm\r\n`),
	GAP: (gapMm: number, offsetMm = 0) => encoder.encode(`GAP ${gapMm.toFixed(2)} mm,${offsetMm.toFixed(2)} mm\r\n`),
	BLINE: (markMm: number, offsetMm = 0) =>
		encoder.encode(`BLINE ${markMm.toFixed(2)} mm,${offsetMm.toFixed(2)} mm\r\n`),
	SET_RIBBON: (enabled: boolean) => encoder.encode(`SET RIBBON ${enabled ? "ON" : "OFF"}\r\n`),
	SET_TEAR: (enabled: boolean) => encoder.encode(`SET TEAR ${enabled ? "ON" : "OFF"}\r\n`),
	SET_PEEL: (enabled: boolean) => encoder.encode(`SET PEEL ${enabled ? "ON" : "OFF"}\r\n`),
	SET_CUTTER: (count: number) => encoder.encode(`SET CUTTER ${count}\r\n`),
	DIRECTION: (dir: number, mirror = 0) => encoder.encode(`DIRECTION ${dir},${mirror}\r\n`),
	CLS: () => encoder.encode("CLS\r\n"),
	BITMAP_HEADER: (
		x: number,
		y: number,
		widthBytes: number,
		heightDots: number,
		mode: TsplBitmapMode,
		compressedLen?: number,
	) =>
		encoder.encode(
			mode === 3 && compressedLen !== undefined
				? `BITMAP ${x},${y},${widthBytes},${heightDots},3,${compressedLen},`
				: `BITMAP ${x},${y},${widthBytes},${heightDots},${mode},`,
		),
	PRINT: (copies = 1, endLine = "\r\n") => encoder.encode(`PRINT 1,${Math.max(1, Math.round(copies))}${endLine}`),
} as const;

function resolveRoundGapOffsetMm(
	definition: PrinterDefinition,
	widthMm: number,
	heightMm: number,
	continuous: boolean,
	labelShape?: "rect" | "round",
): number {
	if (continuous || labelShape !== "round" || definition.maxPrintWidthMm < 100) return 0;
	if (Math.abs(heightMm - widthMm) >= 3) return 0;
	const halfW = widthMm / 2;
	if (halfW <= TSPL_ROUND_SENSOR_OFFSET_MM) return 0;
	return halfW - Math.sqrt(halfW * halfW - TSPL_ROUND_SENSOR_OFFSET_MM * TSPL_ROUND_SENSOR_OFFSET_MM);
}

function resolveTsplBitmapMode(
	definition: PrinterDefinition,
	transport: PrinterTransport,
	isUsb: boolean,
): TsplBitmapMode {
	const configured = definition.tspl?.bitmapMode ?? "auto";
	// Official ChromeOS WebUSB & Linux CUPS drivers send uncompressed Mode 1 over USB
	if (isUsb) return configured === 0 ? 0 : 1;
	if (configured !== "auto") return configured;
	return transport.getPrinterInfo?.().bitmapMode === 4 ? 4 : 3;
}

/** Labelife 5.8.0 & Print Master TSPL protocol (shipping, desktop 300/600 DPI, B246D, M128, M20/30 Pro). */
export function createTsplDriver(definition: PrinterDefinition): PrinterDriver {
	const bitmapX = definition.tspl?.bitmapX ?? 0;
	const densityValues = definition.tspl?.densityValues;
	const printEndLine = definition.tspl?.printEndLine ?? "\r\n";

	return {
		definition,
		handlesCopies: true,
		async print(transport, raster, options) {
			const widthMm = Math.round(options.labelWidthMm ?? raster.widthBytes);
			const heightMm = Math.round(options.labelHeightMm ?? raster.heightLines / PX_PER_MM);
			const copies = Math.max(1, Math.round(options.copies ?? 1));
			const tsplDensity = densityValues
				? mapDensityFromTable(options.density, densityValues)
				: mapLinearDensity(options.density, definition.densityLevels, 15);
			const defaultGapMm = definition.tspl?.gapMm ?? 3;
			const isBlackMark = options.mediaTracking === "black-mark";
			const isContinuous =
				options.mediaTracking === "continuous" ||
				(options.mediaTracking !== "gap" && !isBlackMark && options.continuous);
			const gapMm = isContinuous ? 0 : defaultGapMm;
			const gapOffsetMm =
				isContinuous || isBlackMark
					? 0
					: resolveRoundGapOffsetMm(definition, widthMm, heightMm, false, options.labelShape);
			const isUsb = (options.transportKind ?? transport.kind) === "usb";
			const bitmapMode = resolveTsplBitmapMode(definition, transport, isUsb);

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

			if (isUsb && transport.getDeviceName().toUpperCase().includes("QF368B")) {
				await transport.send(QF368B_USB_PREAMBLE);
				await transport.delay(20);
			}

			const speed = options.printSpeed && options.printSpeed > 0 ? Math.round(options.printSpeed) : 4;
			const dotsPerMm = definition.dpi / 25.4;
			const refX = Math.round((options.offsetXMm ?? 0) * dotsPerMm);
			const refY = Math.round((options.offsetYMm ?? 0) * dotsPerMm);
			const feedOffsetMm = options.feedOffsetMm ?? 0;

			await transport.send(TSPL_CMD.CRLF);
			await transport.send(TSPL_CMD.DENSITY(tsplDensity));
			await transport.delay(20);
			await transport.send(TSPL_CMD.SPEED(speed));
			await transport.delay(20);
			await transport.send(TSPL_CMD.REFERENCE(refX, refY));
			await transport.send(TSPL_CMD.OFFSET(feedOffsetMm));
			await transport.delay(20);
			await transport.send(TSPL_CMD.SIZE(widthMm, heightMm));
			await transport.delay(20);
			await transport.send(isBlackMark ? TSPL_CMD.BLINE(defaultGapMm, 0) : TSPL_CMD.GAP(gapMm, gapOffsetMm));
			await transport.delay(20);
			if (definition.tspl?.supportsPostPrintModes) {
				if (options.tsplPrintMethod === "thermal") {
					await transport.send(TSPL_CMD.SET_RIBBON(false));
					await transport.delay(20);
				} else if (options.tsplPrintMethod === "transfer") {
					await transport.send(TSPL_CMD.SET_RIBBON(true));
					await transport.delay(20);
				}
				if (options.tsplAfterPrint === "none") {
					await transport.send(TSPL_CMD.SET_TEAR(false));
					await transport.delay(20);
				} else if (options.tsplAfterPrint === "tear") {
					await transport.send(TSPL_CMD.SET_TEAR(true));
					await transport.delay(20);
				} else if (options.tsplAfterPrint === "peel") {
					await transport.send(TSPL_CMD.SET_PEEL(true));
					await transport.delay(20);
				} else if (options.tsplAfterPrint === "cut") {
					await transport.send(TSPL_CMD.SET_CUTTER(1));
					await transport.delay(20);
				}
			}
			await transport.send(TSPL_CMD.DIRECTION(0, 0));
			await transport.delay(20);
			await transport.send(TSPL_CMD.CLS());
			await transport.delay(20);
			await transport.send(
				TSPL_CMD.BITMAP_HEADER(
					bitmapX,
					0,
					raster.widthBytes,
					raster.heightLines,
					bitmapMode,
					bitmapMode === 3 ? payload.length : undefined,
				),
			);

			await sendChunked(transport, payload, isUsb ? 512 : 128, isUsb ? 10 : 20, options.onProgress);

			await transport.send(TSPL_CMD.CRLF);
			await transport.delay(20);
			await transport.send(TSPL_CMD.PRINT(copies, printEndLine));
		},
	};
}
