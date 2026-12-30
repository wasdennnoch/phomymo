import type { LabelPreset } from "./types";

export function buildTapePresets(tapeWidthsMm: number[]): LabelPreset[] {
	const presets: LabelPreset[] = [];
	const sorted = [...tapeWidthsMm].sort((a, b) => b - a);

	for (const h of sorted) {
		presets.push({
			id: sorted.length === 1 ? "continuous" : `continuous-${h}`,
			label: `Continuous (${h}mm)`,
			widthMm: 40,
			heightMm: h,
			shape: "rect",
			continuous: true,
			autoWidth: true,
			group: "Continuous Tape",
		});
	}

	for (const h of sorted) {
		const widths = [40, 30, 22, h];
		for (const w of widths) {
			presets.push({
				id: `${w}x${h}`,
				label: `${w} × ${h} mm`,
				widthMm: w,
				heightMm: h,
				shape: "rect",
				continuous: true,
				autoWidth: false,
				group: `${h}mm Tape`,
			});
		}
	}

	return presets;
}

export const D_SERIES_PRESETS: LabelPreset[] = [
	{
		id: "continuous-12",
		label: "Continuous (12mm)",
		widthMm: 40,
		heightMm: 12,
		shape: "rect",
		continuous: true,
		autoWidth: true,
		group: "Continuous Tape",
	},
	{
		id: "continuous-15",
		label: "Continuous (15mm)",
		widthMm: 40,
		heightMm: 15,
		shape: "rect",
		continuous: true,
		autoWidth: true,
		group: "Continuous Tape",
	},
	{
		id: "continuous-6",
		label: "Continuous (6mm)",
		widthMm: 40,
		heightMm: 6,
		shape: "rect",
		continuous: true,
		autoWidth: true,
		group: "Continuous Tape",
	},
	{
		id: "40x12",
		label: "40 × 12 mm",
		widthMm: 40,
		heightMm: 12,
		shape: "rect",
		continuous: false,
		autoWidth: false,
		group: "Die-Cut Labels",
	},
	{
		id: "30x12",
		label: "30 × 12 mm",
		widthMm: 30,
		heightMm: 12,
		shape: "rect",
		continuous: false,
		autoWidth: false,
		group: "Die-Cut Labels",
	},
	{
		id: "22x12",
		label: "22 × 12 mm",
		widthMm: 22,
		heightMm: 12,
		shape: "rect",
		continuous: false,
		autoWidth: false,
		group: "Die-Cut Labels",
	},
	{
		id: "12x12",
		label: "12 × 12 mm",
		widthMm: 12,
		heightMm: 12,
		shape: "rect",
		continuous: false,
		autoWidth: false,
		group: "Die-Cut Labels",
	},
	{
		id: "30x14",
		label: "30 × 14 mm",
		widthMm: 30,
		heightMm: 14,
		shape: "rect",
		continuous: false,
		autoWidth: false,
		group: "Die-Cut Labels",
	},
	{
		id: "22x14",
		label: "22 × 14 mm",
		widthMm: 22,
		heightMm: 14,
		shape: "rect",
		continuous: false,
		autoWidth: false,
		group: "Die-Cut Labels",
	},
	{
		id: "40x15",
		label: "40 × 15 mm",
		widthMm: 40,
		heightMm: 15,
		shape: "rect",
		continuous: false,
		autoWidth: false,
		group: "Die-Cut Labels",
	},
	{
		id: "30x15",
		label: "30 × 15 mm",
		widthMm: 30,
		heightMm: 15,
		shape: "rect",
		continuous: false,
		autoWidth: false,
		group: "Die-Cut Labels",
	},
	{
		id: "40x6",
		label: "40 × 6 mm",
		widthMm: 40,
		heightMm: 6,
		shape: "rect",
		continuous: false,
		autoWidth: false,
		group: "Die-Cut Labels",
	},
	{
		id: "22x6",
		label: "22 × 6 mm",
		widthMm: 22,
		heightMm: 6,
		shape: "rect",
		continuous: false,
		autoWidth: false,
		group: "Die-Cut Labels",
	},
	{
		id: "14mm-round",
		label: "14 mm Round",
		widthMm: 14,
		heightMm: 14,
		shape: "round",
		continuous: false,
		autoWidth: false,
		group: "Round Labels",
	},
	{
		id: "40x12-cont",
		label: "40 × 12 mm (Continuous)",
		widthMm: 40,
		heightMm: 12,
		shape: "rect",
		continuous: true,
		autoWidth: false,
		group: "Fixed Continuous",
	},
	{
		id: "30x12-cont",
		label: "30 × 12 mm (Continuous)",
		widthMm: 30,
		heightMm: 12,
		shape: "rect",
		continuous: true,
		autoWidth: false,
		group: "Fixed Continuous",
	},
	{
		id: "22x12-cont",
		label: "22 × 12 mm (Continuous)",
		widthMm: 22,
		heightMm: 12,
		shape: "rect",
		continuous: true,
		autoWidth: false,
		group: "Fixed Continuous",
	},
	{
		id: "40x15-cont",
		label: "40 × 15 mm (Continuous)",
		widthMm: 40,
		heightMm: 15,
		shape: "rect",
		continuous: true,
		autoWidth: false,
		group: "Fixed Continuous",
	},
	{
		id: "30x15-cont",
		label: "30 × 15 mm (Continuous)",
		widthMm: 30,
		heightMm: 15,
		shape: "rect",
		continuous: true,
		autoWidth: false,
		group: "Fixed Continuous",
	},
];

