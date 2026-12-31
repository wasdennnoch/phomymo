import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { PrinterTransport, TransportKind } from "@/core/printers/types";
import { USB_DEVICE_FILTERS, UsbTransport } from "@/core/printers/usbTransport";
import { getPrinterDriver } from "@/core/printers/registry";
import { mockCanvas2DContext } from "@/test/canvasMock";
import { useDesignStore, getDefaultLabelSize } from "../useDesignStore";
import {
	DEFAULT_PRINT_SETTINGS,
	isLabelSizeCompatibleWithPrinter,
	setPrinterTransport,
	usePrinterStore,
} from "../usePrinterStore";

function createFakeTransport(
	deviceName: string,
	kind: TransportKind = "ble",
): { transport: PrinterTransport; sent: Uint8Array[] } {
	const sent: Uint8Array[] = [];
	let connected = false;
	const transport: PrinterTransport = {
		kind,
		onDisconnect: null,
		onPrinterInfo: null,
		async connect() {
			connected = true;
			return true;
		},
		async disconnect() {
			connected = false;
		},
		isConnected: () => connected,
		getDeviceName: () => deviceName,
		async send(data) {
			sent.push(new Uint8Array(data));
		},
		async delay() {},
	};
	return { transport, sent };
}

describe("usePrinterStore & UsbTransport", () => {
	beforeEach(() => {
		setPrinterTransport(null);
		usePrinterStore.setState({
			settings: { ...DEFAULT_PRINT_SETTINGS },
			connected: false,
			connecting: false,
			printing: false,
			printProgress: 0,
			deviceName: "",
			transportKind: null,
			detectedPrinterId: null,
			printerInfo: {
				battery: null,
				paper: null,
				firmware: null,
				serial: null,
				cover: null,
				overheat: null,
			},
			lastError: null,
		});
		useDesignStore.setState({
			elements: [],
			labelSize: getDefaultLabelSize(),
			currentDesignName: "Untitled Label",
		});
	});

	afterEach(() => {
		setPrinterTransport(null);
		vi.restoreAllMocks();
	});

	it("auto-detects printer model on connect, adjusts density scale, and replaces incompatible continuous label", async () => {
		const { transport } = createFakeTransport("M110S-8812", "ble");
		setPrinterTransport(transport);

		const ok = await usePrinterStore.getState().connect();
		expect(ok).toBe(true);

		const printerState = usePrinterStore.getState();
		expect(printerState.connected).toBe(true);
		expect(printerState.deviceName).toBe("M110S-8812");
		expect(printerState.detectedPrinterId).toBe("m110s");
		expect(printerState.settings.printerId).toBe("m110s");
		expect(printerState.settings.density).toBe(getPrinterDriver("m110s").definition.defaultDensity);

		// P12 continuous autoWidth label is incompatible with M110S -> switched to M110S default 40x30
		const labelSize = useDesignStore.getState().labelSize;
		expect(labelSize.autoWidth).toBe(false);
		expect(labelSize.presetId).toBe("40x30");
		expect(labelSize.widthMm).toBe(40);
		expect(labelSize.heightMm).toBe(30);
	});

	it("does not switch printer when autoDetectPrinter is disabled", async () => {
		usePrinterStore.getState().updateSettings({ autoDetectPrinter: false });
		const { transport } = createFakeTransport("M220-001", "ble");
		setPrinterTransport(transport);

		await usePrinterStore.getState().connect();

		const state = usePrinterStore.getState();
		expect(state.detectedPrinterId).toBe("m220");
		expect(state.settings.printerId).toBe("p12");
		expect(useDesignStore.getState().labelSize.autoWidth).toBe(true);
	});

	it("checks label size compatibility against autoWidth and maxPrintWidthMm", () => {
		const m110 = getPrinterDriver("m110").definition;
		const p12 = getPrinterDriver("p12").definition;

		expect(
			isLabelSizeCompatibleWithPrinter(
				{
					mode: "continuous",
					presetId: "continuous",
					widthMm: 40,
					heightMm: 12,
					shape: "rect",
					continuous: true,
					autoWidth: true,
				},
				m110,
			),
		).toBe(false);
		expect(
			isLabelSizeCompatibleWithPrinter(
				{ mode: "custom", widthMm: 35, heightMm: 25, shape: "rect", continuous: false, autoWidth: false },
				m110,
			),
		).toBe(true);
		expect(
			isLabelSizeCompatibleWithPrinter(
				{ mode: "custom", widthMm: 80, heightMm: 25, shape: "rect", continuous: false, autoWidth: false },
				m110,
			),
		).toBe(false);
		expect(
			isLabelSizeCompatibleWithPrinter(
				{ mode: "custom", widthMm: 40, heightMm: 15, shape: "rect", continuous: true, autoWidth: false },
				p12,
			),
		).toBe(false);
	});

	it("prints M110S labels aligned to 48-byte head width and TSPL labels at exact label width over USB", async () => {
		mockCanvas2DContext();

		// 1. M110S with a 30x20mm label should be padded/aligned to 48 bytes (head width)
		const m110Mock = createFakeTransport("M110S-1", "ble");
		setPrinterTransport(m110Mock.transport);
		await usePrinterStore.getState().connect();
		await usePrinterStore.getState().printLabel([], {
			mode: "preset",
			presetId: "30x20",
			widthMm: 30,
			heightMm: 20,
			shape: "rect",
			continuous: false,
			autoWidth: false,
		});
		const rasterHeader = m110Mock.sent.find(p => p.length === 8 && p[0] === 0x1d && p[1] === 0x76 && p[2] === 0x30);
		expect(rasterHeader?.[4]).toBe(48);

		// 2. PM-241 over USB with a 50x25mm label should send SIZE 50 mm,25 mm and Mode 1 BITMAP width=50 (not 108)
		const usbMock = createFakeTransport("PM-241-BT", "usb");
		const querySpy = vi.fn(async () => {});
		usbMock.transport.queryAll = querySpy;
		setPrinterTransport(usbMock.transport);
		await usePrinterStore.getState().connect({ transport: "usb" });
		expect(usePrinterStore.getState().settings.printerId).toBe("pm241");
		expect(usePrinterStore.getState().transportKind).toBe("usb");
		expect(querySpy).toHaveBeenCalledWith("tspl");

		await usePrinterStore.getState().printLabel([], {
			mode: "preset",
			presetId: "50x25",
			widthMm: 50,
			heightMm: 25,
			shape: "rect",
			continuous: false,
			autoWidth: false,
		});
		const textCommands = usbMock.sent.map(p => new TextDecoder().decode(p));
		expect(textCommands).toContain("SIZE 50 mm,25 mm\r\n");
		expect(textCommands).toContain("BITMAP 0,0,50,200,1,");
	});

	it("connects, chunks 512-byte bulk OUT transfers, and handles disconnect on UsbTransport", async () => {
		const transferOut = vi.fn().mockResolvedValue({ status: "ok" });
		const fakeDevice = {
			vendorId: 0x2e3c,
			productId: 0x5750,
			productName: "",
			opened: false,
			configuration: {
				configurationValue: 1,
				interfaces: [
					{
						interfaceNumber: 0,
						alternates: [
							{
								endpoints: [
									{ endpointNumber: 1, direction: "in" as const, type: "bulk" as const },
									{ endpointNumber: 2, direction: "out" as const, type: "bulk" as const },
								],
							},
						],
					},
				],
			},
			open: vi.fn(async () => {
				fakeDevice.opened = true;
			}),
			close: vi.fn(async () => {
				fakeDevice.opened = false;
			}),
			selectConfiguration: vi.fn(async () => {}),
			claimInterface: vi.fn(async () => {}),
			releaseInterface: vi.fn(async () => {}),
			transferOut,
		};

		const usbTarget = new EventTarget();
		const fakeUsb = Object.assign(usbTarget, {
			requestDevice: vi.fn(async () => fakeDevice),
			getDevices: vi.fn(async () => [fakeDevice]),
		});

		const prevUsb = (navigator as unknown as { usb?: unknown }).usb;
		Object.defineProperty(navigator, "usb", {
			value: fakeUsb,
			configurable: true,
			writable: true,
		});

		try {
			expect(UsbTransport.isAvailable()).toBe(true);
			const transport = new UsbTransport();
			const onDisconnect = vi.fn();
			transport.onDisconnect = onDisconnect;

			expect(await transport.connect()).toBe(true);
			expect(transport.isConnected()).toBe(true);
			expect(transport.getDeviceName()).toBe("Phomemo PM-241");

			await transport.send(new Uint8Array(1200));
			expect(transferOut).toHaveBeenCalledTimes(3); // 512 + 512 + 176
			expect(transferOut).toHaveBeenNthCalledWith(1, 2, expect.any(ArrayBuffer));

			const disconnectEvent = new Event("disconnect") as Event & { device?: unknown };
			disconnectEvent.device = fakeDevice;
			usbTarget.dispatchEvent(disconnectEvent);
			expect(onDisconnect).toHaveBeenCalledTimes(1);
			expect(transport.isConnected()).toBe(false);
		} finally {
			Object.defineProperty(navigator, "usb", {
				value: prevUsb,
				configurable: true,
				writable: true,
			});
		}
	});

	it("probes generic USB printers via 1F 11 09 / SSSGETTYPE, uses 32-byte WCH chunks, and queries USB status", async () => {
		expect(USB_DEVICE_FILTERS.length).toBe(23);
		expect(new Set(USB_DEVICE_FILTERS.map(f => f.vendorId))).toEqual(new Set([0x0483, 0x2e3c, 0x4348, 0x18d1]));

		const encoder = new TextEncoder();
		const makeUsbDevice = (
			vendorId: number,
			productId: number,
			productName: string,
			onIn: (callIdx: number) => Uint8Array | null,
		) => {
			let inCalls = 0;
			const transferOut = vi.fn().mockResolvedValue({ status: "ok" });
			const transferIn = vi.fn(async () => {
				const bytes = onIn(inCalls++);
				if (!bytes) return { status: "ok", data: new DataView(new ArrayBuffer(0)) };
				return { status: "ok", data: new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength) };
			});
			const device = {
				vendorId,
				productId,
				productName,
				opened: false,
				configuration: {
					configurationValue: 1,
					interfaces: [
						{
							interfaceNumber: 1,
							alternates: [
								{
									interfaceClass: 7,
									interfaceSubclass: 1,
									interfaceProtocol: 2,
									endpoints: [
										{ endpointNumber: 3, direction: "in" as const, type: "bulk" as const },
										{ endpointNumber: 4, direction: "out" as const, type: "bulk" as const },
									],
								},
							],
						},
					],
				},
				open: vi.fn(async () => {
					device.opened = true;
				}),
				close: vi.fn(async () => {
					device.opened = false;
				}),
				selectConfiguration: vi.fn(async () => {}),
				claimInterface: vi.fn(async () => {}),
				releaseInterface: vi.fn(async () => {}),
				transferOut,
				transferIn,
			};
			return { device, transferOut, transferIn };
		};

		const prevUsb = (navigator as unknown as { usb?: unknown }).usb;
		const withFakeUsb = async (device: ReturnType<typeof makeUsbDevice>["device"], fn: () => Promise<void>) => {
			const fakeUsb = Object.assign(new EventTarget(), {
				requestDevice: vi.fn(async () => device),
				getDevices: vi.fn(async () => [device]),
			});
			Object.defineProperty(navigator, "usb", { value: fakeUsb, configurable: true, writable: true });
			try {
				await fn();
			} finally {
				Object.defineProperty(navigator, "usb", { value: prevUsb, configurable: true, writable: true });
			}
		};

		// 1. QY ESC/POS 0x0483:0x5740 with empty productName probes 1F 11 09 -> Q253... (M832) + binary status query
		const serialFrame = new Uint8Array([0x1a, 0x08, ...encoder.encode("Q25312345678901")]);
		const paperFrame = new Uint8Array([0x1a, 0x06, 0x89]);
		const qy = makeUsbDevice(0x0483, 0x5740, "", idx => (idx === 0 ? serialFrame : idx === 1 ? paperFrame : null));
		await withFakeUsb(qy.device, async () => {
			const t = new UsbTransport();
			await t.connect();
			expect(t.getDeviceName()).toBe("Q25312345678901");
			expect(t.getPrinterInfo().serial).toBe("Q25312345678901");
			expect(t.getMaxChunkSize()).toBe(512);
			await t.queryAll("binary");
			expect(t.getPrinterInfo().paper).toBe("ok");
			await t.disconnect();
		});

		// 2. WCH TSPL 0x4348:0x5740 with generic "Label Printer" probes SSSGETTYPE -> T300 and chunks at 32 bytes
		const wch = makeUsbDevice(0x4348, 0x5740, "Label Printer", idx =>
			idx === 0 ? encoder.encode("SSSGETTYPE:T300\r\n") : idx === 2 ? encoder.encode("SSSGETVERSION:2.1.0\r\n") : null,
		);
		await withFakeUsb(wch.device, async () => {
			const t = new UsbTransport();
			await t.connect();
			expect(t.getDeviceName()).toBe("T300");
			expect(t.getMaxChunkSize()).toBe(32);
			wch.transferOut.mockClear();
			await t.send(new Uint8Array(70));
			expect(wch.transferOut).toHaveBeenCalledTimes(3); // 32 + 32 + 6
			await t.queryAll("tspl");
			expect(t.getPrinterInfo().firmware).toBe("2.1.0");
			await t.disconnect();
		});

		// 3. Google gadget 0x18D1:0xD002 sends combined probe -> PM643
		const gadget = makeUsbDevice(0x18d1, 0xd002, "", idx =>
			idx === 0 ? encoder.encode("SSSGETTYPE:PM643\r\n") : null,
		);
		await withFakeUsb(gadget.device, async () => {
			const t = new UsbTransport();
			await t.connect();
			expect(t.getDeviceName()).toBe("PM643");
			await t.disconnect();
		});
	});

	it("waits for M110 print completion and blocks overlapping print jobs", async () => {
		const waitForPrintComplete = vi.fn(async () => "complete" as const);
		const { transport } = createFakeTransport("M110-1234", "ble");
		transport.waitForPrintComplete = waitForPrintComplete;
		setPrinterTransport(transport);
		await usePrinterStore.getState().connect();

		mockCanvas2DContext();

		const size = useDesignStore.getState().labelSize;
		await usePrinterStore.getState().printLabel([], size);
		expect(waitForPrintComplete).toHaveBeenCalledTimes(1);

		// Simulate active print lock
		usePrinterStore.setState({ printing: true });
		await expect(usePrinterStore.getState().printLabel([], size)).rejects.toThrow(/already in progress/i);
		await expect(usePrinterStore.getState().printDensityTest()).rejects.toThrow(/already in progress/i);

		// Simulate charging interlock (0x3B noPrintWhileCharging + 0x35 charging)
		usePrinterStore.setState({
			printing: false,
			printerInfo: {
				battery: 40,
				paper: "ok",
				firmware: null,
				serial: null,
				cover: "closed",
				overheat: false,
				charging: true,
				noPrintWhileCharging: true,
			},
		});
		await expect(usePrinterStore.getState().printLabel([], size)).rejects.toThrow(/unplug the charger/i);
		await expect(usePrinterStore.getState().printDensityTest()).rejects.toThrow(/unplug the charger/i);
	});

	it("uses per-preset widthBytes when printing multi-width M04S paper rolls", async () => {
		mockCanvas2DContext();

		const mock = createFakeTransport("M04S-1111", "ble");
		setPrinterTransport(mock.transport);
		await usePrinterStore.getState().connect();
		expect(usePrinterStore.getState().settings.printerId).toBe("m04s");

		// Printing with 110x60 preset must align raster to preset widthBytes = 154 (not default 75)
		await usePrinterStore.getState().printLabel([], {
			mode: "preset",
			presetId: "110x60",
			widthMm: 110,
			heightMm: 60,
			shape: "rect",
			continuous: true,
			autoWidth: false,
		});
		const rasterHeader = mock.sent.find(p => p.length === 8 && p[0] === 0x1d && p[1] === 0x76 && p[2] === 0x30);
		expect(rasterHeader?.[4]).toBe(154);
	});

	it("delegates multi-copy jobs once when driver.handlesCopies is true", async () => {
		mockCanvas2DContext();
		const { transport } = createFakeTransport("P12-1234", "ble");
		setPrinterTransport(transport);
		await usePrinterStore.getState().connect();
		usePrinterStore.getState().updateSettings({ copies: 3 });

		const driver = getPrinterDriver("p12");
		const printSpy = vi.spyOn(driver, "print").mockResolvedValue(undefined);
		const size = useDesignStore.getState().labelSize;

		await usePrinterStore.getState().printLabel([], size);
		expect(printSpy).toHaveBeenCalledTimes(3);
		expect(printSpy.mock.calls[0]?.[2].copies).toBe(1);

		printSpy.mockClear();
		driver.handlesCopies = true;
		try {
			await usePrinterStore.getState().printLabel([], size);
			expect(printSpy).toHaveBeenCalledTimes(1);
			expect(printSpy.mock.calls[0]?.[2].copies).toBe(3);
		} finally {
			driver.handlesCopies = false;
		}
	});

	it("sends TSPL calibrate and self-test commands and rejects unsupported printers", async () => {
		const p12Mock = createFakeTransport("P12-1234", "ble");
		setPrinterTransport(p12Mock.transport);
		await usePrinterStore.getState().connect();
		await expect(usePrinterStore.getState().calibratePrinter()).rejects.toThrow(/not supported/i);
		await expect(usePrinterStore.getState().printSelfTest()).rejects.toThrow(/not supported/i);

		const tsplMock = createFakeTransport("PM-241-BT", "usb");
		setPrinterTransport(tsplMock.transport);
		await usePrinterStore.getState().connect({ transport: "usb" });
		usePrinterStore.getState().updateSettings({ printSpeed: 7 });

		await usePrinterStore.getState().calibratePrinter();
		await usePrinterStore.getState().printSelfTest();
		const text = tsplMock.sent.map(p => new TextDecoder().decode(p));
		expect(text).toContain("INITIALPRINTER\r\n");
		expect(text).toContain("SELFTEST\r\n");

		// Switching to P12 resets unsupported printSpeed back to 0
		usePrinterStore.getState().selectPrinter("p12");
		expect(usePrinterStore.getState().settings.printSpeed).toBe(0);
	});

	it("flips rasterized output horizontally before head alignment when mirrorPrint is enabled", async () => {
		const { ctx } = mockCanvas2DContext();
		// Put a single black pixel at (x=1, y=0) on every rasterized canvas
		ctx.getImageData = (_x: number, _y: number, w: number, h: number) => {
			const data = new Uint8ClampedArray(w * h * 4).fill(255);
			data[4] = 0;
			data[5] = 0;
			data[6] = 0;
			return { data, width: w, height: h };
		};

		const mock = createFakeTransport("M110-1234", "ble");
		setPrinterTransport(mock.transport);
		await usePrinterStore.getState().connect();

		const driver = getPrinterDriver("m110");
		const printSpy = vi.spyOn(driver, "print").mockResolvedValue(undefined);
		const size = {
			mode: "custom" as const,
			widthMm: 10, // 80 px = 10 bytes, right-aligned on 48-byte M110 head (bytes 38..47)
			heightMm: 6,
			shape: "rect" as const,
			continuous: true,
			autoWidth: false,
		};

		try {
			usePrinterStore.getState().updateSettings({ mirrorPrint: false });
			await usePrinterStore.getState().printLabel([], size);
			const normalRaster = printSpy.mock.calls[0][1];
			// Pixel at x=1 -> byte 38, bit 6 (0x40)
			expect(normalRaster.data[38]).toBe(0x40);
			expect(normalRaster.data[47]).toBe(0x00);

			printSpy.mockClear();
			usePrinterStore.getState().updateSettings({ mirrorPrint: true });
			await usePrinterStore.getState().printLabel([], size);
			const mirroredRaster = printSpy.mock.calls[0][1];
			// Mirrored across 80px label width: x=1 -> x=78 (byte 47, bit 1 = 0x02), still right-aligned in 48-byte head!
			expect(mirroredRaster.data[38]).toBe(0x00);
			expect(mirroredRaster.data[47]).toBe(0x02);
			expect(mirroredRaster.data[9]).toBe(0x00);
		} finally {
			printSpy.mockRestore();
		}
	});

	it("sends 1B 4E 07 auto power-off command on binary printers and rejects TSPL", async () => {
		const m110Mock = createFakeTransport("M110-1234", "ble");
		setPrinterTransport(m110Mock.transport);
		await usePrinterStore.getState().connect();

		await usePrinterStore.getState().setAutoPowerOff(15);
		expect(m110Mock.sent.some(p => Array.from(p).join(",") === "27,78,7,15")).toBe(true);
		expect(usePrinterStore.getState().printerInfo.autoPowerOffMinutes).toBe(15);

		const tsplMock = createFakeTransport("PM-241-BT", "usb");
		setPrinterTransport(tsplMock.transport);
		await usePrinterStore.getState().connect({ transport: "usb" });
		await expect(usePrinterStore.getState().setAutoPowerOff(15)).rejects.toThrow(/not supported/i);
	});

	it("tracks waitingForSheet during multi-copy A4 sheet jobs and supports cancelSheetWait", async () => {
		mockCanvas2DContext();
		const m08fMock = createFakeTransport("M08F-1234", "ble");
		let observedWaiting: { nextCopy: number; totalCopies: number } | null = null;
		m08fMock.transport.waitForNextSheet = async opts => {
			observedWaiting = usePrinterStore.getState().waitingForSheet;
			return new Promise(resolve => {
				opts?.signal?.addEventListener("abort", () => resolve("cancelled"), { once: true });
				usePrinterStore.getState().cancelSheetWait();
			});
		};
		setPrinterTransport(m08fMock.transport);
		await usePrinterStore.getState().connect();
		usePrinterStore.getState().updateSettings({ copies: 2 });

		await expect(
			usePrinterStore.getState().printLabel([], {
				mode: "preset",
				presetId: "a4",
				widthMm: 210,
				heightMm: 297,
				shape: "rect",
				continuous: false,
				autoWidth: false,
			}),
		).rejects.toThrow(/cancelled while waiting for next sheet/i);

		expect(observedWaiting).toEqual({ nextCopy: 2, totalCopies: 2 });
		expect(usePrinterStore.getState().waitingForSheet).toBeNull();
		expect(usePrinterStore.getState().printing).toBe(false);
	});

	it("blocks printLabel and printDensityTest on pre-existing hardware faults and respects disabled A4 paper sensor", async () => {
		mockCanvas2DContext();
		const m08fMock = createFakeTransport("M08F-1234", "ble");
		setPrinterTransport(m08fMock.transport);
		await usePrinterStore.getState().connect();
		const size = useDesignStore.getState().labelSize;

		usePrinterStore.setState({
			printerInfo: {
				battery: 80,
				paper: "ok",
				firmware: "1.0.0",
				serial: "Q059",
				cover: "closed",
				overheat: true,
			},
		});
		await expect(usePrinterStore.getState().printLabel([], size)).rejects.toThrow(/overheated/i);
		await expect(usePrinterStore.getState().printDensityTest()).rejects.toThrow(/overheated/i);

		// Out of paper blocks normally, but is bypassed when A4 paperSensorEnabled is toggled off
		usePrinterStore.setState({
			printerInfo: {
				battery: 80,
				paper: "out",
				firmware: "1.0.0",
				serial: "Q059",
				cover: "closed",
				overheat: false,
			},
		});
		await expect(usePrinterStore.getState().printLabel([], size)).rejects.toThrow(/out of paper/i);

		usePrinterStore.getState().updateSettings({ paperSensorEnabled: false });
		await expect(usePrinterStore.getState().printLabel([], size)).resolves.toBeUndefined();
	});

	it("returns false cleanly when the user cancels the USB device picker", async () => {
		const prevUsb = (navigator as unknown as { usb?: unknown }).usb;
		const requestDevice = vi.fn().mockRejectedValue(new DOMException("No device selected.", "NotFoundError"));
		Object.defineProperty(navigator, "usb", {
			value: Object.assign(new EventTarget(), { requestDevice, getDevices: vi.fn(async () => []) }),
			configurable: true,
			writable: true,
		});

		try {
			const transport = new UsbTransport();
			await expect(transport.connect()).resolves.toBe(false);
			expect(requestDevice).toHaveBeenCalledTimes(1);
		} finally {
			Object.defineProperty(navigator, "usb", {
				value: prevUsb,
				configurable: true,
				writable: true,
			});
		}
	});
});
