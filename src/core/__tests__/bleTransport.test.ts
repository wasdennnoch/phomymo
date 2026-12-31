import { afterEach, describe, expect, it, vi } from "vitest";
import {
	getBlockingPrinterFault,
	getPrinterAlertLevel,
	parseBinaryNotifications,
	parseTsplNotificationLine,
	parseTsplPrintState,
} from "../printers/bleNotifications";
import { BleTransport } from "../printers/bleTransport";
import { sendChunked } from "../printers/protocolUtils";

interface FakeCharacteristic extends EventTarget {
	value?: DataView;
	properties: { write: boolean; writeWithoutResponse: boolean };
	writeValue: ReturnType<typeof vi.fn>;
	writeValueWithoutResponse: ReturnType<typeof vi.fn>;
	startNotifications: ReturnType<typeof vi.fn>;
	stopNotifications: ReturnType<typeof vi.fn>;
	emit(bytes: Uint8Array, padPrefix?: number): void;
}

function createFakeCharacteristic(props = { write: true, writeWithoutResponse: true }): FakeCharacteristic {
	const target = new EventTarget() as FakeCharacteristic;
	target.properties = props;
	target.writeValue = vi.fn().mockResolvedValue(undefined);
	target.writeValueWithoutResponse = vi.fn().mockResolvedValue(undefined);
	target.startNotifications = vi.fn().mockResolvedValue(target);
	target.stopNotifications = vi.fn().mockResolvedValue(target);
	target.emit = (bytes: Uint8Array, padPrefix = 0) => {
		const backing = new Uint8Array(padPrefix + bytes.length + 4);
		backing.set(bytes, padPrefix);
		target.value = new DataView(backing.buffer, padPrefix, bytes.length);
		target.dispatchEvent(new Event("characteristicvaluechanged"));
	};
	return target;
}

function installFakeBluetooth(options: {
	deviceName?: string;
	writeChar?: FakeCharacteristic;
	notifyChar?: FakeCharacteristic;
	flowChar?: FakeCharacteristic | null;
}) {
	const writeChar = options.writeChar ?? createFakeCharacteristic();
	const notifyChar = options.notifyChar ?? createFakeCharacteristic({ write: false, writeWithoutResponse: false });
	const device = new EventTarget() as EventTarget & {
		name?: string;
		gatt: {
			connected: boolean;
			connect: ReturnType<typeof vi.fn>;
			disconnect: ReturnType<typeof vi.fn>;
		};
	};
	device.name = options.deviceName ?? "P12-TEST";

	const service = {
		getCharacteristic: vi.fn().mockImplementation(async (uuid: number | string) => {
			if (uuid === 0xff02) return writeChar;
			if (uuid === 0xff03) return notifyChar;
			if (uuid === 0xff01 && options.flowChar) return options.flowChar;
			throw new Error(`Characteristic ${String(uuid)} not found`);
		}),
	};

	const server = {
		getPrimaryService: vi.fn().mockResolvedValue(service),
	};

	device.gatt = {
		connected: false,
		connect: vi.fn().mockImplementation(async () => {
			device.gatt.connected = true;
			return server;
		}),
		disconnect: vi.fn().mockImplementation(() => {
			device.gatt.connected = false;
		}),
	};

	const requestDevice = vi.fn().mockResolvedValue(device);
	Object.defineProperty(navigator, "bluetooth", {
		configurable: true,
		value: { requestDevice },
	});

	return { device, service, writeChar, notifyChar, requestDevice };
}