export const D50_PRESETS: LabelPreset[] = [
	{
		id: "continuous-24",
		label: "Continuous (24mm)",
		widthMm: 50,
		heightMm: 24,
		shape: "rect",
		continuous: true,
		autoWidth: true,
		group: "Continuous Tape",
	},
	{
		id: "continuous-20",
		label: "Continuous (20mm)",
		widthMm: 50,
		heightMm: 20,
		shape: "rect",
		continuous: true,
		autoWidth: true,
		group: "Continuous Tape",
	},
	{
		id: "continuous-16",
		label: "Continuous (16mm)",
		widthMm: 40,
		heightMm: 16,
		shape: "rect",
		continuous: true,
		autoWidth: true,
		group: "Continuous Tape",
	},
	{
		id: "50x24",
		label: "50 × 24 mm",
		widthMm: 50,
		heightMm: 24,
		shape: "rect",
		continuous: false,
		autoWidth: false,
		group: "Die-Cut Labels",
	},
	{
		id: "40x24",
		label: "40 × 24 mm",
		widthMm: 40,
		heightMm: 24,
		shape: "rect",
		continuous: false,
		autoWidth: false,
		group: "Die-Cut Labels",
	},
	{
		id: "50x20",
		label: "50 × 20 mm",
		widthMm: 50,
		heightMm: 20,
		shape: "rect",
		continuous: false,
		autoWidth: false,
		group: "Die-Cut Labels",
	},
	{
		id: "40x20",
		label: "40 × 20 mm",
		widthMm: 40,
		heightMm: 20,
		shape: "rect",
		continuous: false,
		autoWidth: false,
		group: "Die-Cut Labels",
	},
	{
		id: "40x16",
		label: "40 × 16 mm",
		widthMm: 40,
		heightMm: 16,
		shape: "rect",
		continuous: false,
		autoWidth: false,
		group: "Die-Cut Labels",
	},
];

// M110/M200/M220/M250/M260 hardware paper guides support 20mm minimum roll width.
const M_SERIES_RECT_SIZES: [number, number][] = [
	[40, 30],
	[40, 20],
	[50, 30],
	[50, 40],
	[50, 25],
	[50, 80],
	[60, 40],
	[40, 60],
	[30, 20],
	[30, 40],
	[25, 50],
	[20, 30],
	[20, 10],
	[75, 50],
	[100, 50],
	[100, 100],
];

const M_SERIES_ROUND_DIAMETERS = [20, 30, 40, 50] as const;

