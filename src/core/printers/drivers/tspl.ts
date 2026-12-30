import { PX_PER_MM } from "@/core/schemas/label";
import { encodeTsplMode3MiniLzo, encodeTsplMode4MiniLzo } from "../minilzo";
import { mapLinearDensity, sendChunked } from "../protocolUtils";
import type { PrinterDefinition, PrinterDriver, PrinterTransport } from "../types";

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
			const tsplDensity = mapLinearDensity(options.density, definition.densityLevels, 15);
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
