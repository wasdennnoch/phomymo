import type { PrinterInfo, PrinterTransport } from "./types";

const BLE_CONFIG = {
	SERVICE_UUID: 0xff00,
	WRITE_CHAR_UUID: 0xff02,
	NOTIFY_CHAR_UUID: 0xff03,
	ALT_SERVICE_UUIDS: [
		0xff00,
		0xffe0,
		0xae30,
		"49535343-fe7d-4ae5-8fa9-9fafd205e455",
		"0000ff00-0000-1000-8000-00805f9b34fb",
	] as (number | string)[],
	MAX_RETRIES: 1,
	INITIAL_RETRY_DELAY_MS: 300,
};

const QUERY_COMMANDS: Record<string, readonly number[]> = {
	capabilities: [0x1f, 0x11, 0x38],
	paper: [0x1f, 0x11, 0x11],
	cover: [0x1f, 0x11, 0x12],
	serial: [0x1f, 0x11, 0x09],
	temperature: [0x1f, 0x11, 0x13],
	battery: [0x1f, 0x11, 0x08],
	firmware: [0x1f, 0x11, 0x07],
};

const CONNECT_QUERY_ORDER = ["capabilities", "paper", "cover", "serial", "temperature", "battery", "firmware"] as const;

const NOTIFY_FRAME_HEADER = 0x1a;
const OPCODE_TEMPERATURE = 0x03;
const OPCODE_BATTERY = 0x04;
const OPCODE_COVER = 0x05;
const OPCODE_PAPER = 0x06;
const OPCODE_FIRMWARE = 0x07;
const OPCODE_SERIAL = 0x08;
const OPCODE_CAPABILITIES = 0x3b;
const OPCODE_PRINT_CANCEL = 0x0b;
const OPCODE_PRINT_COMPLETE = 0x0f;

const TEMP_NORMAL = 0xa8;
const TEMP_OVERHEAT = 0xa9;
const BATTERY_LOW_10 = 0xa1;
const BATTERY_LOW_5 = 0xa2;
const BATTERY_LOW_3 = 0xa3;
const BATTERY_ERROR = 0xa4;
const COVER_CLOSED = 0x98;
const COVER_OPEN = 0x99;
const PAPER_OUT = 0x88;

const FIRMWARE_BYTE_LENGTH = 3;
const SERIAL_BYTE_LENGTH = 15;
const CAPABILITIES_MIN_FRAME_LENGTH = 6;

const FIXED_SKIP_FRAME_LENGTHS: Record<number, number | undefined> = {
	0x09: 3, // Auto power-off
	0x0b: 3, // Print cancelled
	0x0c: 3, // Media type
	0x0e: 3, // Cutter switch
	0x0f: 3, // Print result
	0x15: 5, // RFID remaining count
	0x16: 3, // Chip type (T02)
	0x17: 3, // Chip type
	0x1d: 3, // Work state
	0x20: 3, // Ribbon status
	0x31: 5, // RFID consumable ID
	0x34: 3, // AT mode status
	0x35: 3, // Charging state
	0x36: 3, // BLE packets per credit token
	0x3c: 2, // Capability ack
	0x5c: 3, // Screen chip type
	0x5d: 3, // Print cancel ack
	0x60: 3, // Paper sensor mask
	0x6e: 4, // Screen upload result
	0x8f: 3, // Consumable ID
};

interface BinaryNotificationUpdate {
	field: keyof PrinterInfo;
	value: PrinterInfo[keyof PrinterInfo];
}

function dataViewToBytes(view: DataView): Uint8Array {
	return new Uint8Array(view.buffer, view.byteOffset, view.byteLength);
}

function decodeBatteryByte(raw: number): number {
	switch (raw) {
		case BATTERY_ERROR:
			return -1;
		case BATTERY_LOW_3:
			return 3;
		case BATTERY_LOW_5:
			return 5;
		case BATTERY_LOW_10:
			return 10;
		default:
			return raw;
	}
}

