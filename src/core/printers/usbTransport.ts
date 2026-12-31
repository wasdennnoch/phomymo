import {
	NOTIFY_FRAME_HEADER,
	OPCODE_PRINT_CANCEL,
	OPCODE_PRINT_COMPLETE,
	TSPL_PREFIX,
	getHardwareAbortReason,
	hasPrintCancelledFrame,
	parseBinaryNotifications,
	parseTsplNotificationLine,
	parseTsplPrintState,
	type NotificationUpdate,
} from "./bleNotifications";
import { isDevicePickerCancelled } from "./protocolUtils";
import type { PrinterInfo, PrinterTransport, QueryMode } from "./types";

// Official WebUSB VID/PID table from Labelife ChromeOS extension v2.9.0
export const USB_DEVICE_FILTERS = [
	// STMicroelectronics (QY / Phomemo ESC/POS: M-series, E-series, M04S, A4, A30, D50, P15, D480/D680/P780)
	{ vendorId: 0x0483, productId: 0x5740 },
	// Artery / Phomemo TSPL shipping & desktop printers
	{ vendorId: 0x2e3c, productId: 0x5748 }, // PM-344-WF (300 DPI)
	{ vendorId: 0x2e3c, productId: 0x5750 }, // PM-241 / PM-246S / AM-242 / AM-243
	{ vendorId: 0x2e3c, productId: 0x5751 },
	{ vendorId: 0x2e3c, productId: 0x5752 }, // 6XL
	{ vendorId: 0x2e3c, productId: 0x5753 }, // 650
	{ vendorId: 0x2e3c, productId: 0x5754 },
	{ vendorId: 0x2e3c, productId: 0x5756 },
	{ vendorId: 0x2e3c, productId: 0x5757 },
	{ vendorId: 0x2e3c, productId: 0x5758 }, // D530 (300 DPI)
	{ vendorId: 0x2e3c, productId: 0x5759 }, // D530 Pro (300 DPI)
	{ vendorId: 0x2e3c, productId: 0x5760 },
	{ vendorId: 0x2e3c, productId: 0x5761 },
	// WCH (QY ESC/POS + T200 / T300 / T310 / T330 / T350 / CT310 / CT510 / CT610-BT)
	{ vendorId: 0x4348, productId: 0x5049 },
	{ vendorId: 0x4348, productId: 0x5740 }, // T200
	{ vendorId: 0x4348, productId: 0x5741 }, // T200 Pro
	{ vendorId: 0x4348, productId: 0x5742 }, // T300
	{ vendorId: 0x4348, productId: 0x5743 }, // T350
	{ vendorId: 0x4348, productId: 0x5744 },
	{ vendorId: 0x4348, productId: 0x5745 },
	{ vendorId: 0x4348, productId: 0x5747 },
	{ vendorId: 0x4348, productId: 0x5749 },
	// Google / Linux USB gadget (PM643 TSPL & A285M Pro ESC/POS)
	{ vendorId: 0x18d1, productId: 0xd002 },
] as const;

const VENDOR_STM = 0x0483;
const VENDOR_ARTERY = 0x2e3c;
const VENDOR_WCH = 0x4348;
const VENDOR_GOOGLE = 0x18d1;

const PID_STM_QY = 0x5740;
const PID_WCH_QY = 0x5049;
const PID_GOOGLE_GADGET = 0xd002;

const USB_DEFAULT_CHUNK_SIZE = 512;
const USB_WCH_TSPL_CHUNK_SIZE = 32;
const USB_READ_PACKET_SIZE = 64;
const USB_PROBE_TIMEOUT_MS = 250;
const USB_QUERY_TIMEOUT_MS = 200;

const OPCODE_SERIAL = 0x08;
const CMD_QUERY_SERIAL = new Uint8Array([0x1f, 0x11, 0x09]);
const CMD_TSPL_GET_TYPE = new TextEncoder().encode("\r\nSSSGETTYPE\r\n");
const CMD_COMBINED_PROBE = new Uint8Array([...CMD_TSPL_GET_TYPE, ...CMD_QUERY_SERIAL]);