describe("parseBinaryNotifications", () => {
	it.each([
		{ name: "cover closed (0x98)", bytes: [0x1a, 0x05, 0x98], expected: [{ field: "cover", value: "closed" }] },
		{ name: "cover open (0x99)", bytes: [0x1a, 0x05, 0x99], expected: [{ field: "cover", value: "open" }] },
		{ name: "cover unknown", bytes: [0x1a, 0x05, 0x00], expected: [{ field: "cover", value: "unknown" }] },
		{ name: "paper out (0x88)", bytes: [0x1a, 0x06, 0x88], expected: [{ field: "paper", value: "out" }] },
		{ name: "paper ok (0x89)", bytes: [0x1a, 0x06, 0x89], expected: [{ field: "paper", value: "ok" }] },
		{ name: "temperature normal (0xA8)", bytes: [0x1a, 0x03, 0xa8], expected: [{ field: "overheat", value: false }] },
		{ name: "temperature overheat (0xA9)", bytes: [0x1a, 0x03, 0xa9], expected: [{ field: "overheat", value: true }] },
		{ name: "battery normal percentage", bytes: [0x1a, 0x04, 85], expected: [{ field: "battery", value: 85 }] },
		{ name: "battery 10% warning (0xA1)", bytes: [0x1a, 0x04, 0xa1], expected: [{ field: "battery", value: 10 }] },
		{ name: "battery 5% warning (0xA2)", bytes: [0x1a, 0x04, 0xa2], expected: [{ field: "battery", value: 5 }] },
		{ name: "battery 3% warning (0xA3)", bytes: [0x1a, 0x04, 0xa3], expected: [{ field: "battery", value: 3 }] },
		{ name: "battery error alert (0xA4)", bytes: [0x1a, 0x04, 0xa4], expected: [{ field: "battery", value: -1 }] },
		{ name: "ribbon error (0x01)", bytes: [0x1a, 0x20, 0x01], expected: [{ field: "ribbonError", value: true }] },
		{ name: "ribbon error (0x03)", bytes: [0x1a, 0x20, 0x03], expected: [{ field: "ribbonError", value: true }] },
		{ name: "ribbon ok (0x00)", bytes: [0x1a, 0x20, 0x00], expected: [{ field: "ribbonError", value: false }] },
		{ name: "charging active (0x02)", bytes: [0x1a, 0x35, 0x02], expected: [{ field: "charging", value: true }] },
		{ name: "charging idle (0x00)", bytes: [0x1a, 0x35, 0x00], expected: [{ field: "charging", value: false }] },
		{
			name: "capabilities bitmask (grayscale + no-print-while-charging)",
			bytes: [0x1a, 0x3b, 0x04, 0x02, 0x00, 0x00],
			expected: [
				{ field: "supportsGrayscale", value: true },
				{ field: "noPrintWhileCharging", value: true },
			],
		},
	])("parses single frame: $name", ({ bytes, expected }) => {
		expect(parseBinaryNotifications(new Uint8Array(bytes))).toEqual(expected);
	});

	it("parses coalesced multi-frame packets with fixed firmware (3B) and serial (15B) lengths", () => {
		const serialBytes = Array.from("Q113A0123456789").map(c => c.charCodeAt(0));
		const packet = new Uint8Array([
			0x1a,
			0x3b,
			0x00,
			0x01,
			0x02,
			0x00, // 6-byte capabilities frame
			0x1a,
			0x07,
			1,
			2,
			3, // 3-byte firmware: 1.2.3
			0x1a,
			0x05,
			0x98, // cover closed
			0x1a,
			0x08,
			...serialBytes, // 15-byte serial
			0x1a,
			0x0f,
			0x0c, // print complete (skipped)
			0x1a,
			0x03,
			0xa9, // overheat true
			0x1a,
			0x04,
			72, // battery 72%
		]);

		expect(parseBinaryNotifications(packet)).toEqual([
			{ field: "supportsGrayscale", value: false },
			{ field: "noPrintWhileCharging", value: false },
			{ field: "firmware", value: "1.2.3" },
			{ field: "cover", value: "closed" },
			{ field: "serial", value: "Q113A0123456789" },
			{ field: "overheat", value: true },
			{ field: "battery", value: 72 },
		]);
	});

	it("handles 7-byte Phomemo capabilities frames and strips non-ASCII bytes from serials", () => {
		const serialBytes = [...Array.from("Q037123456789").map(c => c.charCodeAt(0)), 0x00, 0xff];
		const packet = new Uint8Array([
			0x1a,
			0x3b,
			0x04,
			0x00,
			0x00,
			0x00,
			0x00, // 7-byte capabilities frame
			0x1a,
			0x08,
			...serialBytes,
			0x1a,
			0x06,
			0x88,
		]);

		expect(parseBinaryNotifications(packet)).toEqual([
			{ field: "supportsGrayscale", value: true },
			{ field: "noPrintWhileCharging", value: false },
			{ field: "serial", value: "Q037123456789" },
			{ field: "paper", value: "out" },
		]);
	});

	it("ignores truncated frames and leading non-0x1A noise without throwing", () => {
		expect(parseBinaryNotifications(new Uint8Array([0x00, 0xff, 0x1a, 0x07, 1, 2]))).toEqual([]);
		expect(parseBinaryNotifications(new Uint8Array([0x1a, 0x08, 65, 66, 67]))).toEqual([]);
		expect(parseBinaryNotifications(new Uint8Array([0xaa, 0x1a, 0x05, 0x99]))).toEqual([
			{ field: "cover", value: "open" },
		]);
		expect(parseBinaryNotifications(new Uint8Array([0x1a, 0x09, 30]))).toEqual([
			{ field: "autoPowerOffMinutes", value: 30 },
		]);
		expect(parseBinaryNotifications(new Uint8Array([0x1a, 0x15, 0x01, 0x01, 0x2c]))).toEqual([
			{ field: "remainingLabels", value: 300 },
		]);
		expect(parseBinaryNotifications(new Uint8Array([0x1a, 0x31, 0x00, 0x00, 0x2a]))).toEqual([
			{ field: "consumableId", value: "00042" },
		]);
		const zeroEncrypted = new Uint8Array(16);
		zeroEncrypted[0] = 0x1a;
		zeroEncrypted[1] = 0x40;
		expect(parseBinaryNotifications(zeroEncrypted)).toEqual([{ field: "consumableError", value: true }]);
		const validEncrypted = new Uint8Array(16);
		validEncrypted[0] = 0x1a;
		validEncrypted[1] = 0x64;
		validEncrypted[15] = 0x01;
		expect(parseBinaryNotifications(validEncrypted)).toEqual([{ field: "consumableError", value: false }]);
		expect(parseTsplNotificationLine("SSSGETPAPERCAPACITY:45")).toEqual({ field: "remainingLabels", value: 45 });
		expect(parseTsplNotificationLine("SSSGETPAPERCAPACITY:ERR")).toEqual({ field: "consumableError", value: true });
		expect(parseTsplNotificationLine("SSSGETPAPERCAPACITY:0")).toEqual({ field: "consumableError", value: true });
	});
});