export function parseBinaryNotifications(data: Uint8Array): BinaryNotificationUpdate[] {
	const updates: BinaryNotificationUpdate[] = [];
	let offset = 0;

	while (offset + 1 < data.length) {
		if (data[offset] !== NOTIFY_FRAME_HEADER) {
			offset++;
			continue;
		}

		const opcode = data[offset + 1];
		const payloadStart = offset + 2;

		switch (opcode) {
			case OPCODE_TEMPERATURE: {
				if (payloadStart >= data.length) return updates;
				const val = data[payloadStart];
				if (val === TEMP_NORMAL) {
					updates.push({ field: "overheat", value: false });
				} else if (val === TEMP_OVERHEAT) {
					updates.push({ field: "overheat", value: true });
				}
				offset += 3;
				break;
			}
			case OPCODE_BATTERY: {
				if (payloadStart >= data.length) return updates;
				updates.push({ field: "battery", value: decodeBatteryByte(data[payloadStart]) });
				offset += 3;
				break;
			}
			case OPCODE_COVER: {
				if (payloadStart >= data.length) return updates;
				const val = data[payloadStart];
				const cover = val === COVER_CLOSED ? "closed" : val === COVER_OPEN ? "open" : "unknown";
				updates.push({ field: "cover", value: cover });
				offset += 3;
				break;
			}
			case OPCODE_PAPER: {
				if (payloadStart >= data.length) return updates;
				updates.push({ field: "paper", value: data[payloadStart] === PAPER_OUT ? "out" : "ok" });
				offset += 3;
				break;
			}
			case OPCODE_FIRMWARE: {
				if (payloadStart + FIRMWARE_BYTE_LENGTH > data.length) return updates;
				const version = `${data[payloadStart]}.${data[payloadStart + 1]}.${data[payloadStart + 2]}`;
				updates.push({ field: "firmware", value: version });
				offset += 2 + FIRMWARE_BYTE_LENGTH;
				break;
			}
			case OPCODE_SERIAL: {
				if (payloadStart + SERIAL_BYTE_LENGTH > data.length) return updates;
				const rawSerial = String.fromCharCode(...data.slice(payloadStart, payloadStart + SERIAL_BYTE_LENGTH));
				const serial = rawSerial.replace(/[^\x20-\x7e]/g, "").trim();
				updates.push({ field: "serial", value: serial });
				offset += 2 + SERIAL_BYTE_LENGTH;
				break;
			}
			case OPCODE_CAPABILITIES: {
				if (offset + CAPABILITIES_MIN_FRAME_LENGTH > data.length) return updates;
				// Print Master sends 6-byte 0x3B frames; Phomemo sends 7-byte 0x3B frames.
				offset += CAPABILITIES_MIN_FRAME_LENGTH;
				if (offset < data.length && data[offset] !== NOTIFY_FRAME_HEADER) {
					offset++;
				}
				break;
			}
			default: {
				const skipLen = FIXED_SKIP_FRAME_LENGTHS[opcode];
				if (skipLen !== undefined) {
					offset += skipLen;
				} else {
					offset += 2;
				}
				break;
			}
		}
	}

	return updates;
}

// Minimal Web Bluetooth typings so we don't depend on ambient global types
interface WebBleCharacteristic extends EventTarget {
	value?: DataView;
	properties: { write: boolean; writeWithoutResponse: boolean };
	writeValue(value: BufferSource): Promise<void>;
	writeValueWithoutResponse(value: BufferSource): Promise<void>;
	startNotifications(): Promise<WebBleCharacteristic>;
	stopNotifications(): Promise<WebBleCharacteristic>;
}

interface WebBleService {
	getCharacteristic(uuid: number | string): Promise<WebBleCharacteristic>;
}

interface WebBleGatt {
	connected: boolean;
	connect(): Promise<{ getPrimaryService(uuid: number | string): Promise<WebBleService> }>;
	disconnect(): void;
}

interface WebBleDevice extends EventTarget {
	name?: string;
	gatt?: WebBleGatt;
	watchAdvertisements?(options?: { signal?: AbortSignal }): Promise<void>;
	_hasDisconnectHandler?: boolean;
	_skipNotifications?: boolean;
}

interface WebBluetoothApi {
	requestDevice(options: Record<string, unknown>): Promise<WebBleDevice>;
}

function getBluetooth(): WebBluetoothApi | null {
	if (typeof navigator === "undefined") return null;
	return (navigator as unknown as { bluetooth?: WebBluetoothApi }).bluetooth ?? null;
}

function createEmptyInfo(): PrinterInfo {
	return { battery: null, paper: null, firmware: null, serial: null, cover: null, overheat: null };
}

export class BleTransport implements PrinterTransport {
	readonly kind = "ble" as const;

	private device: WebBleDevice | null = null;
	private writeChar: WebBleCharacteristic | null = null;
	private notifyChar: WebBleCharacteristic | null = null;
	private notificationHandler: ((e: Event) => void) | null = null;
	private connected = false;
	private useWriteWithResponse = false;
	private printerInfo: PrinterInfo = createEmptyInfo();

	onDisconnect: (() => void) | null = null;
	onPrinterInfo: ((field: string, value: unknown, all: PrinterInfo) => void) | null = null;

	static isAvailable(): boolean {
		return getBluetooth() !== null;
	}