const BINARY_QUERY_COMMANDS: readonly Uint8Array[] = [
	new Uint8Array([0x1f, 0x11, 0x11]), // paper
	new Uint8Array([0x1f, 0x11, 0x12]), // cover
	new Uint8Array([0x1f, 0x11, 0x09]), // serial
	new Uint8Array([0x1f, 0x11, 0x13]), // temperature
	new Uint8Array([0x1f, 0x11, 0x08]), // battery
	new Uint8Array([0x1f, 0x11, 0x07]), // firmware
	new Uint8Array([0x1f, 0x11, 0x0e]), // auto power-off
	new Uint8Array([0x1f, 0x11, 0x22]), // RFID remaining labels
];

const TSPL_QUERY_COMMANDS = [
	"SSSGETBMAPMODE\r\n",
	"SSSGETVERSION\r\n",
	"SSSGETCAP\r\n",
	"SSSGETSN\r\n",
	"SSSGETPAPER\r\n",
	"SSSGETPAPERCAPACITY\r\n",
] as const;

const UNAMBIGUOUS_TSPL_PID_NAMES: Record<number, string | undefined> = {
	0x5748: "PM-344-WF",
	0x5752: "6XL",
	0x5753: "650",
	0x5758: "D530",
	0x5759: "D530 Pro",
};

const WCH_TSPL_PID_FALLBACKS: Record<number, string | undefined> = {
	0x5740: "T200",
	0x5741: "T200PRO",
	0x5742: "T300",
	0x5743: "T350",
	0x5747: "CT610-BT",
	0x5749: "CT610-BT",
};

const textEncoder = new TextEncoder();
const textDecoder = new TextDecoder();

// Minimal WebUSB typings so we don't depend on ambient global types
interface WebUsbEndpoint {
	endpointNumber: number;
	direction: "in" | "out";
	type: "bulk" | "interrupt" | "isochronous";
}

interface WebUsbAlternate {
	interfaceClass?: number;
	interfaceSubclass?: number;
	interfaceProtocol?: number;
	endpoints: WebUsbEndpoint[];
}

interface WebUsbInterface {
	interfaceNumber: number;
	alternates: WebUsbAlternate[];
}

interface WebUsbConfiguration {
	configurationValue: number;
	interfaces: WebUsbInterface[];
}

interface WebUsbTransferInResult {
	status: string;
	data?: DataView;
}

interface WebUsbDevice {
	vendorId: number;
	productId: number;
	productName?: string;
	opened: boolean;
	configuration: WebUsbConfiguration | null;
	open(): Promise<void>;
	close(): Promise<void>;
	selectConfiguration(configurationValue: number): Promise<void>;
	claimInterface(interfaceNumber: number): Promise<void>;
	releaseInterface(interfaceNumber: number): Promise<void>;
	transferOut(endpointNumber: number, data: BufferSource): Promise<{ status: string }>;
	transferIn?(endpointNumber: number, length: number): Promise<WebUsbTransferInResult>;
}

interface WebUsbDisconnectEvent extends Event {
	device?: WebUsbDevice;
}

interface WebUsbApi extends EventTarget {
	requestDevice(options: { filters: readonly { vendorId?: number; productId?: number }[] }): Promise<WebUsbDevice>;
	getDevices(): Promise<WebUsbDevice[]>;
}

interface UsbEndpointSelection {
	interfaceNumber: number;
	endpointOut: number;
	endpointIn: number | null;
}

function getUsb(): WebUsbApi | null {
	if (typeof navigator === "undefined") return null;
	return (navigator as unknown as { usb?: WebUsbApi }).usb ?? null;
}

function createEmptyInfo(): PrinterInfo {
	return { battery: null, paper: null, firmware: null, serial: null, cover: null, overheat: null };
}

function isQyEscPosUsb(vendorId: number, productId: number): boolean {
	return (vendorId === VENDOR_STM && productId === PID_STM_QY) || (vendorId === VENDOR_WCH && productId === PID_WCH_QY);
}

function isWchTsplUsb(vendorId: number, productId: number): boolean {
	return vendorId === VENDOR_WCH && productId !== PID_WCH_QY;
}

function isGenericUsbProductName(name: string): boolean {
	const trimmed = name.trim().toLowerCase();
	if (!trimmed) return true;
	return (
		trimmed === "labelprinter" ||
		trimmed === "label printer" ||
		trimmed.includes("composite") ||
		trimmed.includes("virtual com") ||
		trimmed.includes("stm32") ||
		trimmed.includes("usb printer")
	);
}

