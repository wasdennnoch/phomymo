import type { PrinterInfo } from "./types";

export const NOTIFY_FRAME_HEADER = 0x1a;
export const OPCODE_PRINT_CANCEL = 0x0b;
export const OPCODE_PRINT_COMPLETE = 0x0f;
export const OPCODE_PACKETS_PER_TOKEN = 0x36;
export const TSPL_PREFIX = "SSS";

const OPCODE_TEMPERATURE = 0x03;
const OPCODE_BATTERY = 0x04;
const OPCODE_COVER = 0x05;
const OPCODE_PAPER = 0x06;
const OPCODE_FIRMWARE = 0x07;
const OPCODE_SERIAL = 0x08;
const OPCODE_CAPABILITIES = 0x3b;

const TSPL_SEPARATOR_REGEX = /[: ]/;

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

export interface NotificationUpdate {
	field: keyof PrinterInfo;
	value: PrinterInfo[keyof PrinterInfo];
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

export function parseBinaryNotifications(data: Uint8Array): NotificationUpdate[] {
	const updates: NotificationUpdate[] = [];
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
				offset += skipLen ?? 2;
				break;
			}
		}
	}

	return updates;
}

export function parseTsplNotificationLine(rawLine: string): NotificationUpdate | null {
	const line = rawLine.trim();
	if (!line.startsWith(TSPL_PREFIX)) return null;

	const body = line.slice(TSPL_PREFIX.length);
	const sepIdx = body.search(TSPL_SEPARATOR_REGEX);
	if (sepIdx === -1) return null;

	const cmd = body.slice(0, sepIdx).toUpperCase();
	const val = body.slice(sepIdx + 1).trim();
	if (!val) return null;

	switch (cmd) {
		case "GETPAPER":
			return { field: "paper", value: val.toUpperCase() === "YES" ? "ok" : "out" };
		case "GETCAP":
			return { field: "cover", value: val.toUpperCase() === "OPEN" ? "open" : "closed" };
		case "GETTEMP":
			return { field: "overheat", value: val.toUpperCase() === "ALARM" };
		case "GETSN":
			return { field: "serial", value: val };
		case "GETVERSION":
			return { field: "firmware", value: val };
		case "GETBMAPMODE": {
			const mode = Number.parseInt(val, 10);
			return Number.isNaN(mode) ? null : { field: "bitmapMode", value: mode };
		}
		default:
			return null;
	}
}
