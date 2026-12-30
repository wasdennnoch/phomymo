import { afterEach, describe, expect, it, vi } from "vitest";
import { BleTransport, parseBinaryNotifications } from "../printers/bleTransport";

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
		]);
	});
});