function resolveUsbPidFallback(vendorId: number, productId: number): string | null {
	if (vendorId === VENDOR_ARTERY) {
		return UNAMBIGUOUS_TSPL_PID_NAMES[productId] ?? "Phomemo PM-241";
	}
	if (isWchTsplUsb(vendorId, productId)) {
		return WCH_TSPL_PID_FALLBACKS[productId] ?? "T200";
	}
	return null;
}

function findPrinterEndpoints(config: WebUsbConfiguration): UsbEndpointSelection | null {
	let bulkCandidate: UsbEndpointSelection | null = null;
	let fallback: UsbEndpointSelection | null = null;

	for (const iface of config.interfaces) {
		for (const alt of iface.alternates) {
			const bulkOut = alt.endpoints.find(ep => ep.direction === "out" && ep.type === "bulk");
			const bulkIn = alt.endpoints.find(ep => ep.direction === "in" && ep.type === "bulk");
			const anyOut = alt.endpoints.find(ep => ep.direction === "out");
			const anyIn = alt.endpoints.find(ep => ep.direction === "in");

			// Match official Labelife getReadAndWriteChannel: printer-class interface with 2 bidirectional endpoints
			if (alt.interfaceSubclass && alt.interfaceProtocol && alt.endpoints.length === 2 && anyOut && anyIn) {
				return {
					interfaceNumber: iface.interfaceNumber,
					endpointOut: anyOut.endpointNumber,
					endpointIn: anyIn.endpointNumber,
				};
			}

			if (bulkOut && !bulkCandidate) {
				bulkCandidate = {
					interfaceNumber: iface.interfaceNumber,
					endpointOut: bulkOut.endpointNumber,
					endpointIn: bulkIn?.endpointNumber ?? null,
				};
			} else if (anyOut && !fallback) {
				fallback = {
					interfaceNumber: iface.interfaceNumber,
					endpointOut: anyOut.endpointNumber,
					endpointIn: anyIn?.endpointNumber ?? null,
				};
			}
		}
	}

	return bulkCandidate ?? fallback;
}

function extractSerialFromBinaryFrame(bytes: Uint8Array): string | null {
	for (let i = 0; i + 2 < bytes.length; i++) {
		if (bytes[i] === NOTIFY_FRAME_HEADER && bytes[i + 1] === OPCODE_SERIAL) {
			const raw = textDecoder.decode(bytes.subarray(i + 2, Math.min(bytes.length, i + 17)));
			const clean = raw.replace(/[^\x20-\x7e]/g, "").trim();
			if (clean.length >= 4) return clean;
		}
	}
	return null;
}

function extractTsplTypeFromText(bytes: Uint8Array): string | null {
	const text = textDecoder.decode(bytes);
	const marker = "SSSGETTYPE:";
	const idx = text.indexOf(marker);
	if (idx === -1) return null;
	const line = text
		.slice(idx + marker.length)
		.split(/[\r\n\0]/)[0]
		?.trim();
	return line || null;
}

export class UsbTransport implements PrinterTransport {
	readonly kind = "usb" as const;

	private device: WebUsbDevice | null = null;
	private interfaceNumber: number | null = null;
	private endpointOut: number | null = null;
	private endpointIn: number | null = null;
	private probedDeviceName: string | null = null;
	private printerInfo: PrinterInfo = createEmptyInfo();
	private abortError: string | null = null;
	private connected = false;
	private disconnectListener: ((e: Event) => void) | null = null;

	onDisconnect: (() => void) | null = null;
	onPrinterInfo: ((field: string, value: unknown, all: PrinterInfo) => void) | null = null;

	static isAvailable(): boolean {
		return getUsb() !== null;
	}

	async connect(): Promise<boolean> {
		const usb = getUsb();
		if (!usb) {
			throw new Error("USB printing isn't supported in this browser. Use Chrome, Edge, or Chromium.");
		}
		if (this.isConnected()) return true;
		if (await this.tryReconnect()) return true;

		let device: WebUsbDevice;
		try {
			device = await usb.requestDevice({ filters: USB_DEVICE_FILTERS });
		} catch (err) {
			if (isDevicePickerCancelled(err)) return false;
			throw err;
		}
		await this.openDevice(usb, device);
		return true;
	}

