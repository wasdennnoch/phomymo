import { buildTapePresets } from "../presets";
import type { PrinterDefinition } from "../types";
import { defineTapePrinter } from "./helpers";

export const TAPE_PRINTERS: PrinterDefinition[] = [
	defineTapePrinter({
		id: "p12",
		name: "P12 / P12 Pro",
		description: "12mm continuous tape label maker (203 DPI)",
		widthBytes: 12,
		maxPrintWidthMm: 12,
		tapeWidthsMm: [12],
		defaultTapeWidthMm: 12,
		namePatterns: [
			"P12 PRO",
			"P12PRO",
			"P12",
			"Q037",
			"Q090",
			"Q091",
			"Q094",
			"Q112",
			"Q113",
			"Q129",
			"Q245",
			"Q534",
			"Q905",
			"Q906",
			"Q930",
		],
		defaultPresetId: "continuous",
		presets: buildTapePresets([12]),
	}),
];