	async connect(options: { showAllDevices?: boolean } = {}): Promise<boolean> {
		const bluetooth = getBluetooth();
		if (!bluetooth) {
			throw new Error("Web Bluetooth is not supported in this browser. Use Chrome, Edge, or Chromium.");
		}
		if (this.isConnected()) return true;

		if (this.device) {
			try {
				await this.retry(() => this.connectGatt());
				return true;
			} catch {
				this.device = null;
			}
		}

		for (let attempt = 0; attempt < 3; attempt++) {
			const optionalServices = BLE_CONFIG.ALT_SERVICE_UUIDS;
			if (options.showAllDevices) {
				this.device = await bluetooth.requestDevice({ acceptAllDevices: true, optionalServices });
			} else {
				try {
					this.device = await bluetooth.requestDevice({
						filters: [
							{ namePrefix: "P" },
							{ namePrefix: "A" },
							{ namePrefix: "D" },
							{ namePrefix: "M" },
							{ namePrefix: "Q" },
							{ namePrefix: "T" },
							{ namePrefix: "Phomemo" },
						],
						optionalServices,
					});
				} catch {
					this.device = await bluetooth.requestDevice({ acceptAllDevices: true, optionalServices });
				}
			}

			await this.waitForDeviceReady();

			try {
				await this.retry(() => this.connectGatt());
				return true;
			} catch (err) {
				const message = err instanceof Error ? err.message : String(err);
				if (message.includes("Unsupported")) {
					this.device = null;
					await this.delay(500);
					continue;
				}
				throw err;
			}
		}

		throw new Error("Failed to connect to printer after multiple attempts.");
	}

	private async waitForDeviceReady(timeoutMs = 5000): Promise<void> {
		const device = this.device;
		const watchAdvertisements = device?.watchAdvertisements?.bind(device);
		if (!device || !watchAdvertisements) {
			await this.delay(1500);
			return;
		}

		await new Promise<void>(resolve => {
			const controller = new AbortController();
			let done = false;
			const finish = () => {
				if (done) return;
				done = true;
				clearTimeout(timer);
				controller.abort();
				resolve();
			};
			const timer = setTimeout(finish, timeoutMs);
			device.addEventListener("advertisementreceived", finish, { once: true });
			watchAdvertisements({ signal: controller.signal }).catch(finish);
		});
	}

	private async connectGatt(): Promise<void> {
		if (!this.device?.gatt) throw new Error("Bluetooth GATT unavailable");

		if (!this.device._hasDisconnectHandler) {
			this.device.addEventListener("gattserverdisconnected", () => {
				// Ignore stale disconnect events fired after a reconnect has already succeeded.
				if (this.device?.gatt?.connected) return;
				this.connected = false;
				this.writeChar = null;
				if (this.notifyChar && this.notificationHandler) {
					this.notifyChar.removeEventListener("characteristicvaluechanged", this.notificationHandler);
				}
				this.notifyChar = null;
				this.notificationHandler = null;
				this.printerInfo = createEmptyInfo();
				this.onDisconnect?.();
			});
			this.device._hasDisconnectHandler = true;
		}

		this.connected = false;
		this.writeChar = null;
		this.notifyChar = null;

		const server = await this.device.gatt.connect();
		await this.delay(100);

		let service: WebBleService | null = null;
		let lastErr: unknown = null;
		for (const uuid of BLE_CONFIG.ALT_SERVICE_UUIDS) {
			try {
				service = await server.getPrimaryService(uuid);
				break;
			} catch (e) {
				lastErr = e;
			}
		}
		if (!service) {
			throw new Error(
				`No compatible Bluetooth printer service found${lastErr instanceof Error ? `: ${lastErr.message}` : ""}`,
			);
		}

		this.writeChar = await service.getCharacteristic(BLE_CONFIG.WRITE_CHAR_UUID);
		this.useWriteWithResponse = !this.writeChar.properties.writeWithoutResponse && this.writeChar.properties.write;

		if (!this.device._skipNotifications) {
			try {
				this.notifyChar = await service.getCharacteristic(BLE_CONFIG.NOTIFY_CHAR_UUID);
				await this.notifyChar.startNotifications();
				this.notificationHandler = event => this.handleNotification(event);
				this.notifyChar.addEventListener("characteristicvaluechanged", this.notificationHandler);
			} catch {
				this.notifyChar = null;
				// On Windows, enabling notifications on unbonded printers (e.g. D30) can drop GATT.
				// Reconnect once without notifications so printing still works.
				await this.delay(300);
				if (!this.device.gatt.connected) {
					this.device._skipNotifications = true;
					return this.connectGatt();
				}
			}
		}

		this.connected = true;
	}

	async disconnect(): Promise<void> {
		if (this.notifyChar) {
			try {
				if (this.notificationHandler) {
					this.notifyChar.removeEventListener("characteristicvaluechanged", this.notificationHandler);
				}
				await this.notifyChar.stopNotifications();
			} catch {
				// Ignore cleanup errors
			}
		}
		if (this.device?.gatt?.connected) {
			this.device.gatt.disconnect();
		}
		this.connected = false;
		this.device = null;
		this.writeChar = null;
		this.notifyChar = null;
		this.notificationHandler = null;
		this.printerInfo = createEmptyInfo();
	}

