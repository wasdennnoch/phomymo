import type { LabelPreset, PrinterAlignment, PrinterDefinition, TransportKind } from "../types";

interface DensityPreset {
	readonly densityLevels: number;
	readonly defaultDensity: number;
	readonly densityLabels: readonly string[];
}

export const DENSITY_3: DensityPreset = {
	densityLevels: 3,
	defaultDensity: 2,
	densityLabels: ["Light", "Normal", "Dark"],
};

const DENSITY_4: DensityPreset = {
	densityLevels: 4,
	defaultDensity: 2,
	densityLabels: ["Light", "Normal", "Dark", "Extra Dark"],
};

export const DENSITY_5: DensityPreset = {
	densityLevels: 5,
	defaultDensity: 3,
	densityLabels: ["Lightest", "Light", "Normal", "Dark", "Darkest"],
};

export const DENSITY_6: DensityPreset = {
	densityLevels: 6,
	defaultDensity: 4,
	densityLabels: ["Level 1", "Level 2", "Level 3", "Level 4", "Level 5", "Level 6"],
};

const DENSITY_7: DensityPreset = {
	densityLevels: 7,
	defaultDensity: 7,
	densityLabels: ["Level 1", "Level 2", "Level 3", "Level 4", "Level 5", "Level 6", "Level 7"],
};

export const DENSITY_VALUES_1_TO_5 = [1, 2, 3, 4, 5] as const;
export const DENSITY_VALUES_1_TO_6 = [1, 2, 3, 4, 5, 6] as const;

const DENSITY_8: DensityPreset = {
	densityLevels: 8,
	defaultDensity: 6,
	densityLabels: ["Very Light", "Light", "Light-Medium", "Medium", "Medium-Dark", "Dark", "Very Dark", "Maximum"],
};

export const DENSITY_15: DensityPreset = {
	densityLevels: 15,
	defaultDensity: 8,
	densityLabels: Array.from({ length: 15 }, (_, i) => `Level ${i + 1}`),
};

export const DENSITY_VALUES_1_TO_15 = Array.from({ length: 15 }, (_, i) => i + 1);

function expandDensity(preset: DensityPreset) {
	return {
		densityLevels: preset.densityLevels,
		defaultDensity: preset.defaultDensity,
		densityLabels: [...preset.densityLabels],
	};
}

interface BasePrinterInput {
	id: string;
	name: string;
	group?: string;
	description: string;
	dpi?: number;
	namePatterns: string[];
	presets: LabelPreset[];
	defaultPresetId: string;
	density?: DensityPreset;
	transports?: TransportKind[];
}

interface TapePrinterInput extends BasePrinterInput {
	widthBytes: number;
	maxPrintWidthMm: number;
	tapeWidthsMm: number[];
	defaultTapeWidthMm: number;
	tape?: PrinterDefinition["tape"];
}

export function defineTapePrinter(input: TapePrinterInput): PrinterDefinition {
	return {
		id: input.id,
		name: input.name,
		group: input.group ?? "Tape Printers",
		description: input.description,
		protocol: "p12",
		dpi: input.dpi ?? 203,
		widthBytes: input.widthBytes,
		maxPrintWidthMm: input.maxPrintWidthMm,
		alignment: "center",
		...expandDensity(input.density ?? DENSITY_3),
		rotated: true,
		supportsContinuous: true,
		supportsAutoWidth: true,
		supportsLeadMargin: true,
		supportsFeedControl: true,
		alignRasterToHead: false,
		transports: input.transports ?? ["ble"],
		tapeWidthsMm: input.tapeWidthsMm,
		defaultTapeWidthMm: input.defaultTapeWidthMm,
		namePatterns: input.namePatterns,
		defaultPresetId: input.defaultPresetId,
		presets: input.presets,
		tape: input.tape,
	};
}