	async tryReconnect(): Promise<boolean> {
		const usb = getUsb();
		if (!usb) return false;
		if (this.isConnected()) return true;

		const devices = await usb.getDevices();
		if (devices.length === 0) return false;

		try {
			await this.openDevice(usb, devices[0]);
			return true;
		} catch {
			return false;
		}
	}

	private async openDevice(usb: WebUsbApi, device: WebUsbDevice): Promise<void> {
		if (!device.opened) {
			await device.open();
		}
		if (!device.configuration) {
			await device.selectConfiguration(1);
		}
		if (!device.configuration) {
			throw new Error("USB device has no active configuration");
		}

		const endpoints = findPrinterEndpoints(device.configuration);
		if (!endpoints) {
			throw new Error("No writable USB bulk OUT endpoint found on this printer");
		}

		await device.claimInterface(endpoints.interfaceNumber);

		this.detachDisconnectListener(usb);
		this.disconnectListener = (event: Event) => {
			const usbEvent = event as WebUsbDisconnectEvent;
			if (usbEvent.device === this.device) {
				this.resetState();
				this.detachDisconnectListener(usb);
				this.onDisconnect?.();
			}
		};
		usb.addEventListener("disconnect", this.disconnectListener);

		this.device = device;
		this.interfaceNumber = endpoints.interfaceNumber;
		this.endpointOut = endpoints.endpointOut;
		this.endpointIn = endpoints.endpointIn;
		this.probedDeviceName = null;
		this.printerInfo = createEmptyInfo();
		this.abortError = null;
		this.connected = true;

		await this.probeDeviceModel();
	}

	private detachDisconnectListener(usb: WebUsbApi | null): void {
		if (usb && this.disconnectListener) {
			usb.removeEventListener("disconnect", this.disconnectListener);
			this.disconnectListener = null;
		}
	}

	private resetState(): void {
		this.connected = false;
		this.device = null;
		this.interfaceNumber = null;
		this.endpointOut = null;
		this.endpointIn = null;
		this.probedDeviceName = null;
		this.printerInfo = createEmptyInfo();
		this.abortError = null;
	}

	async disconnect(): Promise<void> {
		const device = this.device;
		const iface = this.interfaceNumber;
		this.detachDisconnectListener(getUsb());
		this.resetState();

		if (device) {
			try {
				if (iface !== null && device.opened) {
					await device.releaseInterface(iface);
				}
				if (device.opened) {
					await device.close();
				}
			} catch {
				// Ignore cleanup errors if device was already unplugged
			}
		}
	}

	isConnected(): boolean {
		return this.connected && Boolean(this.device?.opened) && this.endpointOut !== null;
	}

	getMaxChunkSize(): number {
		if (this.device && isWchTsplUsb(this.device.vendorId, this.device.productId)) {
			return USB_WCH_TSPL_CHUNK_SIZE;
		}
		return USB_DEFAULT_CHUNK_SIZE;
	}

	getDeviceName(): string {
		if (!this.device) return "Unknown";
		if (this.probedDeviceName) return this.probedDeviceName;
		const rawName = (this.device.productName ?? "").replace(/\0/g, "").trim();
		if (rawName && !isGenericUsbProductName(rawName)) return rawName;
		return resolveUsbPidFallback(this.device.vendorId, this.device.productId) ?? (rawName || "Phomemo USB Printer");
	}

	getPrinterInfo(): PrinterInfo {
		return { ...this.printerInfo };
	}

	getAbortError(): string | null {
		return this.abortError;
	}

	clearAbortError(): void {
		this.abortError = null;
	}

	async send(data: Uint8Array): Promise<void> {
		if (!this.isConnected() || !this.device || this.endpointOut === null) {
			throw new Error("USB printer is not connected");
		}
		const chunkSize = this.getMaxChunkSize();
		for (let offset = 0; offset < data.length; offset += chunkSize) {
			const slice = new Uint8Array(data.subarray(offset, Math.min(offset + chunkSize, data.length)));
			const result = await this.device.transferOut(this.endpointOut, slice.buffer);
			if (result.status !== "ok") {
				throw new Error(`USB transfer failed (${result.status})`);
			}
		}
	}