describe("BleTransport notifications and queries", () => {
	afterEach(() => {
		vi.restoreAllMocks();
	});

	it("slices DataView using byteOffset/byteLength and dispatches coalesced updates", async () => {
		const { notifyChar } = installFakeBluetooth({});
		const transport = new BleTransport();
		vi.spyOn(transport, "delay").mockResolvedValue(undefined);
		const events: [string, unknown][] = [];
		transport.onPrinterInfo = (field, value) => events.push([field, value]);

		await transport.connect();
		notifyChar.emit(new Uint8Array([0x1a, 0x07, 2, 1, 0, 0x1a, 0x05, 0x98, 0x1a, 0x03, 0xa8]), 6);

		expect(events).toEqual([
			["firmware", "2.1.0"],
			["cover", "closed"],
			["overheat", false],
		]);
		expect(transport.getPrinterInfo()).toMatchObject({
			firmware: "2.1.0",
			cover: "closed",
			overheat: false,
		});
	});

	it("queries capabilities, paper, cover, serial, temperature, battery, and firmware in queryAll", async () => {
		const { writeChar } = installFakeBluetooth({});
		const transport = new BleTransport();
		vi.spyOn(transport, "delay").mockResolvedValue(undefined);

		await transport.connect();
		await transport.queryAll();

		const sent = writeChar.writeValueWithoutResponse.mock.calls.map(c =>
			Array.from(new Uint8Array(c[0] as ArrayBuffer)),
		);
		expect(sent).toEqual([
			[0x1f, 0x11, 0x38],
			[0x1f, 0x11, 0x11],
			[0x1f, 0x11, 0x12],
			[0x1f, 0x11, 0x09],
			[0x1f, 0x11, 0x13],
			[0x1f, 0x11, 0x08],
			[0x1f, 0x11, 0x07],
			[0x1f, 0x11, 0x0e],
			[0x1f, 0x11, 0x22],
		]);
	});

	it("sends TSPL SSS connect queries when queryAll is called in tspl mode", async () => {
		const { writeChar } = installFakeBluetooth({});
		const transport = new BleTransport();
		vi.spyOn(transport, "delay").mockResolvedValue(undefined);

		await transport.connect();
		await transport.queryAll("tspl");

		const decoder = new TextDecoder();
		const sent = writeChar.writeValueWithoutResponse.mock.calls.map(c => decoder.decode(c[0] as ArrayBuffer));
		expect(sent).toEqual([
			"SSSGETBMAPMODE\r\n",
			"SSSGETVERSION\r\n",
			"SSSGETCAP\r\n",
			"SSSGETSN\r\n",
			"SSSGETPAPER\r\n",
			"SSSGETPAPERCAPACITY\r\n",
		]);
	});

	it("polls 1F 11 11 in waitForNextSheet until paper is loaded or cancelled", async () => {
		const { writeChar, notifyChar } = installFakeBluetooth({});
		const transport = new BleTransport();
		vi.spyOn(transport, "delay").mockResolvedValue(undefined);
		await transport.connect();

		let pollCount = 0;
		vi.spyOn(transport, "delay").mockImplementation(async () => {
			pollCount++;
			if (pollCount === 1) {
				notifyChar.emit(new Uint8Array([0x1a, 0x06, 0x88])); // still out of paper
			} else {
				notifyChar.emit(new Uint8Array([0x1a, 0x06, 0x89])); // next sheet loaded
			}
		});

		const res = await transport.waitForNextSheet({ timeoutMs: 5000, pollIntervalMs: 1 });
		expect(res).toBe("ready");
		expect(transport.getAbortError()).toBeNull();
		expect(writeChar.writeValueWithoutResponse).toHaveBeenCalledTimes(2);

		const abort = new AbortController();
		abort.abort();
		expect(await transport.waitForNextSheet({ signal: abort.signal })).toBe("cancelled");
	});

	it("connects cleanly and preserves 0xFF03 notifications when 0xFF01 is absent", async () => {
		const { notifyChar } = installFakeBluetooth({ flowChar: null });
		const transport = new BleTransport();
		vi.spyOn(transport, "delay").mockResolvedValue(undefined);

		await transport.connect();
		expect(transport.isConnected()).toBe(true);
		expect(transport.getMaxChunkSize()).toBeNull();

		notifyChar.emit(new Uint8Array([0x1a, 0x05, 0x98]));
		expect(transport.getPrinterInfo().cover).toBe("closed");
	});

	it("enforces dynamic max packet size from 0xFF01 in send() and sendChunked()", async () => {
		const flowChar = createFakeCharacteristic({ write: false, writeWithoutResponse: false });
		const { writeChar } = installFakeBluetooth({ flowChar });
		const transport = new BleTransport();
		vi.spyOn(transport, "delay").mockResolvedValue(undefined);

		await transport.connect();
		flowChar.emit(new Uint8Array([0x02, 20]));
		expect(transport.getMaxChunkSize()).toBe(20);

		await transport.send(new Uint8Array(50).fill(0xab));
		const directLengths = writeChar.writeValueWithoutResponse.mock.calls.map(c => (c[0] as ArrayBuffer).byteLength);
		expect(directLengths).toEqual([20, 20, 10]);

		writeChar.writeValueWithoutResponse.mockClear();
		await sendChunked(transport, new Uint8Array(45).fill(0xcd), 128, 0);
		const chunkedLengths = writeChar.writeValueWithoutResponse.mock.calls.map(c => (c[0] as ArrayBuffer).byteLength);
		expect(chunkedLengths).toEqual([20, 20, 5]);
	});

	it("gates BLE writes on 0xFF01 credit tokens and respects 0x1A 0x36 packets-per-token", async () => {
		const flowChar = createFakeCharacteristic({ write: false, writeWithoutResponse: false });
		const { writeChar, notifyChar } = installFakeBluetooth({ flowChar });
		const transport = new BleTransport();
		vi.spyOn(transport, "delay").mockResolvedValue(undefined);

		await transport.connect();
		// 1 token with packetsPerToken = 1 -> 5 packets allowed per token
		notifyChar.emit(new Uint8Array([0x1a, 0x36, 0x01]));
		flowChar.emit(new Uint8Array([0x01, 0x01]));

		for (let i = 0; i < 5; i++) {
			await transport.send(new Uint8Array([i]));
		}
		expect(writeChar.writeValueWithoutResponse).toHaveBeenCalledTimes(5);

		// 6th packet blocks until another credit arrives
		let sixthDone = false;
		const sixthPromise = transport.send(new Uint8Array([5])).then(() => {
			sixthDone = true;
		});
		await Promise.resolve();
		expect(sixthDone).toBe(false);

		flowChar.emit(new Uint8Array([0x01, 0x01]));
		await sixthPromise;
		expect(sixthDone).toBe(true);
		expect(writeChar.writeValueWithoutResponse).toHaveBeenCalledTimes(6);
	});

	it("reassembles chunked TSPL SSS responses and strips leading flow-control prefixes", async () => {
		const { notifyChar } = installFakeBluetooth({});
		const transport = new BleTransport();
		vi.spyOn(transport, "delay").mockResolvedValue(undefined);

		await transport.connect();
		const enc = new TextEncoder();
		// Leading 0x01 0x02 credit prefix + partial SSS line
		notifyChar.emit(new Uint8Array([0x01, 0x02, ...enc.encode("SSSGETBMAP")]));
		notifyChar.emit(enc.encode("MODE:4\r\nSSSGETPAPER:NO\r\nSSSGETCAP:OPEN\r\n"));

		expect(transport.getPrinterInfo()).toMatchObject({
			bitmapMode: 4,
			paper: "out",
			cover: "open",
		});
	});

	it("passes expanded Phomemo/Labelife name prefixes to requestDevice", async () => {
		const { requestDevice } = installFakeBluetooth({});
		const transport = new BleTransport();
		vi.spyOn(transport, "delay").mockResolvedValue(undefined);

		await transport.connect();

		const callArgs = requestDevice.mock.calls[0]?.[0] as { filters?: { namePrefix: string }[] };
		const prefixes = callArgs.filters?.map(f => f.namePrefix) ?? [];
		expect(prefixes).toEqual(
			expect.arrayContaining([
				"P",
				"Q",
				"B246",
				"CNL-",
				"CT",
				"E600",
				"LT12",
				"Mr.in",
				"6XL",
				"OZERX",
				"SIGIL",
				"SP20",
			]),
		);
	});

	it.each([
		{ name: "cover open", bytes: [0x1a, 0x05, 0x99], message: /cover is open/i },
		{ name: "paper out", bytes: [0x1a, 0x06, 0x88], message: /out of paper/i },
		{ name: "overheat", bytes: [0x1a, 0x03, 0xa9], message: /overheated/i },
		{ name: "ribbon error", bytes: [0x1a, 0x20, 0x01], message: /ribbon error/i },
		{ name: "printer button cancel", bytes: [0x1a, 0x0b, 0xb8], message: /cancelled/i },
	])("aborts sendChunked mid-transfer when $name notification arrives", async ({ bytes, message }) => {
		const { notifyChar, writeChar } = installFakeBluetooth({});
		const transport = new BleTransport();
		let sendChunkDelays = 0;
		vi.spyOn(transport, "delay").mockImplementation(async ms => {
			if (ms === 1) {
				sendChunkDelays++;
				if (sendChunkDelays === 1) notifyChar.emit(new Uint8Array(bytes));
			}
		});

		await transport.connect();
		transport.clearAbortError();
		await expect(sendChunked(transport, new Uint8Array(60).fill(0xff), 20, 1)).rejects.toThrow(message);
		expect(writeChar.writeValueWithoutResponse).toHaveBeenCalledTimes(1);
	});

	it("resolves waitForPrintComplete when TSPL SSSGETPRINTING:DONE arrives", async () => {
		const { notifyChar } = installFakeBluetooth({});
		const transport = new BleTransport();
		vi.spyOn(transport, "delay").mockResolvedValue(undefined);

		await transport.connect();
		const waitPromise = transport.waitForPrintComplete(2000);
		notifyChar.emit(new TextEncoder().encode("SSSGETPRINTING:DONE\r\n"));
		await expect(waitPromise).resolves.toBe("complete");
	});
});

