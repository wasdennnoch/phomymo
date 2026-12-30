import { buildTapePresets, D50_PRESETS, D_SERIES_PRESETS } from "../presets";
import type { PrinterDefinition } from "../types";
import { defineDSeriesPrinter } from "./helpers";

export const D_SERIES_PRINTERS: PrinterDefinition[] = [
	defineDSeriesPrinter({
		id: "a30",
		name: "A30",
		group: "Tape Printers",
		description: "12-15mm die-cut & continuous tape, 12mm print head (203 DPI)",
		widthBytes: 12,
		maxPrintWidthMm: 15,
		tapeWidthsMm: [12, 14, 15],
		defaultTapeWidthMm: 15,
		namePatterns: ["A30S", "A30", "Q294"],
		defaultPresetId: "continuous-15",
		presets: buildTapePresets([12, 14, 15]),
		dSeries: { headBytes: 12, continuousFeedLines: 0x0c, continuousPadMm: 7, feedOnceAtEnd: true },
	}),
	defineDSeriesPrinter({
		id: "d-series",
		name: "D30 / D35 / Q30 / Q30S",
		description: "Smart mini label makers, 6-15mm die-cut & continuous tape (203 DPI)",
		widthBytes: null,
		maxPrintWidthMm: 15,
		tapeWidthsMm: [6, 12, 14, 15],
		defaultTapeWidthMm: 12,
		namePatterns: ["D30S", "D30AT", "D30", "CNL-D35", "D35", "Q30S", "Q30", "Q018", "Q082", "Q163"],
		defaultPresetId: "40x12",
		presets: D_SERIES_PRESETS,
		dSeries: { headBytes: 12, continuousFeedLines: 0x17 },
	}),
	defineDSeriesPrinter({
		id: "d50",
		name: "D50",
		description: "Wide D-series label maker, 16-24mm die-cut & continuous tape (180 DPI)",
		dpi: 180,
		widthBytes: null,
		maxPrintWidthMm: 24,
		tapeWidthsMm: [16, 20, 24],
		defaultTapeWidthMm: 24,
		namePatterns: ["D50", "P50"],
		defaultPresetId: "50x24",
		presets: D50_PRESETS,
		dSeries: { headBytes: 24, continuousFeedLines: 0x11 },
	}),
];