interface DSeriesPrinterInput extends BasePrinterInput {
	widthBytes: number | null;
	maxPrintWidthMm: number;
	tapeWidthsMm: number[];
	defaultTapeWidthMm: number;
	dSeries: NonNullable<PrinterDefinition["dSeries"]>;
}

export function defineDSeriesPrinter(input: DSeriesPrinterInput): PrinterDefinition {
	return {
		id: input.id,
		name: input.name,
		group: input.group ?? "D-Series",
		description: input.description,
		protocol: "d-series",
		dpi: input.dpi ?? 203,
		widthBytes: input.widthBytes,
		maxPrintWidthMm: input.maxPrintWidthMm,
		alignment: "center",
		...expandDensity(input.density ?? DENSITY_3),
		rotated: true,
		supportsContinuous: true,
		supportsAutoWidth: true,
		supportsLeadMargin: true,
		supportsFeedControl: true,
		alignRasterToHead: false,
		supportedMediaTypes: ["gap", "black-mark", "continuous", "transparent"],
		transports: input.transports ?? ["ble"],
		tapeWidthsMm: input.tapeWidthsMm,
		defaultTapeWidthMm: input.defaultTapeWidthMm,
		namePatterns: input.namePatterns,
		defaultPresetId: input.defaultPresetId,
		presets: input.presets,
		dSeries: input.dSeries,
	};
}

interface MSeriesPrinterInput extends BasePrinterInput {
	group: string;
	widthBytes: number;
	maxPrintWidthMm: number;
	alignment: PrinterAlignment;
	mSeries: NonNullable<PrinterDefinition["mSeries"]>;
}

export function defineMSeriesPrinter(input: MSeriesPrinterInput): PrinterDefinition {
	return {
		id: input.id,
		name: input.name,
		group: input.group,
		description: input.description,
		protocol: "m110",
		dpi: input.dpi ?? 203,
		widthBytes: input.widthBytes,
		maxPrintWidthMm: input.maxPrintWidthMm,
		alignment: input.alignment,
		...expandDensity(input.density ?? DENSITY_3),
		rotated: false,
		supportsContinuous: true,
		supportsAutoWidth: false,
		supportsLeadMargin: false,
		supportsFeedControl: false,
		alignRasterToHead: !input.mSeries.useLeftOffset,
		supportedMediaTypes: ["gap", "black-mark", "continuous", "transparent"],
		maxSpeed: 5,
		transports: input.transports ?? ["ble", "usb"],
		tapeWidthsMm: null,
		defaultTapeWidthMm: null,
		namePatterns: input.namePatterns,
		defaultPresetId: input.defaultPresetId,
		presets: input.presets,
		mSeries: input.mSeries,
	};
}

interface PocketPrinterInput extends BasePrinterInput {
	widthBytes: number;
	maxPrintWidthMm: number;
	alignment: PrinterAlignment;
	supportsContinuous?: boolean;
	supportsFeedControl?: boolean;
	pocket: NonNullable<PrinterDefinition["pocket"]>;
}

export function definePocketPrinter(input: PocketPrinterInput): PrinterDefinition {
	const supportsContinuous = input.supportsContinuous ?? true;
	return {
		id: input.id,
		name: input.name,
		group: input.group ?? "M02 / Mini Printers",
		description: input.description,
		protocol: "m02",
		dpi: input.dpi ?? 203,
		widthBytes: input.widthBytes,
		maxPrintWidthMm: input.maxPrintWidthMm,
		alignment: input.alignment,
		...expandDensity(input.density ?? DENSITY_4),
		rotated: false,
		supportsContinuous,
		supportsAutoWidth: false,
		supportsLeadMargin: false,
		supportsFeedControl: input.supportsFeedControl ?? supportsContinuous,
		alignRasterToHead: true,
		supportedMediaTypes: input.group === "Portable A4 Printers" ? ["black-mark", "continuous"] : undefined,
		transports: input.transports ?? ["ble"],
		tapeWidthsMm: null,
		defaultTapeWidthMm: null,
		namePatterns: input.namePatterns,
		defaultPresetId: input.defaultPresetId,
		presets: input.presets,
		pocket: {
			...input.pocket,
			supportsSensorToggle: input.pocket.supportsSensorToggle ?? input.group === "Portable A4 Printers",
		},
	};
}