describe("parseTsplNotificationLine & parseTsplPrintState", () => {
	it.each([
		{ line: "SSSGETPAPER:YES", expected: { field: "paper", value: "ok" } },
		{ line: "SSSGETPAPER:NO", expected: { field: "paper", value: "out" } },
		{ line: "SSSGETCAP:OPEN", expected: { field: "cover", value: "open" } },
		{ line: "SSSGETCAP:CLOSE", expected: { field: "cover", value: "closed" } },
		{ line: "SSSGETTEMP:ALARM", expected: { field: "overheat", value: true } },
		{ line: "SSSGETTEMP:OK", expected: { field: "overheat", value: false } },
		{ line: "SSSGETSN:QR380A123456", expected: { field: "serial", value: "QR380A123456" } },
		{ line: "SSSGETVERSION:2.3.4", expected: { field: "firmware", value: "2.3.4" } },
		{ line: "SSSGETBMAPMODE:4", expected: { field: "bitmapMode", value: 4 } },
		{ line: "SSSGETBMAPMODE 3", expected: { field: "bitmapMode", value: 3 } },
		{ line: "SSSGETBMAPMODE:invalid", expected: null },
		{ line: "AT+OK", expected: null },
		{ line: "SSSUNKNOWN:1", expected: null },
	])("parses $line", ({ line, expected }) => {
		expect(parseTsplNotificationLine(line)).toEqual(expected);
	});

	it.each([
		{ line: "SSSGETPRINTING:DONE", expected: "complete" },
		{ line: "SSSGETPRINTING:DOING", expected: "busy" },
		{ line: "SSSGETPRINTING:PAUSE", expected: "paused" },
		{ line: "SSSGETPAPER:YES", expected: null },
	])("parses print state $line", ({ line, expected }) => {
		expect(parseTsplPrintState(line)).toBe(expected);
	});
});