	async queryAll(mode: QueryMode = "binary"): Promise<void> {
		if (!this.isConnected() || !this.device?.transferIn || this.endpointIn === null) return;

		if (mode === "tspl") {
			for (const cmd of TSPL_QUERY_COMMANDS) {
				try {
					await this.send(textEncoder.encode(cmd));
					const reply = await this.readPacket(USB_QUERY_TIMEOUT_MS);
					if (reply) this.handleTsplReply(reply);
				} catch {
					// Ignore unsupported queries
				}
			}
			return;
		}

		for (const cmd of BINARY_QUERY_COMMANDS) {
			try {
				await this.send(cmd);
				const reply = await this.readPacket(USB_QUERY_TIMEOUT_MS);
				if (reply) this.handleBinaryReply(reply);
			} catch {
				// Ignore unsupported queries
			}
		}
	}

	async waitForPrintComplete(timeoutMs = 15000): Promise<"complete" | "cancelled" | "timeout"> {
		if (!this.isConnected() || !this.device?.transferIn || this.endpointIn === null) {
			return "complete";
		}

		const deadline = Date.now() + timeoutMs;
		while (Date.now() < deadline && this.isConnected()) {
			const remaining = Math.min(400, deadline - Date.now());
			const bytes = await this.readPacket(remaining);
			if (!bytes) continue;

			this.handleBinaryReply(bytes);
			this.handleTsplReply(bytes);
			for (let i = 0; i + 2 < bytes.length; i++) {
				if (bytes[i] === NOTIFY_FRAME_HEADER && bytes[i + 1] === OPCODE_PRINT_COMPLETE && bytes[i + 2] === 0x0c) {
					return "complete";
				}
				if (bytes[i] === NOTIFY_FRAME_HEADER && bytes[i + 1] === OPCODE_PRINT_CANCEL && bytes[i + 2] === 0xb8) {
					return "cancelled";
				}
			}
			const text = textDecoder.decode(bytes);
			if (text.includes(TSPL_PREFIX)) {
				for (const line of text.split(/\r?\n/)) {
					if (parseTsplPrintState(line) === "complete") {
						return "complete";
					}
				}
			}
		}
		return "timeout";
	}

	async waitForNextSheet(options?: {
		timeoutMs?: number;
		signal?: AbortSignal;
		pollIntervalMs?: number;
	}): Promise<"ready" | "cancelled" | "timeout"> {
		if (!this.isConnected() || !this.device?.transferIn || this.endpointIn === null) {
			return "ready";
		}
		const timeoutMs = options?.timeoutMs ?? 120_000;
		const pollIntervalMs = options?.pollIntervalMs ?? 500;
		const deadline = Date.now() + timeoutMs;

		while (Date.now() < deadline) {
			if (options?.signal?.aborted || !this.isConnected()) return "cancelled";
			this.printerInfo.paper = null;
			this.abortError = null;
			try {
				await this.send(new Uint8Array([0x1f, 0x11, 0x11]));
				const reply = await this.readPacket(USB_QUERY_TIMEOUT_MS);
				if (reply) this.handleBinaryReply(reply);
			} catch {
				return "cancelled";
			}
			if (options?.signal?.aborted || !this.isConnected()) return "cancelled";
			const info = this.getPrinterInfo();
			if (info.paper === "ok" && info.cover !== "open") {
				this.abortError = null;
				return "ready";
			}
			await this.delay(pollIntervalMs);
		}
		return "timeout";
	}

	delay(ms: number): Promise<void> {
		return new Promise(resolve => setTimeout(resolve, ms));
	}

	private async readPacket(timeoutMs: number): Promise<Uint8Array | null> {
		if (!this.device?.transferIn || this.endpointIn === null) return null;

		let timer: ReturnType<typeof setTimeout> | undefined;
		try {
			const result = await Promise.race([
				this.device.transferIn(this.endpointIn, USB_READ_PACKET_SIZE),
				new Promise<null>(resolve => {
					timer = setTimeout(() => resolve(null), timeoutMs);
				}),
			]);
			if (result?.status !== "ok" || !result.data || result.data.byteLength === 0) {
				return null;
			}
			return new Uint8Array(result.data.buffer, result.data.byteOffset, result.data.byteLength);
		} catch {
			return null;
		} finally {
			if (timer !== undefined) clearTimeout(timer);
		}
	}