export function buildMSeriesPresets(maxPrintWidthMm: number): LabelPreset[] {
	const rectPresets: LabelPreset[] = M_SERIES_RECT_SIZES.filter(([w]) => w <= maxPrintWidthMm).map(([w, h]) => ({
		id: `${w}x${h}`,
		label: `${w} × ${h} mm`,
		widthMm: w,
		heightMm: h,
		shape: "rect",
		continuous: false,
		autoWidth: false,
		group: "Rectangular Labels",
	}));

	const roundPresets: LabelPreset[] = M_SERIES_ROUND_DIAMETERS.filter(d => d <= maxPrintWidthMm).map(d => ({
		id: `${d}mm-round`,
		label: `${d} mm Round`,
		widthMm: d,
		heightMm: d,
		shape: "round",
		continuous: false,
		autoWidth: false,
		group: "Round Labels",
	}));

	const continuousRollPresets: LabelPreset[] = [50, 80].map(h => ({
		id: `${maxPrintWidthMm}x${h}-cont`,
		label: `${maxPrintWidthMm} × ${h} mm (Roll)`,
		widthMm: maxPrintWidthMm,
		heightMm: h,
		shape: "rect",
		continuous: true,
		autoWidth: false,
		group: "Continuous Roll",
	}));

	return [...rectPresets, ...roundPresets, ...continuousRollPresets];
}

/**
 * Continuous vertical paper roll presets for pocket sticker/note printers (M02, M03, T02, M04S).
 */
export function buildRollPaperPresets(
	rollWidthMm: number,
	heightsMm: number[],
	options?: { widthBytes?: number; group?: string },
): LabelPreset[] {
	return heightsMm.map(h => ({
		id: `${rollWidthMm}x${h}`,
		label: `${rollWidthMm} × ${h} mm`,
		widthMm: rollWidthMm,
		heightMm: h,
		shape: "rect",
		continuous: true,
		autoWidth: false,
		widthBytes: options?.widthBytes,
		group: options?.group ?? `${rollWidthMm}mm Paper Roll`,
	}));
}

export const M02_PRO_PRESETS: LabelPreset[] = [
	...buildRollPaperPresets(53, [30, 50, 80, 100]),
	...buildRollPaperPresets(25, [50, 80]),
	...buildRollPaperPresets(15, [50, 80]),
];

export const M03_PRESETS: LabelPreset[] = [
	...buildRollPaperPresets(53, [30, 50, 80, 100], { widthBytes: 54, group: "53mm Paper Roll" }),
	...buildRollPaperPresets(72, [50, 80, 120], { widthBytes: 72, group: "80mm Paper Roll (72mm print)" }),
];

export const M03S_PRESETS: LabelPreset[] = [
	...buildRollPaperPresets(53, [30, 50, 80, 100], { widthBytes: 72, group: "53mm Paper Roll" }),
	...buildRollPaperPresets(72, [50, 80, 120], { widthBytes: 108, group: "80mm Paper Roll (72mm print)" }),
];

export const M04S_PRESETS: LabelPreset[] = [
	...buildRollPaperPresets(53, [30, 50, 80, 100], { widthBytes: 75, group: "53mm Paper Roll" }),
	...buildRollPaperPresets(80, [50, 80, 120], { widthBytes: 112, group: "80mm Paper Roll" }),
	...buildRollPaperPresets(110, [60, 100, 150], { widthBytes: 154, group: "110mm Paper Roll" }),
	...buildRollPaperPresets(15, [30, 50, 80], { widthBytes: 22, group: "15mm Paper Roll" }),
];

export const M04_203_PRESETS: LabelPreset[] = [
	...buildRollPaperPresets(53, [30, 50, 80, 100], { widthBytes: 54, group: "53mm Paper Roll" }),
	...buildRollPaperPresets(80, [50, 80, 120], { widthBytes: 72, group: "80mm Paper Roll" }),
	...buildRollPaperPresets(110, [60, 100, 150], { widthBytes: 104, group: "110mm Paper Roll" }),
];