	isConnected(): boolean {
		return this.connected && Boolean(this.device?.gatt?.connected) && this.writeChar !== null;
	}

	getDeviceName(): string {
		return this.device?.name ?? "Unknown";
	}

	async send(data: Uint8Array): Promise<void> {
		if (!this.isConnected() || !this.writeChar) {
			throw new Error("Printer is not connected");
		}
		// Copy slice into a standalone ArrayBuffer so byteOffset never leaks extra bytes
		const buffer = new Uint8Array(data).buffer;
		if (this.useWriteWithResponse) {
			await this.writeChar.writeValue(buffer);
		} else {
			try {
				await this.writeChar.writeValueWithoutResponse(buffer);
			} catch {
				this.useWriteWithResponse = true;
				await this.writeChar.writeValue(buffer);
			}
		}
	}

	async waitForResponse(timeoutMs = 500): Promise<DataView | null> {
		if (!this.notifyChar) {
			await this.delay(timeoutMs);
			return null;
		}
		const notifyChar = this.notifyChar;
		return new Promise(resolve => {
			const handler = (event: Event) => {
				clearTimeout(timer);
				notifyChar.removeEventListener("characteristicvaluechanged", handler);
				const target = event.target as WebBleCharacteristic | null;
				resolve(target?.value ?? null);
			};
			const timer = setTimeout(() => {
				notifyChar.removeEventListener("characteristicvaluechanged", handler);
				resolve(null);
			}, timeoutMs);
			notifyChar.addEventListener("characteristicvaluechanged", handler);
		});
	}

	async waitForPrintComplete(timeoutMs = 30000): Promise<"complete" | "cancelled" | "timeout"> {
		const notifyChar = this.notifyChar;
		if (!notifyChar) {
			await this.delay(timeoutMs);
			return "timeout";
		}

		return new Promise(resolve => {
			let buffer: number[] = [];
			let done = false;

			const finish = (result: "complete" | "cancelled" | "timeout") => {
				if (done) return;
				done = true;
				clearTimeout(timer);
				notifyChar.removeEventListener("characteristicvaluechanged", handler);
				resolve(result);
			};

			const timer = setTimeout(() => finish("timeout"), timeoutMs);

			const handler = (event: Event) => {
				const target = event.target as WebBleCharacteristic | null;
				if (!target?.value) return;
				buffer.push(...dataViewToBytes(target.value));

				for (let i = 0; i + 2 < buffer.length; i++) {
					if (buffer[i] === NOTIFY_FRAME_HEADER && buffer[i + 1] === OPCODE_PRINT_COMPLETE && buffer[i + 2] === 0x0c) {
						finish("complete");
						return;
					}
					if (buffer[i] === NOTIFY_FRAME_HEADER && buffer[i + 1] === OPCODE_PRINT_CANCEL && buffer[i + 2] === 0xb8) {
						finish("cancelled");
						return;
					}
				}

				if (buffer.length > 64) {
					buffer = buffer.slice(-64);
				}
			};

			notifyChar.addEventListener("characteristicvaluechanged", handler);
		});
	}

	delay(ms: number): Promise<void> {
		return new Promise(resolve => setTimeout(resolve, ms));
	}

	async queryAll(): Promise<void> {
		if (!this.isConnected() || !this.notifyChar) return;
		for (const key of CONNECT_QUERY_ORDER) {
			try {
				await this.send(new Uint8Array(QUERY_COMMANDS[key]));
				await this.delay(100);
			} catch {
				// Ignore unsupported queries
			}
		}
	}

	getPrinterInfo(): PrinterInfo {
		return { ...this.printerInfo };
	}

	private async retry<T>(fn: () => Promise<T>): Promise<T> {
		let lastError: unknown;
		for (let attempt = 0; attempt <= BLE_CONFIG.MAX_RETRIES; attempt++) {
			try {
				return await fn();
			} catch (err) {
				lastError = err;
				if (attempt < BLE_CONFIG.MAX_RETRIES) {
					await this.delay(BLE_CONFIG.INITIAL_RETRY_DELAY_MS * 2 ** attempt);
				}
			}
		}
		throw lastError;
	}

	private handleNotification(event: Event): void {
		const target = event.target as WebBleCharacteristic | null;
		if (!target?.value) return;
		const data = dataViewToBytes(target.value);
		const updates = parseBinaryNotifications(data);

		for (const { field, value } of updates) {
			(this.printerInfo as unknown as Record<string, unknown>)[field] = value;
			this.onPrinterInfo?.(field, value, this.getPrinterInfo());
		}
	}
}