interface TsplPrinterInput extends BasePrinterInput {
	widthBytes: number;
	maxPrintWidthMm: number;
	tspl: NonNullable<PrinterDefinition["tspl"]>;
}

export function defineTsplPrinter(input: TsplPrinterInput): PrinterDefinition {
	return {
		id: input.id,
		name: input.name,
		group: input.group ?? "Shipping Printers",
		description: input.description,
		protocol: "tspl",
		queryMode: "tspl",
		dpi: input.dpi ?? 203,
		widthBytes: input.widthBytes,
		maxPrintWidthMm: input.maxPrintWidthMm,
		alignment: "center",
		...expandDensity(input.density ?? DENSITY_8),
		rotated: false,
		supportsContinuous: false,
		supportsAutoWidth: false,
		supportsLeadMargin: false,
		supportsFeedControl: false,
		alignRasterToHead: false,
		supportedMediaTypes: ["gap", "black-mark", "continuous"],
		maxSpeed: 8,
		supportsCalibration: true,
		transports: input.transports ?? ["ble", "usb"],
		tapeWidthsMm: null,
		defaultTapeWidthMm: null,
		namePatterns: input.namePatterns,
		defaultPresetId: input.defaultPresetId,
		presets: input.presets,
		tspl: input.tspl,
	};
}

interface LabelifeEscPosPrinterInput extends BasePrinterInput {
	widthBytes: number;
	maxPrintWidthMm: number;
	labelifeEscPos: NonNullable<PrinterDefinition["labelifeEscPos"]>;
}

export function defineLabelifeEscPosPrinter(input: LabelifeEscPosPrinterInput): PrinterDefinition {
	return {
		id: input.id,
		name: input.name,
		group: input.group ?? "Wide-Format Printers",
		description: input.description,
		protocol: "labelife-escpos",
		dpi: input.dpi ?? 203,
		widthBytes: input.widthBytes,
		maxPrintWidthMm: input.maxPrintWidthMm,
		alignment: "center",
		...expandDensity(input.density ?? DENSITY_15),
		rotated: false,
		supportsContinuous: true,
		supportsAutoWidth: false,
		supportsLeadMargin: false,
		supportsFeedControl: false,
		alignRasterToHead: true,
		supportedMediaTypes: ["gap", "black-mark", "continuous"],
		maxSpeed: 5,
		transports: input.transports ?? ["ble", "usb"],
		tapeWidthsMm: null,
		defaultTapeWidthMm: null,
		namePatterns: input.namePatterns,
		defaultPresetId: input.defaultPresetId,
		presets: input.presets,
		labelifeEscPos: input.labelifeEscPos,
	};
}

interface M660PrinterInput extends BasePrinterInput {
	widthBytes: number;
	maxPrintWidthMm: number;
}

export function defineM660Printer(input: M660PrinterInput): PrinterDefinition {
	return {
		id: input.id,
		name: input.name,
		group: input.group ?? "Wide-Format Printers",
		description: input.description,
		protocol: "m660",
		dpi: input.dpi ?? 300,
		widthBytes: input.widthBytes,
		maxPrintWidthMm: input.maxPrintWidthMm,
		alignment: "center",
		...expandDensity(input.density ?? DENSITY_7),
		rotated: false,
		supportsContinuous: false,
		supportsAutoWidth: false,
		supportsLeadMargin: false,
		supportsFeedControl: false,
		alignRasterToHead: true,
		transports: input.transports ?? ["ble", "usb"],
		tapeWidthsMm: null,
		defaultTapeWidthMm: null,
		namePatterns: input.namePatterns,
		defaultPresetId: input.defaultPresetId,
		presets: input.presets,
	};
}
