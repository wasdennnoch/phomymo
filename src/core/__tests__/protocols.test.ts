import { describe, expect, it } from "vitest";
import {
	detectPrinterByDeviceName,
	getDefaultPrinter,
	getPrinterDriver,
	listPrinterDefinitions,
} from "../printers/registry";
import { POCKET_CMD } from "../printers/drivers/pocket";
import { ESCPOS_CMD, PHOMEMO_CMD, shiftRaster } from "../printers/protocolUtils";
import { encodeEscPosMiniLzo, encodeTsplMode3MiniLzo, encodeTsplMode4MiniLzo } from "../printers/minilzo";
import type { PrinterTransport, RasterData } from "../printers/types";

function createMockTransport(kind: "ble" | "usb" = "ble", deviceName = "MockPrinter") {
	const sent: Uint8Array[] = [];
	const transport: PrinterTransport = {
		kind,
		connect: async () => true,
		disconnect: async () => {},
		isConnected: () => true,
		getDeviceName: () => deviceName,
		send: async bytes => {
			sent.push(new Uint8Array(bytes));
		},
		waitForResponse: async () => null,
		delay: async () => {},
	};
	return { transport, sent };
}

const sampleRaster: RasterData = {
	data: new Uint8Array(4 * 8).fill(0xaa), // 32x8 px
	widthBytes: 4,
	heightLines: 8,
};

