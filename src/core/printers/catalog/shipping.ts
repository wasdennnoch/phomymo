import { D520_PRESETS, PM241_PRESETS } from "../presets";
import type { PrinterDefinition } from "../types";
import { defineTsplPrinter } from "./helpers";

export const SHIPPING_PRINTERS: PrinterDefinition[] = [
	defineTsplPrinter({
		id: "pm241",
		name: "PM-241 / PM-241-BT",
		description: "4-inch shipping & barcode printer, 25-108mm TSPL (203 DPI, USB/BLE)",
		widthBytes: 108,
		maxPrintWidthMm: 108,
		transports: ["usb", "ble"],
		namePatterns: ["QR380A-241Z", "QR380A-241", "PM-241Z-BT", "PM-241Z", "PM-241", "PM241", "PM 241"],
		defaultPresetId: "102x152",
		presets: PM241_PRESETS,
		tspl: { gapMm: 3, bitmapMode: "auto" },
	}),
	defineTsplPrinter({
		id: "d520",
		name: "D520",
		description: "4-inch shipping & square label printer, 20-108mm TSPL (203 DPI, BLE/USB)",
		widthBytes: 108,
		maxPrintWidthMm: 108,
		transports: ["ble", "usb"],
		namePatterns: ["D520BT-Z", "D520"],
		defaultPresetId: "102x152",
		presets: D520_PRESETS,
		tspl: { gapMm: 3, bitmapMode: 4 },
	}),
];