export function buildA4Presets(options?: { includeRolls?: boolean; dpi?: 203 | 300 }): LabelPreset[] {
	const is300 = (options?.dpi ?? 203) === 300;
	const sheets: LabelPreset[] = [
		{
			id: "a4",
			label: "A4 (210 × 297 mm)",
			widthMm: 210,
			heightMm: 297,
			shape: "rect",
			continuous: false,
			autoWidth: false,
			group: "Standard Sheets",
		},
		{
			id: "letter",
			label: "US Letter (216 × 279 mm)",
			widthMm: 216,
			heightMm: 279,
			shape: "rect",
			continuous: false,
			autoWidth: false,
			group: "Standard Sheets",
		},
		{
			id: "b5",
			label: "B5 (176 × 250 mm)",
			widthMm: 176,
			heightMm: 250,
			shape: "rect",
			continuous: false,
			autoWidth: false,
			group: "Standard Sheets",
		},
		{
			id: "a5",
			label: "A5 (148 × 210 mm)",
			widthMm: 148,
			heightMm: 210,
			shape: "rect",
			continuous: false,
			autoWidth: false,
			group: "Standard Sheets",
		},
	];

	if (!options?.includeRolls) return sheets;

	return [
		...sheets,
		...buildRollPaperPresets(210, [100, 297], { widthBytes: is300 ? 319 : 216, group: "210mm Paper Roll" }),
		...buildRollPaperPresets(110, [60, 100], { widthBytes: is300 ? 154 : 104, group: "110mm Paper Roll" }),
		...buildRollPaperPresets(80, [50, 100], { widthBytes: is300 ? 112 : 72, group: "80mm Paper Roll" }),
		...buildRollPaperPresets(53, [50, 80], { widthBytes: is300 ? 75 : 54, group: "53mm Paper Roll" }),
	];
}

export const PM241_PRESETS: LabelPreset[] = [
	{
		id: "102x152",
		label: '102 × 152 mm (4×6")',
		widthMm: 102,
		heightMm: 152,
		shape: "rect",
		continuous: false,
		autoWidth: false,
		group: "Shipping Labels",
	},
	{
		id: "102x102",
		label: '102 × 102 mm (4×4")',
		widthMm: 102,
		heightMm: 102,
		shape: "rect",
		continuous: false,
		autoWidth: false,
		group: "Shipping Labels",
	},
	{
		id: "102x76",
		label: '102 × 76 mm (4×3")',
		widthMm: 102,
		heightMm: 76,
		shape: "rect",
		continuous: false,
		autoWidth: false,
		group: "Shipping Labels",
	},
	{
		id: "102x51",
		label: '102 × 51 mm (4×2")',
		widthMm: 102,
		heightMm: 51,
		shape: "rect",
		continuous: false,
		autoWidth: false,
		group: "Shipping Labels",
	},
	{
		id: "100x150",
		label: "100 × 150 mm",
		widthMm: 100,
		heightMm: 150,
		shape: "rect",
		continuous: false,
		autoWidth: false,
		group: "Metric Shipping",
	},
	{
		id: "100x100",
		label: "100 × 100 mm",
		widthMm: 100,
		heightMm: 100,
		shape: "rect",
		continuous: false,
		autoWidth: false,
		group: "Metric Shipping",
	},
	{
		id: "76x51",
		label: '76 × 51 mm (3×2")',
		widthMm: 76,
		heightMm: 51,
		shape: "rect",
		continuous: false,
		autoWidth: false,
		group: "Address & Barcode",
	},
	{
		id: "57x32",
		label: '57 × 32 mm (2.25×1.25")',
		widthMm: 57,
		heightMm: 32,
		shape: "rect",
		continuous: false,
		autoWidth: false,
		group: "Address & Barcode",
	},
	{
		id: "50x25",
		label: '50 × 25 mm (2×1")',
		widthMm: 50,
		heightMm: 25,
		shape: "rect",
		continuous: false,
		autoWidth: false,
		group: "Address & Barcode",
	},
	{
		id: "40x30",
		label: "40 × 30 mm",
		widthMm: 40,
		heightMm: 30,
		shape: "rect",
		continuous: false,
		autoWidth: false,
		group: "Address & Barcode",
	},
];

