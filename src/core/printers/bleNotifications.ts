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
const OPCODE_AUTO_POWER_OFF = 0x09;
const OPCODE_REMAINING_LABELS = 0x15;
const OPCODE_RIBBON = 0x20;
const OPCODE_CONSUMABLE_ID = 0x31;
const OPCODE_CHARGING = 0x35;
const OPCODE_CAPABILITIES = 0x3b;
const OPCODE_ENCRYPTED_CONSUMABLE_1 = 0x40;
const OPCODE_ENCRYPTED_CONSUMABLE_2 = 0x64;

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
const CANCEL_CONFIRMED = 0xb8;
const CHARGING_ACTIVE = 0x02;

const FIRMWARE_BYTE_LENGTH = 3;
const SERIAL_BYTE_LENGTH = 15;
const CAPABILITIES_MIN_FRAME_LENGTH = 6;
const RFID_COUNT_FRAME_LENGTH = 5;
const ENCRYPTED_CONSUMABLE_FRAME_LENGTH = 16;

const FIXED_SKIP_FRAME_LENGTHS: Record<number, number | undefined> = {
	0x0b: 3, // Print cancelled
	0x0c: 3, // Media type
	0x0e: 3, // Cutter switch
	0x0f: 3, // Print result
	0x16: 3, // Chip type (T02)
	0x17: 3, // Chip type
	0x1d: 3, // Work state
	0x34: 3, // AT mode status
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
			case OPCODE_RIBBON: {
				if (payloadStart >= data.length) return updates;
				const val = data[payloadStart];
				updates.push({ field: "ribbonError", value: val === 1 || val === 3 });
				offset += 3;
				break;
			}
			case OPCODE_CHARGING: {
				if (payloadStart >= data.length) return updates;
				updates.push({ field: "charging", value: data[payloadStart] === CHARGING_ACTIVE });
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
			case OPCODE_AUTO_POWER_OFF: {
				if (payloadStart >= data.length) return updates;
				updates.push({ field: "autoPowerOffMinutes", value: data[payloadStart] });
				offset += 3;
				break;
			}
			case OPCODE_REMAINING_LABELS: {
				if (offset + RFID_COUNT_FRAME_LENGTH > data.length) return updates;
				const remaining = (data[payloadStart + 1] << 8) | data[payloadStart + 2];
				updates.push({ field: "remainingLabels", value: remaining });
				offset += RFID_COUNT_FRAME_LENGTH;
				break;
			}
			case OPCODE_CONSUMABLE_ID: {
				if (offset + RFID_COUNT_FRAME_LENGTH > data.length) return updates;
				const rawId = (data[payloadStart + 1] << 8) | data[payloadStart + 2];
				updates.push({ field: "consumableId", value: String(rawId).padStart(5, "0") });
				offset += RFID_COUNT_FRAME_LENGTH;
				break;
			}
			case OPCODE_ENCRYPTED_CONSUMABLE_1:
			case OPCODE_ENCRYPTED_CONSUMABLE_2: {
				if (offset + ENCRYPTED_CONSUMABLE_FRAME_LENGTH > data.length) return updates;
				const payload = data.subarray(payloadStart, offset + ENCRYPTED_CONSUMABLE_FRAME_LENGTH);
				const isAllZero = payload.every(byte => byte === 0);
				updates.push({ field: "consumableError", value: isAllZero });
				offset += ENCRYPTED_CONSUMABLE_FRAME_LENGTH;
				break;
			}
			case OPCODE_CAPABILITIES: {
				if (offset + CAPABILITIES_MIN_FRAME_LENGTH > data.length) return updates;
				const d0 = data[payloadStart];
				const d1 = data[payloadStart + 1];
				updates.push({ field: "supportsGrayscale", value: (d0 & 0x04) !== 0 });
				updates.push({ field: "noPrintWhileCharging", value: (d1 & 0x02) !== 0 });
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

export function hasPrintCancelledFrame(data: Uint8Array): boolean {
	for (let i = 0; i + 2 < data.length; i++) {
		if (data[i] === NOTIFY_FRAME_HEADER && data[i + 1] === OPCODE_PRINT_CANCEL && data[i + 2] === CANCEL_CONFIRMED) {
			return true;
		}
	}
	return false;
}

export function getHardwareAbortReason(updates: readonly NotificationUpdate[]): string | null {
	for (const { field, value } of updates) {
		if (field === "cover" && value === "open") return "Printer cover is open";
		if (field === "paper" && value === "out") return "Printer is out of paper";
		if (field === "overheat" && value === true) return "Print head is overheated";
		if (field === "ribbonError" && value === true) return "Ribbon error detected";
	}
	return null;
}

export function getBlockingPrinterFault(info: PrinterInfo, options?: { ignorePaperOut?: boolean }): string | null {
	if (info.cover === "open") return "Printer cover is open";
	if (info.overheat === true) return "Print head is overheated";
	if (info.ribbonError === true) return "Ribbon error detected";
	if (info.consumableError === true) return "Consumable error: check or replace label roll";
	if (!options?.ignorePaperOut && info.paper === "out") return "Printer is out of paper";
	if (info.noPrintWhileCharging && info.charging) return "Unplug the charger before printing on this printer";
	return null;
}

export function getPrinterAlertLevel(info: PrinterInfo): {
	level: "none" | "warning" | "error";
	summary: string | null;
} {
	if (info.cover === "open") return { level: "error", summary: "Printer cover is open" };
	if (info.overheat === true) return { level: "error", summary: "Print head is overheated" };
	if (info.ribbonError === true) return { level: "error", summary: "Ribbon error detected" };
	if (info.consumableError === true) {
		return { level: "error", summary: "Consumable error: check or replace label roll" };
	}
	if (info.paper === "out") return { level: "error", summary: "Printer is out of paper" };
	if (info.noPrintWhileCharging && info.charging) {
		return { level: "warning", summary: "Unplug the charger before printing on this printer" };
	}
	if (info.battery !== null && (info.battery < 0 || info.battery <= 10)) {
		return {
			level: "warning",
			summary: info.battery < 0 ? "Printer battery error" : `Printer battery low (${info.battery}%)`,
		};
	}
	return { level: "none", summary: null };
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
		case "GETPAPERCAPACITY": {
			if (val.toUpperCase() === "ERR") {
				return { field: "consumableError", value: true };
			}
			const count = Number.parseInt(val, 10);
			if (Number.isNaN(count)) return null;
			return count <= 0 ? { field: "consumableError", value: true } : { field: "remainingLabels", value: count };
		}
		default:
			return null;
	}
}

export function parseTsplPrintState(rawLine: string): "complete" | "busy" | "paused" | null {
	const line = rawLine.trim();
	if (!line.startsWith(TSPL_PREFIX)) return null;

	const body = line.slice(TSPL_PREFIX.length);
	const sepIdx = body.search(TSPL_SEPARATOR_REGEX);
	if (sepIdx === -1) return null;

	const cmd = body.slice(0, sepIdx).toUpperCase();
	if (cmd !== "GETPRINTING") return null;

	const val = body
		.slice(sepIdx + 1)
		.trim()
		.toUpperCase();
	if (val === "DONE") return "complete";
	if (val === "DOING") return "busy";
	if (val === "PAUSE") return "paused";
	return null;
}