describe("multi-printer catalog, detection, and protocols", () => {
	it("registers all built-in printer profiles with matching density labels and hardware-accurate presets", () => {
		const defs = listPrinterDefinitions();
		expect(defs.length).toBe(66);
		expect(getDefaultPrinter().definition.id).toBe("p12");
		expect(new Set(defs.map(d => d.id)).size).toBe(defs.length);

		const naturalCompare = new Intl.Collator("en", { numeric: true, sensitivity: "base" }).compare;
		const byGroup = new Map<string, string[]>();
		for (const def of defs) {
			const list = byGroup.get(def.group) ?? [];
			list.push(def.name);
			byGroup.set(def.group, list);
		}
		for (const names of byGroup.values()) {
			expect(names).toEqual([...names].sort(naturalCompare));
		}

		for (const def of defs) {
			expect(def.densityLabels).toHaveLength(def.densityLevels);
			expect(def.defaultDensity).toBeGreaterThanOrEqual(1);
			expect(def.defaultDensity).toBeLessThanOrEqual(def.densityLevels);
			expect(def.presets.some(p => p.id === def.defaultPresetId)).toBe(true);
			expect(def.name.startsWith("Phomemo ")).toBe(false);
			for (const pattern of def.namePatterns) {
				expect(detectPrinterByDeviceName(pattern)?.definition.id).toBe(def.id);
			}
		}

		// Tape & D-series support infinite auto-width
		expect(getPrinterDriver("p12").definition.supportsAutoWidth).toBe(true);
		expect(getPrinterDriver("a30").definition.supportsAutoWidth).toBe(true);
		expect(getPrinterDriver("d-series").definition.supportsAutoWidth).toBe(true);
		expect(getPrinterDriver("d-series").definition.presets.some(p => p.heightMm === 6)).toBe(true);
		expect(getPrinterDriver("d50").definition.supportsAutoWidth).toBe(true);
		expect(getPrinterDriver("d50").definition.maxPrintWidthMm).toBe(24);
		expect(getPrinterDriver("d50").definition.dpi).toBe(180);
		expect(getPrinterDriver("a30").definition.protocol).toBe("d-series");
		expect(getPrinterDriver("a30").definition.widthBytes).toBe(12);
		expect(getPrinterDriver("p12").definition.presets.some(p => p.autoWidth)).toBe(true);

		// M03 and M04S carry per-preset widthBytes instead of duplicate printer entries
		const m03 = getPrinterDriver("m03").definition;
		expect(m03.presets.find(p => p.id === "53x50")?.widthBytes).toBe(54);
		expect(m03.presets.find(p => p.id === "72x50")?.widthBytes).toBe(72);

		const m04s = getPrinterDriver("m04s").definition;
		expect(m04s.presets.find(p => p.id === "15x50")?.widthBytes).toBe(22);
		expect(m04s.presets.find(p => p.id === "53x50")?.widthBytes).toBe(75);
		expect(m04s.presets.find(p => p.id === "80x50")?.widthBytes).toBe(112);
		expect(m04s.presets.find(p => p.id === "110x60")?.widthBytes).toBe(154);

		expect(getPrinterDriver("m02-pro").definition.dpi).toBe(300);
		expect(getPrinterDriver("m02-pro").definition.widthBytes).toBe(72);
		expect(getPrinterDriver("m02-pro").definition.presets.some(p => p.widthMm === 15)).toBe(true);
		expect(getPrinterDriver("m02-pro").definition.presets.some(p => p.widthMm === 25)).toBe(true);
		expect(getPrinterDriver("m03").definition.widthBytes).toBe(72);
		expect(getPrinterDriver("m04s").definition.widthBytes).toBe(154);
		expect(getPrinterDriver("pm241").definition.widthBytes).toBe(108);
		expect(getPrinterDriver("pm241").definition.maxPrintWidthMm).toBe(108);
		expect(getPrinterDriver("pm241").definition.presets.some(p => p.id === "50x25")).toBe(true);

		// Fixed / die-cut / shipping printers must NOT offer infinite horizontal auto-width
		for (const id of ["m110", "m110s", "m120", "m200", "m220", "m221", "m02", "m03", "m04s", "pm241", "d520"]) {
			const def = getPrinterDriver(id).definition;
			expect(def.supportsAutoWidth).toBe(false);
			expect(def.presets.some(p => p.autoWidth)).toBe(false);
		}

		// M-series label makers enforce >= 20mm minimum roll width and include continuous roll presets
		for (const id of ["m110", "m110s", "m120", "m200", "m220", "m221"]) {
			const def = getPrinterDriver(id).definition;
			expect(def.presets.every(p => p.widthMm >= 20)).toBe(true);
			expect(def.presets.some(p => p.continuous)).toBe(true);
		}

		expect(getPrinterDriver("m110").definition.alignment).toBe("right");
		expect(getPrinterDriver("m120").definition.alignment).toBe("right");
		expect(getPrinterDriver("m200").definition.widthBytes).toBe(72);
		expect(getPrinterDriver("m200").definition.maxPrintWidthMm).toBe(72);
		expect(getPrinterDriver("m200").definition.alignment).toBe("right");

		// Verified USB transport availability across expanded families
		for (const id of [
			"a30",
			"d50",
			"p15",
			"d480bt",
			"d680bt",
			"p780bt",
			"p780bt-pro",
			"m04s",
			"m08f",
			"tp81",
			"m832t",
			"m832",
			"p831",
			"q302",
			"s821",
			"d530",
		]) {
			expect(getPrinterDriver(id).definition.transports).toContain("usb");
		}
		for (const id of ["p12", "d-series", "m02", "b246d", "m128", "m30-pro"]) {
			expect(getPrinterDriver(id).definition.transports).toEqual(["ble"]);
		}
		expect(getPrinterDriver("d530").definition.dpi).toBe(300);
		expect(getPrinterDriver("d530").definition.widthBytes).toBe(160);
	});

	it("auto-detects printers by BLE/USB device name with longest-pattern specificity", () => {
		expect(detectPrinterByDeviceName("P12 PRO-1111")?.definition.id).toBe("p12");
		expect(detectPrinterByDeviceName("LT12-1001")?.definition.id).toBe("lt12");
		expect(detectPrinterByDeviceName("F12-1002")?.definition.id).toBe("f12");
		expect(detectPrinterByDeviceName("P3100DJ-1003")?.definition.id).toBe("p3100dj");
		expect(detectPrinterByDeviceName("P3100-1004")?.definition.id).toBe("p1000");
		expect(detectPrinterByDeviceName("P3200D-1005")?.definition.id).toBe("p3200");
		expect(detectPrinterByDeviceName("P780BT PRO-1006")?.definition.id).toBe("p780bt-pro");
		expect(detectPrinterByDeviceName("P780BT-1007")?.definition.id).toBe("p780bt");
		expect(detectPrinterByDeviceName("D30S PRO-1008")?.definition.id).toBe("d30s-pro");
		expect(detectPrinterByDeviceName("P15-1009")?.definition.id).toBe("p15");
		expect(detectPrinterByDeviceName("A30-2222")?.definition.id).toBe("a30");
		expect(detectPrinterByDeviceName("Q294A123456")?.definition.id).toBe("a30");
		expect(detectPrinterByDeviceName("D30-3333")?.definition.id).toBe("d-series");
		expect(detectPrinterByDeviceName("Q018X00001")?.definition.id).toBe("d-series");
		expect(detectPrinterByDeviceName("CNL-D35-01")?.definition.id).toBe("d-series");
		expect(detectPrinterByDeviceName("D50-3334")?.definition.id).toBe("d50");
		expect(detectPrinterByDeviceName("P50-3335")?.definition.id).toBe("d50");
		expect(detectPrinterByDeviceName("Q30S-4444")?.definition.id).toBe("d-series");
		expect(detectPrinterByDeviceName("M02 PRO-5555")?.definition.id).toBe("m02-pro");
		expect(detectPrinterByDeviceName("M02S-6666")?.definition.id).toBe("m02-pro");
		expect(detectPrinterByDeviceName("Mr.in-1234")?.definition.id).toBe("m02");
		expect(detectPrinterByDeviceName("Q02-1234")?.definition.id).toBe("m02");
		expect(detectPrinterByDeviceName("M03S-1234")?.definition.id).toBe("m03s");
		expect(detectPrinterByDeviceName("M04AS-H-1234")?.definition.id).toBe("m04-203");
		expect(detectPrinterByDeviceName("M04S-7777")?.definition.id).toBe("m04s");
		expect(detectPrinterByDeviceName("M08F-1111")?.definition.id).toBe("m08f");
		expect(detectPrinterByDeviceName("TP81-1111")?.definition.id).toBe("tp81");
		expect(detectPrinterByDeviceName("M832T-1111")?.definition.id).toBe("m832t");
		expect(detectPrinterByDeviceName("M832-1111")?.definition.id).toBe("m832");
		expect(detectPrinterByDeviceName("P831-1111")?.definition.id).toBe("p831");
		expect(detectPrinterByDeviceName("Q302-1111")?.definition.id).toBe("q302");
		expect(detectPrinterByDeviceName("S821-1111")?.definition.id).toBe("s821");
		expect(detectPrinterByDeviceName("M110S-8888")?.definition.id).toBe("m110s");
		expect(detectPrinterByDeviceName("M110SA-8889")?.definition.id).toBe("m110sa");
		expect(detectPrinterByDeviceName("M110C-8890")?.definition.id).toBe("m110c");
		expect(detectPrinterByDeviceName("M110-9999")?.definition.id).toBe("m110");
		expect(detectPrinterByDeviceName("M002A123456")?.definition.id).toBe("m110");
		expect(detectPrinterByDeviceName("M120-9998")?.definition.id).toBe("m120");
		expect(detectPrinterByDeviceName("M150-9997")?.definition.id).toBe("m100");
		expect(detectPrinterByDeviceName("M200-0000")?.definition.id).toBe("m200");
		expect(detectPrinterByDeviceName("M220C-0004")?.definition.id).toBe("m200c");
		expect(detectPrinterByDeviceName("M220-0001")?.definition.id).toBe("m220");
		expect(detectPrinterByDeviceName("M250-0003")?.definition.id).toBe("m221");
		expect(detectPrinterByDeviceName("Q554A123456")?.definition.id).toBe("m221");
		expect(detectPrinterByDeviceName("Q555A123456")?.definition.id).toBe("m221");
		expect(detectPrinterByDeviceName("M260-0002")?.definition.id).toBe("m221");
		expect(detectPrinterByDeviceName("M330-0005")?.definition.id).toBe("m330");
		expect(detectPrinterByDeviceName("M420-0006")?.definition.id).toBe("m420");
		expect(detectPrinterByDeviceName("E50PRO-0007")?.definition.id).toBe("e50-pro");
		expect(detectPrinterByDeviceName("E50-0008")?.definition.id).toBe("e50");
		expect(detectPrinterByDeviceName("E600S-0009")?.definition.id).toBe("e600s");
		expect(detectPrinterByDeviceName("E9000-0010")?.definition.id).toBe("e9000");
		expect(detectPrinterByDeviceName("PM-241-BT")?.definition.id).toBe("pm241");
		expect(detectPrinterByDeviceName("QR380A-241-1234")?.definition.id).toBe("pm241");
		expect(detectPrinterByDeviceName("PM-241Z-BT")?.definition.id).toBe("pm241");
		expect(detectPrinterByDeviceName("PM-246S-BT")?.definition.id).toBe("pm241");
		expect(detectPrinterByDeviceName("PM-245-BT")?.definition.id).toBe("pm241");
		expect(detectPrinterByDeviceName("Label Printer 242BT")?.definition.id).toBe("pm241");
		expect(detectPrinterByDeviceName("OUO-T08FD")?.definition.id).toBe("tp81");
		expect(detectPrinterByDeviceName("AM-X7")?.definition.id).toBe("tp81");
		expect(detectPrinterByDeviceName("A88")?.definition.id).toBe("tp81");
		expect(detectPrinterByDeviceName("Munbyn ITPP129S")?.definition.id).toBe("pm241");
		expect(detectPrinterByDeviceName("D520-BT")?.definition.id).toBe("d520");
		expect(detectPrinterByDeviceName("D520BT-Z-01")?.definition.id).toBe("d520");
		expect(detectPrinterByDeviceName("D422S-01")?.definition.id).toBe("d520");
		expect(detectPrinterByDeviceName("D530 Pro")?.definition.id).toBe("d530");
		expect(detectPrinterByDeviceName("PM-344-WF")?.definition.id).toBe("d530");
		expect(detectPrinterByDeviceName("Q253123456")?.definition.id).toBe("m832");
		expect(detectPrinterByDeviceName("Q002123456")?.definition.id).toBe("m110");
		expect(detectPrinterByDeviceName("Q215123456")?.definition.id).toBe("d480bt");
		expect(detectPrinterByDeviceName("Q016123456")?.definition.id).toBe("m04s");
		expect(detectPrinterByDeviceName("PM643-01")?.definition.id).toBe("pm643");
		expect(detectPrinterByDeviceName("6XL-PRO-01")?.definition.id).toBe("pm643");
		expect(detectPrinterByDeviceName("6XL-01")?.definition.id).toBe("6xl");
		expect(detectPrinterByDeviceName("650 Pro-01")?.definition.id).toBe("650-pro");
		expect(detectPrinterByDeviceName("650-01")?.definition.id).toBe("650");
		expect(detectPrinterByDeviceName("T200-01")?.definition.id).toBe("t200");
		expect(detectPrinterByDeviceName("T300-01")?.definition.id).toBe("t300");
		expect(detectPrinterByDeviceName("CT610-BT")?.definition.id).toBe("ct610");
		expect(detectPrinterByDeviceName("QF238B-01")?.definition.id).toBe("qf238b");
		expect(detectPrinterByDeviceName("B246D-01")?.definition.id).toBe("b246d");
		expect(detectPrinterByDeviceName("M128-01")?.definition.id).toBe("m128");
		expect(detectPrinterByDeviceName("M20 PRO-01")?.definition.id).toBe("m20-pro");
		expect(detectPrinterByDeviceName("M30 PRO-01")?.definition.id).toBe("m30-pro");
		expect(detectPrinterByDeviceName("KT320-01")?.definition.id).toBe("kt320");
		expect(detectPrinterByDeviceName("M660-01")?.definition.id).toBe("m660");
		expect(detectPrinterByDeviceName("UnknownPrinter")).toBeNull();
	});

	it("sends D30, D50, and A30 dual-mode protocols with verified density, offsets, and feeds", async () => {
		// D30 continuous: density [1,2,4], 1F 11 0B, no ESC 7, 1B 64 17 per copy
		const d30Cont = createMockTransport("ble");
		await getPrinterDriver("d-series").print(d30Cont.transport, sampleRaster, {
			density: 3, // Dark -> 4
			copies: 1,
			feedAfterPrint: true,
			leadMarginMm: 0,
			trailMarginMm: 2, // round(2 * 203/25.4) = 16 rows + 32 rotated = 48 rows
			continuous: true,
		});
		expect(Array.from(d30Cont.sent[0])).toEqual([0x1f, 0x11, 0x02, 4]);
		expect(Array.from(d30Cont.sent[1])).toEqual([0x1f, 0x11, 0x0b]);
		expect(d30Cont.sent.some(p => p[0] === 0x1b && p[1] === 0x37)).toBe(false);
		expect(Array.from(d30Cont.sent[2])).toEqual([0x1b, 0x40, 0x1d, 0x76, 0x30, 0x00, 1, 0, 48, 0]);
		expect(Array.from(d30Cont.sent.at(-1)!)).toEqual([0x1b, 0x64, 0x17]);

		// D30 die-cut: 1F 11 0A, 1F 11 24 <12 - wB>, 1B 40, 1F 11 21 <copies>, GS v 0, no ESC d
		const d30DieCut = createMockTransport("ble");
		await getPrinterDriver("d-series").print(d30DieCut.transport, sampleRaster, {
			density: 2,
			copies: 3,
			feedAfterPrint: true,
			leadMarginMm: 0,
			trailMarginMm: 0,
			continuous: false,
		});
		expect(Array.from(d30DieCut.sent[0])).toEqual([0x1f, 0x11, 0x02, 2]);
		expect(Array.from(d30DieCut.sent[1])).toEqual([0x1f, 0x11, 0x0a]);
		expect(Array.from(d30DieCut.sent[2])).toEqual([0x1f, 0x11, 0x24, 11]); // 12 - 1 byte
		expect(Array.from(d30DieCut.sent[3])).toEqual([0x1b, 0x40]);
		expect(Array.from(d30DieCut.sent[4])).toEqual([0x1f, 0x11, 0x21, 3]);
		expect(d30DieCut.sent.some(p => p[0] === 0x1b && p[1] === 0x64)).toBe(false);

		// D50 continuous (180 DPI): uses 1B 64 11 feed
		const d50 = createMockTransport("ble");
		await getPrinterDriver("d50").print(d50.transport, sampleRaster, {
			density: 1,
			feedAfterPrint: true,
			leadMarginMm: 0,
			trailMarginMm: 0,
			continuous: true,
		});
		expect(Array.from(d50.sent[0])).toEqual([0x1f, 0x11, 0x02, 1]);
		expect(Array.from(d50.sent.at(-1)!)).toEqual([0x1b, 0x64, 0x11]);

		// D50 continuous over USB: appends 1F F0 05 00 page footer after 1B 64 11
		const d50Usb = createMockTransport("usb", "D50");
		await getPrinterDriver("d50").print(d50Usb.transport, sampleRaster, {
			density: 1,
			feedAfterPrint: true,
			leadMarginMm: 0,
			trailMarginMm: 0,
			continuous: true,
		});
		expect(Array.from(d50Usb.sent.at(-2)!)).toEqual([0x1b, 0x64, 0x11]);
		expect(Array.from(d50Usb.sent.at(-1)!)).toEqual([0x1f, 0xf0, 0x05, 0x00]);

		// A30 continuous: clamps >12B rotated width to 12B head, sends 1B 64 0C once after final copy
		const a30Cont = createMockTransport("ble");
		const wideTapeRaster: RasterData = {
			data: new Uint8Array(4 * 120), // rotated -> 15 bytes wide (120px) x 32 rows
			widthBytes: 4,
			heightLines: 120,
		};
		await getPrinterDriver("a30").print(a30Cont.transport, wideTapeRaster, {
			density: 2,
			copies: 2,
			feedAfterPrint: true,
			leadMarginMm: 0,
			trailMarginMm: 0,
			continuous: true,
		});
		const a30Headers = a30Cont.sent.filter(p => p.length === 8 && p[0] === 0x1d && p[1] === 0x76);
		expect(a30Headers).toHaveLength(2);
		expect(a30Headers[0][4]).toBe(12); // clamped from 15B to 12B head
		const a30Feeds = a30Cont.sent.filter(p => p.length === 3 && p[0] === 0x1b && p[1] === 0x64);
		expect(a30Feeds.map(p => p[2])).toEqual([0x0c]); // sent once after last copy
	});

	it("handles 180-deg flip, auto-cutter, and multi-feed tape printers (F12, P1000, P3200, P780BT)", async () => {
		// F12 flips 180 deg after 90 CW rotation
		const f12 = createMockTransport("ble");
		const asymRaster: RasterData = { data: new Uint8Array([0x80, 0x00]), widthBytes: 1, heightLines: 2 };
		await getPrinterDriver("f12").print(f12.transport, asymRaster, {
			density: 2,
			feedAfterPrint: false,
			leadMarginMm: 0,
			trailMarginMm: 0,
			continuous: true,
		});
		// 90 CW puts pixel at row 0 bit 6 (0x40); 180 flip moves it to last row (row 7) bit 1 (0x02)
		expect(f12.sent[2][7]).toBe(0x02);

		// P3200 triggers 1F 11 3C cut between copies
		const p3200 = createMockTransport("ble");
		await getPrinterDriver("p3200").print(p3200.transport, sampleRaster, {
			density: 2,
			copies: 3,
			feedAfterPrint: true,
			leadMarginMm: 0,
			trailMarginMm: 0,
			continuous: true,
		});
		const cuts = p3200.sent.filter(p => p.length === 3 && p[0] === 0x1f && p[1] === 0x11 && p[2] === 0x3c);
		expect(cuts).toHaveLength(2);

		// P1000 uses 1..15 density, 1B 64 02 per copy, and 3x 1B 64 02 at end
		const p1000 = createMockTransport("ble");
		await getPrinterDriver("p1000").print(p1000.transport, sampleRaster, {
			density: 12,
			copies: 2,
			feedAfterPrint: true,
			leadMarginMm: 0,
			trailMarginMm: 0,
			continuous: true,
		});
		expect(Array.from(p1000.sent[0])).toEqual([0x1f, 0x11, 0x02, 12]);
		const p1000Feeds = p1000.sent.filter(p => p.length === 3 && p[0] === 0x1b && p[1] === 0x64 && p[2] === 0x02);
		expect(p1000Feeds).toHaveLength(2 + 3);
	});

	it("sends Print Master M110, M120, M200/M220, and M221/M250/M260 MiniLZO protocols", async () => {
		// M110: 1F 11 02 [2,6,13], 1F 11 0A, 1B 40, GS v 0; no ESC N or 1F F0 footer
		const m110 = createMockTransport("ble");
		await getPrinterDriver("m110").print(m110.transport, sampleRaster, {
			density: 2, // Normal -> 6
			feedAfterPrint: true,
			leadMarginMm: 0,
			trailMarginMm: 4,
			continuous: false,
		});
		expect(Array.from(m110.sent[0])).toEqual([0x1f, 0x11, 0x02, 6]);
		expect(Array.from(m110.sent[1])).toEqual([0x1f, 0x11, 0x0a]);
		expect(Array.from(m110.sent[2])).toEqual(Array.from(ESCPOS_CMD.INIT));
		expect(Array.from(m110.sent[3])).toEqual(Array.from(ESCPOS_CMD.RASTER_HEADER(4, 8)));
		expect(m110.sent.some(p => p[0] === 0x1b && p[1] === 0x4e)).toBe(false);
		expect(m110.sent.some(p => p[0] === 0x1f && p[1] === 0xf0)).toBe(false);

		// M110 explicit black-mark (0x26) and transparent (0x4E) media tracking overrides
		const m110BlackMark = createMockTransport("ble");
		await getPrinterDriver("m110").print(m110BlackMark.transport, sampleRaster, {
			density: 2,
			feedAfterPrint: true,
			leadMarginMm: 0,
			trailMarginMm: 0,
			continuous: false,
			mediaTracking: "black-mark",
		});
		expect(Array.from(m110BlackMark.sent[1])).toEqual([0x1f, 0x11, 0x26]);

		const m110Transparent = createMockTransport("ble");
		await getPrinterDriver("m110").print(m110Transparent.transport, sampleRaster, {
			density: 2,
			feedAfterPrint: true,
			leadMarginMm: 0,
			trailMarginMm: 0,
			continuous: false,
			mediaTracking: "transparent",
		});
		expect(Array.from(m110Transparent.sent[1])).toEqual([0x1f, 0x11, 0x4e]);

		// M120: 1F 11 24 <48 - wB> when gap > 2, 1B 40, 1F 11 21 <copies>, GS v 0
		const m120 = createMockTransport("ble");
		await getPrinterDriver("m120").print(m120.transport, sampleRaster, {
			density: 3, // Dark -> 13
			copies: 3,
			feedAfterPrint: true,
			leadMarginMm: 0,
			trailMarginMm: 0,
			continuous: false,
		});
		expect(getPrinterDriver("m120").handlesCopies).toBe(true);
		expect(Array.from(m120.sent[0])).toEqual([0x1f, 0x11, 0x02, 13]);
		expect(Array.from(m120.sent[1])).toEqual([0x1f, 0x11, 0x0a]);
		expect(Array.from(m120.sent[2])).toEqual([0x1f, 0x11, 0x24, 44]); // 48 - 4
		expect(Array.from(m120.sent[3])).toEqual(Array.from(ESCPOS_CMD.INIT));
		expect(Array.from(m120.sent[4])).toEqual([0x1f, 0x11, 0x21, 3]);
		expect(Array.from(m120.sent[5])).toEqual(Array.from(ESCPOS_CMD.RASTER_HEADER(4, 8)));

		// M200 / M220: pads right and sends 1F 11 24 00 when gap <= 2
		const nearFullRaster: RasterData = { data: new Uint8Array(71 * 2).fill(0xff), widthBytes: 71, heightLines: 2 };
		const m200 = createMockTransport("ble");
		await getPrinterDriver("m200").print(m200.transport, nearFullRaster, {
			density: 1, // Light -> 2
			copies: 2,
			feedAfterPrint: true,
			leadMarginMm: 0,
			trailMarginMm: 0,
			continuous: true,
		});
		expect(Array.from(m200.sent[0])).toEqual([0x1f, 0x11, 0x02, 2]);
		expect(Array.from(m200.sent[1])).toEqual([0x1f, 0x11, 0x0b]);
		expect(Array.from(m200.sent[2])).toEqual([0x1f, 0x11, 0x24, 0]);
		expect(Array.from(m200.sent[3])).toEqual(Array.from(ESCPOS_CMD.INIT));
		expect(Array.from(m200.sent[4])).toEqual([0x1f, 0x11, 0x21, 2]);
		expect(Array.from(m200.sent[5])).toEqual(Array.from(ESCPOS_CMD.RASTER_HEADER(72, 2)));
		expect(m200.sent.some(p => p[0] === 0x1b && (p[1] === 0x37 || p[1] === 0x4a))).toBe(false);

		// M221 / M250 / M260: ESC/POS MiniLZO (1F 11 35 01 .. compressed .. 1F 11 35 00) + hardware copies
		const m221 = createMockTransport("ble");
		await getPrinterDriver("m221").print(m221.transport, sampleRaster, {
			density: 2,
			copies: 4,
			feedAfterPrint: true,
			leadMarginMm: 0,
			trailMarginMm: 0,
			continuous: false,
		});
		expect(getPrinterDriver("m221").handlesCopies).toBe(true);
		expect(Array.from(m221.sent[0])).toEqual([0x1f, 0x11, 0x02, 6]);
		expect(Array.from(m221.sent[1])).toEqual([0x1f, 0x11, 0x0a]);
		expect(Array.from(m221.sent[2])).toEqual(Array.from(ESCPOS_CMD.INIT));
		expect(Array.from(m221.sent[3])).toEqual([0x1f, 0x11, 0x35, 1]);
		expect(Array.from(m221.sent[4])).toEqual([0x1f, 0x11, 0x21, 4]);
		expect(Array.from(m221.sent[5])).toEqual(Array.from(ESCPOS_CMD.RASTER_HEADER(4, 8)));
		expect(Array.from(m221.sent[6])).toEqual(Array.from(encodeEscPosMiniLzo(sampleRaster.data)));
		expect(Array.from(m221.sent.at(-1)!)).toEqual([0x1f, 0x11, 0x35, 0]);

		// M221 over USB: sends uncompressed 1F 11 35 00 + raw raster + 1F F0 05 00 + 1F F0 03 00
		const m221Usb = createMockTransport("usb");
		await getPrinterDriver("m221").print(m221Usb.transport, sampleRaster, {
			density: 2,
			copies: 1,
			feedAfterPrint: true,
			leadMarginMm: 0,
			trailMarginMm: 0,
			continuous: false,
		});
		expect(Array.from(m221Usb.sent[2])).toEqual([0x1f, 0x11, 0x35, 0]);
		expect(Array.from(m221Usb.sent[3])).toEqual(Array.from(ESCPOS_CMD.INIT));
		expect(m221Usb.sent.some(p => p.length === 4 && p[2] === 0x35 && p[3] === 1)).toBe(false);
		expect(Array.from(m221Usb.sent.at(-2)!)).toEqual([0x1f, 0xf0, 0x05, 0x00]);
		expect(Array.from(m221Usb.sent.at(-1)!)).toEqual([0x1f, 0xf0, 0x03, 0x00]);

		// M420: sends 1F 11 35 00 before ESC @ and appends 1B 64 06 in continuous mode
		const m420 = createMockTransport("ble");
		await getPrinterDriver("m420").print(m420.transport, sampleRaster, {
			density: 2,
			feedAfterPrint: true,
			leadMarginMm: 0,
			trailMarginMm: 0,
			continuous: true,
		});
		expect(Array.from(m420.sent[2])).toEqual([0x1f, 0x11, 0x35, 0]);
		expect(Array.from(m420.sent[3])).toEqual(Array.from(ESCPOS_CMD.INIT));
		expect(Array.from(m420.sent.at(-1)!)).toEqual([0x1b, 0x64, 0x06]);

		// M420 over USB continuous: sends 1B 64 05 (not 0x06) before 1F F0 05/03
		const m420Usb = createMockTransport("usb", "M420");
		await getPrinterDriver("m420").print(m420Usb.transport, sampleRaster, {
			density: 2,
			feedAfterPrint: true,
			leadMarginMm: 0,
			trailMarginMm: 0,
			continuous: true,
		});
		expect(Array.from(m420Usb.sent.at(-3)!)).toEqual([0x1b, 0x64, 0x05]);
		expect(Array.from(m420Usb.sent.at(-2)!)).toEqual([0x1f, 0xf0, 0x05, 0x00]);
		expect(Array.from(m420Usb.sent.at(-1)!)).toEqual([0x1f, 0xf0, 0x03, 0x00]);

		// M108 over USB continuous: sends 1F 11 11 preamble and 0A 0A 0A before 1F F0 03 00
		const m108Usb = createMockTransport("usb", "M108");
		await getPrinterDriver("m110").print(m108Usb.transport, sampleRaster, {
			density: 2,
			feedAfterPrint: true,
			leadMarginMm: 0,
			trailMarginMm: 0,
			continuous: true,
		});
		expect(m108Usb.sent.some(p => p.length === 3 && p[0] === 0x1f && p[1] === 0x11 && p[2] === 0x11)).toBe(true);
		expect(Array.from(m108Usb.sent.at(-2)!)).toEqual([0x0a, 0x0a, 0x0a]);
		expect(Array.from(m108Usb.sent.at(-1)!)).toEqual([0x1f, 0xf0, 0x03, 0x00]);

		// E600S: per-copy MiniLZO + 00 00 00 1F F0 05 00 page footer + 00 00 00 1F F0 03 00 job footer
		const e600 = createMockTransport("ble");
		await getPrinterDriver("e600s").print(e600.transport, sampleRaster, {
			density: 10,
			copies: 2,
			feedAfterPrint: true,
			leadMarginMm: 0,
			trailMarginMm: 0,
			continuous: false,
		});
		expect(Array.from(e600.sent[0])).toEqual([0x1f, 0x11, 0x02, 10]);
		expect(e600.sent.filter(p => p.length === 7 && p[5] === 0x05)).toHaveLength(2);
		expect(Array.from(e600.sent.at(-1)!)).toEqual([0x00, 0x00, 0x00, 0x1f, 0xf0, 0x03, 0x00]);
	});

	it("sends Phomemo 4.3.3 pocket protocols for M02, T02, M02S/Pro, M03, and MiniLZO M04S", async () => {
		// M02: 1B 40, paired density+heat, 1F 11 0B, 1F 11 35 00, GS v 0, 18x 1B 64 02; no 10 FF FE 01 or ESC 7/J
		const m02 = createMockTransport("ble");
		await getPrinterDriver("m02").print(m02.transport, sampleRaster, {
			density: 4, // Extra Dark -> [0x04, 0x96]
			copies: 2,
			feedAfterPrint: true,
			leadMarginMm: 0,
			trailMarginMm: 0,
			continuous: true,
		});
		expect(Array.from(m02.sent[0])).toEqual(Array.from(ESCPOS_CMD.INIT));
		expect(Array.from(m02.sent[1])).toEqual(Array.from(PHOMEMO_CMD.DENSITY(0x04)));
		expect(Array.from(m02.sent[2])).toEqual(Array.from(POCKET_CMD.HEAT(0x96)));
		expect(Array.from(m02.sent[3])).toEqual([0x1f, 0x11, 0x0b]);
		expect(Array.from(m02.sent[4])).toEqual([0x1f, 0x11, 0x35, 0x00]);
		expect(m02.sent.some(p => p[0] === 0x10 && p[1] === 0xff)).toBe(false);
		expect(m02.sent.some(p => p[0] === 0x1b && (p[1] === 0x37 || p[1] === 0x4a))).toBe(false);
		const m02Feeds = m02.sent.filter(p => p.length === 3 && p[0] === 0x1b && p[1] === 0x64 && p[2] === 0x02);
		expect(m02Feeds).toHaveLength(1 + 18); // 1 between copies + 18 trailing

		// T02: uses 11 trailing 1B 64 02 feeds
		const t02 = createMockTransport("ble");
		await getPrinterDriver("t02").print(t02.transport, sampleRaster, {
			density: 2,
			feedAfterPrint: true,
			leadMarginMm: 0,
			trailMarginMm: 0,
			continuous: true,
		});
		expect(t02.sent.filter(p => p.length === 3 && p[0] === 0x1b && p[1] === 0x64 && p[2] === 0x02)).toHaveLength(11);

		// M04S: enables ESC/POS MiniLZO (1F 11 35 01) + 16 trailing 1B 64 02 feeds
		const m04 = createMockTransport("ble");
		await getPrinterDriver("m04s").print(m04.transport, sampleRaster, {
			density: 3, // Dark -> [0x04, 0x64]
			feedAfterPrint: true,
			leadMarginMm: 0,
			trailMarginMm: 0,
			continuous: true,
		});
		expect(Array.from(m04.sent[0])).toEqual(Array.from(ESCPOS_CMD.INIT));
		expect(Array.from(m04.sent[1])).toEqual(Array.from(PHOMEMO_CMD.DENSITY(0x04)));
		expect(Array.from(m04.sent[2])).toEqual(Array.from(POCKET_CMD.HEAT(0x64)));
		expect(Array.from(m04.sent[3])).toEqual([0x1f, 0x11, 0x0b]);
		expect(Array.from(m04.sent[4])).toEqual([0x1f, 0x11, 0x35, 0x01]);
		expect(Array.from(m04.sent[5])).toEqual(Array.from(ESCPOS_CMD.RASTER_HEADER(4, 8)));
		expect(Array.from(m04.sent[6])).toEqual(Array.from(encodeEscPosMiniLzo(sampleRaster.data)));
		expect(m04.sent.filter(p => p.length === 3 && p[0] === 0x1b && p[1] === 0x64 && p[2] === 0x02)).toHaveLength(16);

		// Portable A4 sheet mode (S821): black mark 1F 11 26 + 1B 4E 17 paper size + MiniLZO, no continuous feed
		const s821 = createMockTransport("ble");
		await getPrinterDriver("s821").print(s821.transport, sampleRaster, {
			density: 2,
			feedAfterPrint: true,
			leadMarginMm: 0,
			trailMarginMm: 0,
			continuous: false,
			labelWidthMm: 216,
			labelHeightMm: 279,
		});
		expect(Array.from(s821.sent[3])).toEqual([0x1f, 0x11, 0x26]);
		expect(Array.from(s821.sent[4])).toEqual([0x1b, 0x4e, 0x17, 0x04]); // Letter
		expect(Array.from(s821.sent[5])).toEqual([0x1f, 0x11, 0x35, 0x01]);
		expect(s821.sent.some(p => p[0] === 0x1b && p[1] === 0x64)).toBe(false);

		// S821 A5 portrait sheet: rotates -90 deg CCW and sends paper code 1B 4E 17 01
		const s821A5 = createMockTransport("ble");
		const asymA5: RasterData = { data: new Uint8Array([0x80, 0x00]), widthBytes: 1, heightLines: 2 };
		await getPrinterDriver("s821").print(s821A5.transport, asymA5, {
			density: 2,
			feedAfterPrint: true,
			leadMarginMm: 0,
			trailMarginMm: 0,
			continuous: false,
			labelWidthMm: 148,
			labelHeightMm: 210,
		});
		expect(Array.from(s821A5.sent[4])).toEqual([0x1b, 0x4e, 0x17, 0x01]);
		// 8x2 rotated 90 deg CCW -> 2x8 (widthBytes=1, heightLines=8)
		expect(Array.from(s821A5.sent[6])).toEqual(Array.from(ESCPOS_CMD.RASTER_HEADER(1, 8)));

		// TP81 A4 sheet pads bottom to exact 2320 physical dots
		const tp81A4 = createMockTransport("usb");
		await getPrinterDriver("tp81").print(tp81A4.transport, sampleRaster, {
			density: 2,
			feedAfterPrint: true,
			leadMarginMm: 0,
			trailMarginMm: 0,
			continuous: false,
			labelWidthMm: 210,
			labelHeightMm: 297,
		});
		const tp81Hdr = tp81A4.sent.find(p => p.length === 8 && p[0] === 0x1d && p[1] === 0x76)!;
		expect(tp81Hdr[6] | (tp81Hdr[7] << 8)).toBe(2320);

		// Portable A4 roll+sheet mode (M832): sends 1F 11 3C 02 for wide roll and 17 trailing feeds
		const m832Roll = createMockTransport("ble");
		await getPrinterDriver("m832").print(m832Roll.transport, sampleRaster, {
			density: 2,
			feedAfterPrint: true,
			leadMarginMm: 0,
			trailMarginMm: 0,
			continuous: true,
			labelWidthMm: 210,
			labelHeightMm: 100,
		});
		expect(m832Roll.sent.some(p => p.length === 4 && p[2] === 0x3c && p[3] === 0x02)).toBe(true);
		expect(m832Roll.sent.filter(p => p.length === 3 && p[0] === 0x1b && p[1] === 0x64 && p[2] === 0x02)).toHaveLength(
			17,
		);
	});

	it("sends Labelife TSPL Mode 3/4 over BLE and uncompressed Mode 1 over USB", async () => {
		const inverted = new Uint8Array(sampleRaster.data.length).fill(0x55);

		// PM-241 over BLE: Mode 3 whole-image MiniLZO, REFERENCE 0,0, OFFSET 0 mm, PRINT 1,<copies>, no END
		const pm241 = createMockTransport("ble");
		await getPrinterDriver("pm241").print(pm241.transport, sampleRaster, {
			density: 8,
			copies: 3,
			feedAfterPrint: true,
			leadMarginMm: 0,
			trailMarginMm: 0,
			continuous: false,
			labelWidthMm: 102,
			labelHeightMm: 152,
		});
		expect(getPrinterDriver("pm241").handlesCopies).toBe(true);
		const pm241Expected = encodeTsplMode3MiniLzo(inverted);
		const pm241Text = pm241.sent.map(p => new TextDecoder().decode(p));
		expect(pm241Text[0]).toBe("\r\n");
		expect(pm241Text).toContain("DENSITY 15\r\n");
		expect(pm241Text).toContain("SPEED 4\r\n");
		expect(pm241Text).toContain("REFERENCE 0,0\r\n");
		expect(pm241Text).toContain("OFFSET 0 mm\r\n");
		expect(pm241Text).toContain("SIZE 102 mm,152 mm\r\n");
		expect(pm241Text).toContain("GAP 3.00 mm,0.00 mm\r\n");
		expect(pm241Text).toContain(`BITMAP 0,0,4,8,3,${pm241Expected.length},`);
		expect(pm241Text.at(-1)).toBe("PRINT 1,3\r\n");
		expect(pm241Text).not.toContain("END\r\n");
		const pm241BitmapIdx = pm241Text.findIndex(t => t.startsWith("BITMAP "));
		expect(Array.from(pm241.sent[pm241BitmapIdx + 1])).toEqual(Array.from(pm241Expected));
		expect(getPrinterDriver("pm241")).not.toHaveProperty("printDensityTest");

		// PM-241 and D520 over USB: uncompressed Mode 1 inverted bitmap
		const pm241Usb = createMockTransport("usb");
		await getPrinterDriver("pm241").print(pm241Usb.transport, sampleRaster, {
			density: 8,
			copies: 1,
			feedAfterPrint: true,
			leadMarginMm: 0,
			trailMarginMm: 0,
			continuous: false,
			labelWidthMm: 102,
			labelHeightMm: 152,
		});
		const pm241UsbText = pm241Usb.sent.map(p => new TextDecoder().decode(p));
		const usbBitmapIdx = pm241UsbText.findIndex(t => t.startsWith("BITMAP "));
		expect(pm241UsbText[usbBitmapIdx]).toBe("BITMAP 0,0,4,8,1,");
		expect(Array.from(pm241Usb.sent[usbBitmapIdx + 1])).toEqual(Array.from(inverted));

		const d520Usb = createMockTransport("usb");
		await getPrinterDriver("d520").print(d520Usb.transport, sampleRaster, {
			density: 6,
			copies: 1,
			feedAfterPrint: true,
			leadMarginMm: 0,
			trailMarginMm: 0,
			continuous: false,
			labelWidthMm: 50,
			labelHeightMm: 50,
		});
		expect(d520Usb.sent.map(p => new TextDecoder().decode(p))).toContain("BITMAP 0,0,4,8,1,");

		// PM-241 upgrades to Mode 4 chunked MiniLZO when SSSGETBMAPMODE reported 4
		const pm241Mode4 = createMockTransport("ble");
		pm241Mode4.transport.getPrinterInfo = () => ({
			battery: null,
			paper: null,
			firmware: null,
			serial: null,
			cover: null,
			overheat: null,
			bitmapMode: 4,
		});
		await getPrinterDriver("pm241").print(pm241Mode4.transport, sampleRaster, {
			density: 6,
			copies: 1,
			feedAfterPrint: true,
			leadMarginMm: 0,
			trailMarginMm: 0,
			continuous: false,
			labelWidthMm: 102,
			labelHeightMm: 152,
		});
		const pm241Mode4Text = pm241Mode4.sent.map(p => new TextDecoder().decode(p));
		const mode4Idx = pm241Mode4Text.findIndex(t => t.startsWith("BITMAP "));
		expect(pm241Mode4Text[mode4Idx]).toBe("BITMAP 0,0,4,8,4,");
		expect(Array.from(pm241Mode4.sent[mode4Idx + 1])).toEqual(Array.from(encodeTsplMode4MiniLzo(inverted)));

		// D520: forces Mode 4 chunked MiniLZO, GAP 3.00 mm,0.00 mm, OFFSET 0 mm, PRINT 1,<copies>, omits END
		const d520 = createMockTransport("ble");
		await getPrinterDriver("d520").print(d520.transport, sampleRaster, {
			density: 6,
			copies: 2,
			feedAfterPrint: true,
			leadMarginMm: 0,
			trailMarginMm: 0,
			continuous: false,
			labelWidthMm: 50,
			labelHeightMm: 50,
		});
		const d520Text = d520.sent.map(p => new TextDecoder().decode(p));
		expect(d520Text).toContain("GAP 3.00 mm,0.00 mm\r\n");
		expect(d520Text).toContain("OFFSET 0 mm\r\n");
		expect(d520Text).toContain("DIRECTION 0,0\r\n");
		expect(d520Text).toContain("BITMAP 0,0,4,8,4,");
		expect(d520Text.at(-1)).toBe("PRINT 1,2\r\n");
		expect(d520Text).not.toContain("END\r\n");

		// Round 50x50mm label on 4-inch TSPL: applies sensorOffset=8mm GAP compensation (25 - sqrt(625 - 64) = 1.31mm)
		const pm241Round = createMockTransport("usb");
		await getPrinterDriver("pm241").print(pm241Round.transport, sampleRaster, {
			density: 6,
			copies: 1,
			feedAfterPrint: true,
			leadMarginMm: 0,
			trailMarginMm: 0,
			continuous: false,
			labelWidthMm: 50,
			labelHeightMm: 50,
			labelShape: "round",
		});
		expect(pm241Round.sent.map(p => new TextDecoder().decode(p))).toContain("GAP 3.00 mm,1.31 mm\r\n");

		// TSPL black-mark emits BLINE and continuous emits GAP 0.00 mm,0.00 mm
		const pm241Bline = createMockTransport("usb");
		await getPrinterDriver("pm241").print(pm241Bline.transport, sampleRaster, {
			density: 6,
			copies: 1,
			feedAfterPrint: true,
			leadMarginMm: 0,
			trailMarginMm: 0,
			continuous: false,
			mediaTracking: "black-mark",
			labelWidthMm: 102,
			labelHeightMm: 152,
		});
		expect(pm241Bline.sent.map(p => new TextDecoder().decode(p))).toContain("BLINE 3.00 mm,0.00 mm\r\n");

		const pm241Cont = createMockTransport("usb");
		await getPrinterDriver("pm241").print(pm241Cont.transport, sampleRaster, {
			density: 6,
			copies: 1,
			feedAfterPrint: true,
			leadMarginMm: 0,
			trailMarginMm: 0,
			continuous: false,
			mediaTracking: "continuous",
			labelWidthMm: 102,
			labelHeightMm: 152,
		});
		expect(pm241Cont.sent.map(p => new TextDecoder().decode(p))).toContain("GAP 0.00 mm,0.00 mm\r\n");

		// QF368B over USB: prepends 1F 1B 1F FC preamble before TSPL commands
		const qf368bUsb = createMockTransport("usb", "QF368B");
		await getPrinterDriver("qf238b").print(qf368bUsb.transport, sampleRaster, {
			density: 6,
			copies: 1,
			feedAfterPrint: true,
			leadMarginMm: 0,
			trailMarginMm: 0,
			continuous: false,
			labelWidthMm: 76,
			labelHeightMm: 51,
		});
		expect(Array.from(qf368bUsb.sent[0])).toEqual([0x1f, 0x1b, 0x1f, 0xfc]);

		// B246D uses x=4 bitmap offset in Mode 3 and \n\r after PRINT
		const b246d = createMockTransport("ble");
		await getPrinterDriver("b246d").print(b246d.transport, sampleRaster, {
			density: 6,
			copies: 1,
			feedAfterPrint: true,
			leadMarginMm: 0,
			trailMarginMm: 0,
			continuous: false,
			labelWidthMm: 102,
			labelHeightMm: 152,
		});
		const b246dText = b246d.sent.map(p => new TextDecoder().decode(p));
		expect(b246dText.some(t => t.startsWith("BITMAP 4,0,4,8,3,"))).toBe(true);
		expect(b246dText.at(-1)).toBe("PRINT 1,1\n\r");

		// M20 Pro uses Mode 1 uncompressed inverted bitmap and [2, 6, 13] density
		const m20Pro = createMockTransport("ble");
		await getPrinterDriver("m20-pro").print(m20Pro.transport, sampleRaster, {
			density: 3, // Dark -> 13
			copies: 1,
			feedAfterPrint: true,
			leadMarginMm: 0,
			trailMarginMm: 0,
			continuous: false,
			labelWidthMm: 40,
			labelHeightMm: 30,
		});
		const m20ProText = m20Pro.sent.map(p => new TextDecoder().decode(p));
		expect(m20ProText).toContain("DENSITY 13\r\n");
		expect(m20ProText).toContain("BITMAP 0,0,4,8,1,");

		// KT320 wide-format Labelife ESC/POS: 1F 11 02 + 1F 11 35 01 + MiniLZO + 00 00 00 1F F0 05 00
		const kt320 = createMockTransport("ble");
		await getPrinterDriver("kt320").print(kt320.transport, sampleRaster, {
			density: 10,
			copies: 2,
			feedAfterPrint: true,
			leadMarginMm: 0,
			trailMarginMm: 0,
			continuous: false,
		});
		expect(Array.from(kt320.sent[0])).toEqual([0x1f, 0x11, 0x02, 10]);
		expect(Array.from(kt320.sent[2])).toEqual([0x1f, 0x11, 0x21, 2]);
		expect(Array.from(kt320.sent[3])).toEqual([0x1f, 0x11, 0x35, 0x01]);
		expect(Array.from(kt320.sent.at(-1)!)).toEqual([0x00, 0x00, 0x00, 0x1f, 0xf0, 0x05, 0x00]);

		// M660 Protocol Family 5: 1B 4E 04 + 1F 11 40 + 1F 11 21 + 1F 11 35 00 + raster + 1F F0 03 00
		const m660 = createMockTransport("ble");
		await getPrinterDriver("m660").print(m660.transport, sampleRaster, {
			density: 7,
			copies: 2,
			feedAfterPrint: true,
			leadMarginMm: 0,
			trailMarginMm: 0,
			continuous: false,
		});
		expect(Array.from(m660.sent[0])).toEqual([0x1b, 0x4e, 0x04, 7]);
		expect(Array.from(m660.sent[1])).toEqual([0x1f, 0x11, 0x40]);
		expect(Array.from(m660.sent[2])).toEqual([0x1f, 0x11, 0x21, 2]);
		expect(Array.from(m660.sent[3])).toEqual([0x1f, 0x11, 0x35, 0x00]);
		expect(Array.from(m660.sent.at(-1)!)).toEqual([0x1f, 0xf0, 0x03, 0x00]);
	});

	it("sends protocol-native density test sequences for D-series, M110/M221, and M04S", async () => {
		const m110 = createMockTransport("ble");
		await getPrinterDriver("m110").printDensityTest!(m110.transport);
		const m110Densities = m110.sent
			.filter(p => p.length === 4 && p[0] === 0x1f && p[1] === 0x11 && p[2] === 0x02)
			.map(p => p[3]);
		expect(m110Densities).toEqual([2, 6, 13]);
		expect(m110.sent.some(p => p[0] === 0x1f && p[1] === 0xf0)).toBe(false);

		const m221 = createMockTransport("ble");
		await getPrinterDriver("m221").printDensityTest!(m221.transport);
		expect(m221.sent.some(p => p.length === 4 && p[0] === 0x1f && p[1] === 0x11 && p[2] === 0x35 && p[3] === 1)).toBe(
			true,
		);
		expect(Array.from(m221.sent.at(-1)!)).toEqual([0x1f, 0x11, 0x35, 0]);

		const dSeries = createMockTransport("ble");
		await getPrinterDriver("d-series").printDensityTest!(dSeries.transport);
		const dDensities = dSeries.sent
			.filter(p => p.length === 4 && p[0] === 0x1f && p[1] === 0x11 && p[2] === 0x02)
			.map(p => p[3]);
		expect(dDensities).toEqual([1, 2, 4]);
		expect(Array.from(dSeries.sent.at(-1)!)).toEqual(Array.from(PHOMEMO_CMD.FEED_LINES(0x17)));

		const m04 = createMockTransport("ble");
		await getPrinterDriver("m04s").printDensityTest!(m04.transport);
		const m04Pairs = m04.sent
			.filter(p => p.length === 4 && p[0] === 0x1f && p[1] === 0x11 && (p[2] === 0x02 || p[2] === 0x37))
			.map(p => p[3]);
		expect(m04Pairs).toEqual([0x01, 0x64, 0x02, 0x64, 0x04, 0x64, 0x04, 0x96]);
		expect(Array.from(m04.sent.at(-1)!)).toEqual(Array.from(POCKET_CMD.FEED_STEP));
	});

	it("emits print speed and calibration offsets on ESC/POS and TSPL printers and shifts rasters cleanly", async () => {
		// shiftRaster: 1-byte x 3-row raster with a single pixel at (1, 1) -> 0x40
		const base: RasterData = { data: new Uint8Array([0x00, 0x40, 0x00]), widthBytes: 1, heightLines: 3 };
		expect(shiftRaster(base, 0, 0)).toBe(base);
		expect(Array.from(shiftRaster(base, 2, 1).data)).toEqual([0x00, 0x00, 0x10]);
		expect(Array.from(shiftRaster(base, -1, -1).data)).toEqual([0x80, 0x00, 0x00]);
		expect(Array.from(shiftRaster(base, -2, 0).data)).toEqual([0x00, 0x00, 0x00]);

		// M110 BLE speed (1F 11 23) vs USB speed (1B 4E 0D)
		const m110Ble = createMockTransport("ble");
		await getPrinterDriver("m110").print(m110Ble.transport, sampleRaster, {
			density: 2,
			printSpeed: 4,
			feedAfterPrint: true,
			leadMarginMm: 0,
			trailMarginMm: 0,
			continuous: false,
		});
		expect(
			m110Ble.sent.some(p => p.length === 4 && p[0] === 0x1f && p[1] === 0x11 && p[2] === 0x23 && p[3] === 4),
		).toBe(true);

		const m110Usb = createMockTransport("usb", "M110");
		await getPrinterDriver("m110").print(m110Usb.transport, sampleRaster, {
			density: 2,
			printSpeed: 3,
			feedAfterPrint: true,
			leadMarginMm: 0,
			trailMarginMm: 0,
			continuous: false,
		});
		expect(
			m110Usb.sent.some(p => p.length === 4 && p[0] === 0x1b && p[1] === 0x4e && p[2] === 0x0d && p[3] === 3),
		).toBe(true);

		// KT320 BLE speed
		const kt320 = createMockTransport("ble");
		await getPrinterDriver("kt320").print(kt320.transport, sampleRaster, {
			density: 8,
			printSpeed: 5,
			feedAfterPrint: true,
			leadMarginMm: 0,
			trailMarginMm: 0,
			continuous: false,
		});
		expect(kt320.sent.some(p => p.length === 4 && p[0] === 0x1f && p[1] === 0x11 && p[2] === 0x23 && p[3] === 5)).toBe(
			true,
		);

		// TSPL SPEED, REFERENCE (dots from mm), and OFFSET (mm)
		const tspl = createMockTransport("usb", "PM-241-BT");
		await getPrinterDriver("pm241").print(tspl.transport, sampleRaster, {
			density: 6,
			printSpeed: 7,
			offsetXMm: 2, // round(2 * 203/25.4) = 16 dots
			offsetYMm: -1, // round(-1 * 203/25.4) = -8 dots
			feedOffsetMm: 1.5,
			feedAfterPrint: true,
			leadMarginMm: 0,
			trailMarginMm: 0,
			continuous: false,
			labelWidthMm: 100,
			labelHeightMm: 150,
		});
		const tsplText = tspl.sent.map(p => new TextDecoder().decode(p));
		expect(tsplText).toContain("SPEED 7\r\n");
		expect(tsplText).toContain("REFERENCE 16,-8\r\n");
		expect(tsplText).toContain("OFFSET 1.5 mm\r\n");
	});

	it("emits model-specific hardware commands (laminated cutter, TSPL ribbon/after-print, A4 anti-crease/sensor)", async () => {
		// D480BT cutter / half-cut / chain print
		const d480 = createMockTransport("ble");
		await getPrinterDriver("d480bt").print(d480.transport, sampleRaster, {
			density: 2,
			feedAfterPrint: true,
			leadMarginMm: 0,
			trailMarginMm: 0,
			continuous: true,
			autoCut: false,
			halfCut: true,
			chainPrint: true,
		});
		expect(d480.sent.some(p => p.length === 3 && p[0] === 0x1f && p[1] === 0x11 && p[2] === 0xa3)).toBe(true);
		expect(d480.sent.some(p => p.length === 3 && p[0] === 0x1f && p[1] === 0x11 && p[2] === 0xa1)).toBe(true);
		expect(d480.sent.some(p => p.length === 3 && p[0] === 0x1f && p[1] === 0x11 && p[2] === 0xa2)).toBe(true);

		// T200 TSPL ribbon & after-print modes
		const t200 = createMockTransport("usb", "T200");
		await getPrinterDriver("t200").print(t200.transport, sampleRaster, {
			density: 6,
			feedAfterPrint: true,
			leadMarginMm: 0,
			trailMarginMm: 0,
			continuous: false,
			labelWidthMm: 100,
			labelHeightMm: 150,
			tsplPrintMethod: "transfer",
			tsplAfterPrint: "cut",
		});
		const t200Text = t200.sent.map(p => new TextDecoder().decode(p));
		expect(t200Text).toContain("SET RIBBON ON\r\n");
		expect(t200Text).toContain("SET CUTTER 1\r\n");

		const t200Peel = createMockTransport("usb", "T200");
		await getPrinterDriver("t200").print(t200Peel.transport, sampleRaster, {
			density: 6,
			feedAfterPrint: true,
			leadMarginMm: 0,
			trailMarginMm: 0,
			continuous: false,
			labelWidthMm: 100,
			labelHeightMm: 150,
			tsplPrintMethod: "thermal",
			tsplAfterPrint: "peel",
		});
		const t200PeelText = t200Peel.sent.map(p => new TextDecoder().decode(p));
		expect(t200PeelText).toContain("SET RIBBON OFF\r\n");
		expect(t200PeelText).toContain("SET PEEL ON\r\n");

		// TP81 anti-crease & paper sensor disable
		const tp81 = createMockTransport("ble");
		await getPrinterDriver("tp81").print(tp81.transport, sampleRaster, {
			density: 2,
			feedAfterPrint: false,
			leadMarginMm: 0,
			trailMarginMm: 0,
			continuous: false,
			antiCrease: "high",
			paperSensorEnabled: false,
		});
		expect(
			tp81.sent.some(p => p.length === 4 && p[0] === 0x1f && p[1] === 0x11 && p[2] === 0x88 && p[3] === 0x02),
		).toBe(true);
		expect(
			tp81.sent.some(p => p.length === 4 && p[0] === 0x1f && p[1] === 0x11 && p[2] === 0x75 && p[3] === 0x01),
		).toBe(true);

		// Multi-copy sheet-fed A4 waits for next sheet between copies and reports progress callbacks
		const sheetStates: [number, number][] = [];
		const m08f = createMockTransport("ble");
		m08f.transport.waitForNextSheet = async () => "ready";
		await getPrinterDriver("m08f").print(m08f.transport, sampleRaster, {
			density: 2,
			copies: 2,
			feedAfterPrint: false,
			leadMarginMm: 0,
			trailMarginMm: 0,
			continuous: false,
			onWaitingForSheet: (nextCopy, total) => sheetStates.push([nextCopy, total]),
		});
		expect(sheetStates).toEqual([
			[2, 2],
			[0, 2],
		]);

		// Cancelled sheet wait aborts multi-copy job cleanly
		const m08fCancel = createMockTransport("ble");
		m08fCancel.transport.waitForNextSheet = async () => "cancelled";
		await expect(
			getPrinterDriver("m08f").print(m08fCancel.transport, sampleRaster, {
				density: 2,
				copies: 2,
				feedAfterPrint: false,
				leadMarginMm: 0,
				trailMarginMm: 0,
				continuous: false,
			}),
		).rejects.toThrow(/cancelled while waiting for next sheet/i);
	});
});