describe("getBlockingPrinterFault & getPrinterAlertLevel", () => {
	const okInfo = {
		battery: 85,
		paper: "ok" as const,
		firmware: "1.0.0",
		serial: "Q037",
		cover: "closed" as const,
		overheat: false,
	};

	it.each([
		{ name: "ok", patch: {}, expectedFault: null, expectedLevel: "none" },
		{ name: "cover open", patch: { cover: "open" as const }, expectedFault: /cover is open/i, expectedLevel: "error" },
		{ name: "overheat", patch: { overheat: true }, expectedFault: /overheated/i, expectedLevel: "error" },
		{ name: "ribbon error", patch: { ribbonError: true }, expectedFault: /ribbon error/i, expectedLevel: "error" },
		{
			name: "consumable error",
			patch: { consumableError: true },
			expectedFault: /consumable error/i,
			expectedLevel: "error",
		},
		{ name: "paper out", patch: { paper: "out" as const }, expectedFault: /out of paper/i, expectedLevel: "error" },
		{
			name: "charging interlock",
			patch: { charging: true, noPrintWhileCharging: true },
			expectedFault: /unplug the charger/i,
			expectedLevel: "warning",
		},
		{ name: "low battery", patch: { battery: 5 }, expectedFault: null, expectedLevel: "warning" },
	])("evaluates $name", ({ patch, expectedFault, expectedLevel }) => {
		const info = { ...okInfo, ...patch };
		const fault = getBlockingPrinterFault(info);
		if (expectedFault) {
			expect(fault).toMatch(expectedFault);
		} else {
			expect(fault).toBeNull();
		}
		expect(getPrinterAlertLevel(info).level).toBe(expectedLevel);
	});

	it("skips paper-out blocking when ignorePaperOut is true", () => {
		expect(getBlockingPrinterFault({ ...okInfo, paper: "out" }, { ignorePaperOut: true })).toBeNull();
	});
});

describe("device picker cancellation", () => {
	afterEach(() => {
		vi.restoreAllMocks();
	});

	it("returns false cleanly without reopening a second picker when the user cancels BLE pairing", async () => {
		const requestDevice = vi
			.fn()
			.mockRejectedValue(new DOMException("User cancelled the requestDevice() chooser.", "NotFoundError"));
		Object.defineProperty(navigator, "bluetooth", {
			value: { requestDevice },
			configurable: true,
			writable: true,
		});

		const transport = new BleTransport();
		await expect(transport.connect()).resolves.toBe(false);
		expect(requestDevice).toHaveBeenCalledTimes(1);

		requestDevice.mockClear();
		await expect(transport.connect({ showAllDevices: true })).resolves.toBe(false);
		expect(requestDevice).toHaveBeenCalledTimes(1);
	});
});
