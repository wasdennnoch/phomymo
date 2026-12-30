import { describe, expect, it } from "vitest";
import { P12_CMD, p12DensityLevel, p12Driver } from "../printers/p12Driver";
import { padRasterRows, rotateRaster90CW } from "../printers/protocolUtils";
import { detectPrinterByDeviceName, getPrinterDriver } from "../printers/registry";
import type { PrinterTransport, RasterData } from "../printers/types";

function createMockTransport() {
	const sent: Uint8Array[] = [];
	const transport: PrinterTransport = {
		connect: async () => true,
		disconnect: async () => {},
		isConnected: () => true,
		getDeviceName: () => "P12 PRO",
		send: async bytes => {
			sent.push(new Uint8Array(bytes));
		},
		waitForResponse: async () => null,
		delay: async () => {},
	};
	return { transport, sent };
}

describe("P12 driver & printer registry", () => {
	it("clamps density directly to P12 levels 1-4", () => {
		expect([1, 2, 3, 4].map(p12DensityLevel)).toEqual([1, 2, 3, 4]);
		expect(p12DensityLevel(0)).toBe(1);
		expect(p12DensityLevel(99)).toBe(4);
	});

	it("rotates raster 90 degrees clockwise accurately", () => {
		// 8x2 source: single pixel set at (x=0, y=0)
		const src: RasterData = {
			data: new Uint8Array([0b10000000, 0b00000000]),
			widthBytes: 1,
			heightLines: 2,
		};
		const rot = rotateRaster90CW(src);
		// Rotated: dstWidthPx=2 (1 byte), dstHeightPx=8; (0,0) -> (dstX=1, dstY=0)
		expect(rot.widthBytes).toBe(1);
		expect(rot.heightLines).toBe(8);
		expect(rot.data[0]).toBe(0b01000000);
		expect(rot.data.slice(1).every(b => b === 0)).toBe(true);
	});

	it("sends 6 init packets, P12 density command, GS v 0 header, raster chunks, and double feed", async () => {
		const { transport, sent } = createMockTransport();
		const raster: RasterData = {
			data: new Uint8Array(12 * 8), // 96x8 landscape
			widthBytes: 12,
			heightLines: 8,
		};
		const progressValues: number[] = [];

		await p12Driver.print(transport, raster, {
			density: 3,
			feedAfterPrint: true,
			leadMarginMm: 0,
			trailMarginMm: 0,
			continuous: true,
			onProgress: p => progressValues.push(p),
		});

		// 6 init packets
		for (let i = 0; i < P12_CMD.INIT_SEQUENCE.length; i++) {
			expect(Array.from(sent[i])).toEqual(Array.from(P12_CMD.INIT_SEQUENCE[i]));
		}
		// Density command: level 3
		expect(Array.from(sent[6])).toEqual([0x1f, 0x11, 0x02, 3]);
		// Header: ESC @ GS v 0 \0, rotated widthBytes=1 (8px), rows=96
		expect(Array.from(sent[7])).toEqual([0x1b, 0x40, 0x1d, 0x76, 0x30, 0x00, 1, 0, 96, 0]);
		// Last two packets are ESC d 13 feeds
		expect(Array.from(sent[sent.length - 2])).toEqual([0x1b, 0x64, 0x0d]);
		expect(Array.from(sent[sent.length - 1])).toEqual([0x1b, 0x64, 0x0d]);
		expect(progressValues.at(-1)).toBe(100);
	});

	it("pads leading and trailing blank rows in mm and respects feedAfterPrint=false", async () => {
		const { transport, sent } = createMockTransport();
		const raster: RasterData = {
			data: new Uint8Array(12 * 8), // rotated -> widthBytes=1, heightLines=96
			widthBytes: 12,
			heightLines: 8,
		};

		const padded = padRasterRows({ data: new Uint8Array([0xff]), widthBytes: 1, heightLines: 1 }, 2, 3);
		expect(padded.heightLines).toBe(6);
		expect(Array.from(padded.data)).toEqual([0, 0, 0xff, 0, 0, 0]);

		await p12Driver.print(transport, raster, {
			density: 4,
			feedAfterPrint: false,
			leadMarginMm: 2, // +16 rows
			trailMarginMm: 4, // +32 rows -> total 96 + 48 = 144 rows
			continuous: true,
		});

		// Header should report 144 rows (0x90, 0x00)
		expect(Array.from(sent[7])).toEqual([0x1b, 0x40, 0x1d, 0x76, 0x30, 0x00, 1, 0, 144, 0]);
		// Last packet should NOT be ESC d 13 when feedAfterPrint is false
		expect(Array.from(sent[sent.length - 1])).not.toEqual([0x1b, 0x64, 0x0d]);
	});

	it("prints 4 P12 density test strips (levels 1-4) with density commands and eject feed", async () => {
		const { transport, sent } = createMockTransport();
		const progressValues: number[] = [];

		await p12Driver.printDensityTest!(transport, p => progressValues.push(p));

		const densityPackets = sent
			.filter(p => p.length === 4 && p[0] === 0x1f && p[1] === 0x11 && p[2] === 0x02)
			.map(p => p[3]);
		expect(densityPackets).toEqual([1, 2, 3, 4]);
		expect(Array.from(sent[sent.length - 2])).toEqual([0x1b, 0x64, 0x0d]);
		expect(Array.from(sent[sent.length - 1])).toEqual([0x1b, 0x64, 0x0d]);
		expect(progressValues.at(-1)).toBe(100);
	});

	it("detects P12 devices from BLE names and serial-number prefixes", () => {
		expect(detectPrinterByDeviceName("P12 PRO-1234")?.definition.id).toBe("p12");
		expect(detectPrinterByDeviceName("P12-ABCD")?.definition.id).toBe("p12");
		expect(detectPrinterByDeviceName("Q037A1234567890")?.definition.id).toBe("p12");
		expect(detectPrinterByDeviceName("Q113B0001234567")?.definition.id).toBe("p12");
		expect(detectPrinterByDeviceName("Q905C9999999999")?.definition.id).toBe("p12");
		expect(getPrinterDriver("p12").definition.maxPrintWidthMm).toBe(12);
	});
});