export const D520_PRESETS: LabelPreset[] = [
	...PM241_PRESETS,
	{
		id: "50x50",
		label: "50 × 50 mm",
		widthMm: 50,
		heightMm: 50,
		shape: "rect",
		continuous: false,
		autoWidth: false,
		group: "Address & Barcode",
	},
	{
		id: "50x30",
		label: "50 × 30 mm",
		widthMm: 50,
		heightMm: 30,
		shape: "rect",
		continuous: false,
		autoWidth: false,
		group: "Address & Barcode",
	},
];

export const SHIPPING_56_PRESETS: LabelPreset[] = [
	{
		id: "54x101",
		label: '54 × 101 mm (2.1×4")',
		widthMm: 54,
		heightMm: 101,
		shape: "rect",
		continuous: false,
		autoWidth: false,
		group: "Address & Shipping",
	},
	{
		id: "54x70",
		label: "54 × 70 mm",
		widthMm: 54,
		heightMm: 70,
		shape: "rect",
		continuous: false,
		autoWidth: false,
		group: "Address & Shipping",
	},
	{
		id: "50x25",
		label: '50 × 25 mm (2×1")',
		widthMm: 50,
		heightMm: 25,
		shape: "rect",
		continuous: false,
		autoWidth: false,
		group: "Address & Barcode",
	},
	{
		id: "40x30",
		label: "40 × 30 mm",
		widthMm: 40,
		heightMm: 30,
		shape: "rect",
		continuous: false,
		autoWidth: false,
		group: "Address & Barcode",
	},
];

export const SHIPPING_80_PRESETS: LabelPreset[] = [
	{
		id: "76x51",
		label: '76 × 51 mm (3×2")',
		widthMm: 76,
		heightMm: 51,
		shape: "rect",
		continuous: false,
		autoWidth: false,
		group: "Shipping & Receipt",
	},
	{
		id: "76x100",
		label: "76 × 100 mm",
		widthMm: 76,
		heightMm: 100,
		shape: "rect",
		continuous: false,
		autoWidth: false,
		group: "Shipping & Receipt",
	},
	{
		id: "57x32",
		label: '57 × 32 mm (2.25×1.25")',
		widthMm: 57,
		heightMm: 32,
		shape: "rect",
		continuous: false,
		autoWidth: false,
		group: "Address & Barcode",
	},
	{
		id: "50x25",
		label: '50 × 25 mm (2×1")',
		widthMm: 50,
		heightMm: 25,
		shape: "rect",
		continuous: false,
		autoWidth: false,
		group: "Address & Barcode",
	},
];

export const WIDE_FORMAT_252_PRESETS: LabelPreset[] = [
	{
		id: "210x297",
		label: "A4 (210 × 297 mm)",
		widthMm: 210,
		heightMm: 297,
		shape: "rect",
		continuous: false,
		autoWidth: false,
		group: "Wide Format",
	},
	{
		id: "252x150",
		label: "252 × 150 mm",
		widthMm: 252,
		heightMm: 150,
		shape: "rect",
		continuous: false,
		autoWidth: false,
		group: "Wide Format",
	},
	{
		id: "200x100",
		label: "200 × 100 mm",
		widthMm: 200,
		heightMm: 100,
		shape: "rect",
		continuous: false,
		autoWidth: false,
		group: "Wide Format",
	},
	{
		id: "102x152",
		label: '102 × 152 mm (4×6")',
		widthMm: 102,
		heightMm: 152,
		shape: "rect",
		continuous: false,
		autoWidth: false,
		group: "Shipping Labels",
	},
];

export const M660_PRESETS: LabelPreset[] = [
	{
		id: "10x50",
		label: "10 × 50 mm",
		widthMm: 10,
		heightMm: 50,
		shape: "rect",
		continuous: false,
		autoWidth: false,
		group: "Strip Labels",
	},
	{
		id: "10x30",
		label: "10 × 30 mm",
		widthMm: 10,
		heightMm: 30,
		shape: "rect",
		continuous: false,
		autoWidth: false,
		group: "Strip Labels",
	},
];