	private async probeDeviceModel(): Promise<void> {
		if (!this.device?.transferIn || this.endpointIn === null) return;

		const { vendorId, productId } = this.device;
		const rawName = (this.device.productName ?? "").replace(/\0/g, "").trim();

		// 0x18D1:0xD002 is shared by PM643 (TSPL) and A285M Pro (ESC/POS)
		if (vendorId === VENDOR_GOOGLE && productId === PID_GOOGLE_GADGET) {
			for (let attempt = 0; attempt < 3; attempt++) {
				try {
					await this.send(CMD_COMBINED_PROBE);
					const bytes = await this.readPacket(USB_PROBE_TIMEOUT_MS);
					if (!bytes) continue;
					const tsplType = extractTsplTypeFromText(bytes);
					if (tsplType) {
						this.probedDeviceName = tsplType;
						return;
					}
					const serial = extractSerialFromBinaryFrame(bytes);
					if (serial) {
						this.applyInfoUpdate({ field: "serial", value: serial });
						this.probedDeviceName = serial;
						return;
					}
				} catch {
					return;
				}
			}
			return;
		}

		// QY ESC/POS printers with generic/empty product names identify via 1F 11 09 serial prefix
		if (isQyEscPosUsb(vendorId, productId)) {
			if (!isGenericUsbProductName(rawName)) return;
			for (let attempt = 0; attempt < 2; attempt++) {
				try {
					await this.send(CMD_QUERY_SERIAL);
					const bytes = await this.readPacket(USB_PROBE_TIMEOUT_MS);
					if (!bytes) continue;
					const serial = extractSerialFromBinaryFrame(bytes);
					if (serial) {
						this.applyInfoUpdate({ field: "serial", value: serial });
						this.probedDeviceName = serial;
						return;
					}
				} catch {
					return;
				}
			}
			return;
		}

		// Generic TSPL descriptors ("LabelPrinter", "Label Printer", "composite", or empty)
		if (!isGenericUsbProductName(rawName)) return;
		if (vendorId === VENDOR_ARTERY && UNAMBIGUOUS_TSPL_PID_NAMES[productId]) {
			this.probedDeviceName = UNAMBIGUOUS_TSPL_PID_NAMES[productId];
			return;
		}
		if (vendorId === VENDOR_ARTERY || isWchTsplUsb(vendorId, productId)) {
			for (let attempt = 0; attempt < 3; attempt++) {
				try {
					await this.send(CMD_TSPL_GET_TYPE);
					const bytes = await this.readPacket(USB_PROBE_TIMEOUT_MS);
					if (!bytes) continue;
					const tsplType = extractTsplTypeFromText(bytes);
					if (tsplType) {
						this.probedDeviceName = tsplType;
						return;
					}
				} catch {
					return;
				}
			}
		}
	}

	private handleBinaryReply(bytes: Uint8Array): void {
		if (!bytes.includes(NOTIFY_FRAME_HEADER)) return;
		if (hasPrintCancelledFrame(bytes)) {
			this.abortError = "Print cancelled by printer";
		}
		const updates = parseBinaryNotifications(bytes);
		const abortReason = getHardwareAbortReason(updates);
		if (abortReason) {
			this.abortError = abortReason;
		}
		for (const update of updates) {
			this.applyInfoUpdate(update);
		}
	}

	private handleTsplReply(bytes: Uint8Array): void {
		const text = textDecoder.decode(bytes);
		if (!text.includes(TSPL_PREFIX)) return;
		for (const line of text.split(/\r?\n/)) {
			const update = parseTsplNotificationLine(line);
			if (update) {
				const abortReason = getHardwareAbortReason([update]);
				if (abortReason) {
					this.abortError = abortReason;
				}
				this.applyInfoUpdate(update);
			}
		}
	}

	private applyInfoUpdate({ field, value }: NotificationUpdate): void {
		(this.printerInfo as unknown as Record<string, unknown>)[field] = value;
		this.onPrinterInfo?.(field, value, this.getPrinterInfo());
	}
}
