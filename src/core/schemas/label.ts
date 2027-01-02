import * as v from "valibot";

export const PX_PER_MM = 8; // 203 DPI (~8 dots/mm)

export const LABEL_LIMITS = {
	minWidthMm: 10,
	maxWidthMm: 500,
	minHeightMm: 6,
	maxHeightMm: 400,
} as const;

export const ELEMENT_MIN_SIZES = {
	text: { width: 32, height: 16 },
	shape: { width: 10, height: 10 },
	image: { width: 20, height: 20 },
	barcode: { width: 60, height: 32 },
	qr: { width: 32, height: 32 },
} as const;

export const AVAILABLE_FONTS = [
	{ value: '"Inter", sans-serif', label: "Inter (Sans)" },
	{ value: '"Merriweather", serif', label: "Merriweather (Serif)" },
	{ value: '"JetBrains Mono", monospace', label: "JetBrains Mono" },
	{ value: '"Anton", sans-serif', label: "Anton (Display)" },
	{ value: '"Oswald", sans-serif', label: "Oswald (Condensed)" },
	{ value: '"Nunito", sans-serif', label: "Nunito (Rounded)" },
	{ value: '"Caveat", cursive', label: "Caveat (Handwriting)" },
] as const;

const BaseElementFields = {
	id: v.pipe(v.string(), v.minLength(1)),
	x: v.number(),
	y: v.number(),
	width: v.pipe(v.number(), v.minValue(1)),
	height: v.pipe(v.number(), v.minValue(1)),
	rotation: v.optional(v.number(), 0),
};

export const TextElementSchema = v.object({
	...BaseElementFields,
	type: v.literal("text"),
	text: v.string(),
	fontSize: v.optional(v.pipe(v.number(), v.minValue(6), v.maxValue(400)), 24),
	fontFamily: v.optional(v.string(), AVAILABLE_FONTS[0].value),
	fontWeight: v.optional(v.picklist(["normal", "bold"]), "normal"),
	fontStyle: v.optional(v.picklist(["normal", "italic"]), "normal"),
	textDecoration: v.optional(v.picklist(["none", "underline"]), "none"),
	align: v.optional(v.picklist(["left", "center", "right"]), "left"),
	verticalAlign: v.optional(v.picklist(["top", "middle", "bottom"]), "middle"),
	color: v.optional(v.picklist(["black", "white"]), "black"),
	background: v.optional(v.picklist(["transparent", "white", "black"]), "transparent"),
	noWrap: v.optional(v.boolean(), false),
	clipOverflow: v.optional(v.boolean(), false),
	autoScale: v.optional(v.boolean(), true),
	autoWidth: v.optional(v.boolean(), true),
});

const ShapeTypeSchema = v.picklist(["polygon", "star", "ellipse", "line"]);
const DitherFillSchema = v.picklist(["none", "white", "black", "dither-25", "dither-50", "dither-75"]);

const ShapeElementSchema = v.object({
	...BaseElementFields,
	type: v.literal("shape"),
	shapeType: ShapeTypeSchema,
	fill: v.optional(DitherFillSchema, "black"),
	stroke: v.optional(v.picklist(["none", "black", "white"]), "none"),
	strokeWidth: v.optional(v.pipe(v.number(), v.minValue(1), v.maxValue(20)), 2),
	cornerRadius: v.optional(v.pipe(v.number(), v.minValue(0), v.maxValue(50)), 0),
	sides: v.optional(v.pipe(v.number(), v.integer(), v.minValue(3), v.maxValue(12)), 4),
	points: v.optional(v.pipe(v.number(), v.integer(), v.minValue(4), v.maxValue(12)), 5),
});

const DitherAlgorithmSchema = v.picklist(["threshold", "floyd-steinberg", "atkinson", "ordered"]);

// Imported and persisted designs may only carry base64-encoded images so opening a shared
// design file cannot contact third-party servers or violate strict CSP rules.
const Base64ImageDataSchema = v.pipe(
	v.string(),
	v.regex(
		/^data:image\/(?:png|jpe?g|webp|gif|bmp|avif|svg\+xml);base64,[a-z0-9+/]+={0,2}$/i,
		"Only base64-encoded images are allowed",
	),
);

const ImageElementSchema = v.object({
	...BaseElementFields,
	type: v.literal("image"),
	imageData: Base64ImageDataSchema,
	naturalWidth: v.pipe(v.number(), v.minValue(1)),
	naturalHeight: v.pipe(v.number(), v.minValue(1)),
	lockAspectRatio: v.optional(v.boolean(), true),
	dither: v.optional(DitherAlgorithmSchema, "floyd-steinberg"),
	brightness: v.optional(v.pipe(v.number(), v.minValue(-100), v.maxValue(100)), 0),
	contrast: v.optional(v.pipe(v.number(), v.minValue(-100), v.maxValue(100)), 0),
});

const BarcodeFormatSchema = v.picklist(["CODE128", "EAN13", "CODE39", "UPCA"]);

const BarcodeElementSchema = v.object({
	...BaseElementFields,
	type: v.literal("barcode"),
	barcodeData: v.string(),
	barcodeFormat: v.optional(BarcodeFormatSchema, "CODE128"),
	showText: v.optional(v.boolean(), true),
});

const QrContentTypeSchema = v.picklist(["text", "url", "email", "phone", "sms", "wifi", "location", "vcard", "mecard"]);

const QrElementSchema = v.object({
	...BaseElementFields,
	type: v.literal("qr"),
	qrData: v.string(),
	errorCorrection: v.optional(v.picklist(["L", "M", "Q", "H"]), "M"),
	qrType: v.optional(QrContentTypeSchema, "text"),
	qrFields: v.optional(v.record(v.string(), v.optional(v.string()))),
});

export const LabelElementSchema = v.variant("type", [
	TextElementSchema,
	ShapeElementSchema,
	ImageElementSchema,
	BarcodeElementSchema,
	QrElementSchema,
]);

export const LabelSizeSchema = v.object({
	mode: v.picklist(["continuous", "preset", "custom"]),
	presetId: v.optional(v.string()),
	widthMm: v.pipe(v.number(), v.minValue(LABEL_LIMITS.minWidthMm), v.maxValue(LABEL_LIMITS.maxWidthMm)),
	heightMm: v.pipe(v.number(), v.minValue(LABEL_LIMITS.minHeightMm), v.maxValue(LABEL_LIMITS.maxHeightMm)),
	shape: v.optional(v.picklist(["rect", "round"]), "rect"),
	continuous: v.boolean(),
	autoWidth: v.boolean(),
});

const MediaTrackingSchema = v.picklist(["auto", "gap", "black-mark", "continuous", "transparent"]);
const TsplAfterPrintSchema = v.picklist(["default", "none", "tear", "peel", "cut"]);
const TsplPrintMethodSchema = v.picklist(["default", "thermal", "transfer"]);
const AntiCreaseSchema = v.picklist(["off", "low", "high"]);

export const PrintSettingsSchema = v.object({
	printerId: v.string(),
	density: v.pipe(v.number(), v.integer(), v.minValue(1), v.maxValue(15)),
	copies: v.pipe(v.number(), v.integer(), v.minValue(1), v.maxValue(99)),
	feedAfterPrint: v.optional(v.boolean(), true),
	leadMarginMm: v.optional(v.pipe(v.number(), v.minValue(0), v.maxValue(50)), 0),
	trailMarginMm: v.optional(v.pipe(v.number(), v.minValue(0), v.maxValue(50)), 0),
	autoDetectPrinter: v.optional(v.boolean(), true),
	mediaTracking: v.optional(MediaTrackingSchema, "auto"),
	mirrorPrint: v.optional(v.boolean(), false),
	printSpeed: v.optional(v.pipe(v.number(), v.integer(), v.minValue(0), v.maxValue(10)), 0),
	offsetXMm: v.optional(v.pipe(v.number(), v.minValue(-10), v.maxValue(10)), 0),
	offsetYMm: v.optional(v.pipe(v.number(), v.minValue(-10), v.maxValue(10)), 0),
	feedOffsetMm: v.optional(v.pipe(v.number(), v.minValue(-10), v.maxValue(10)), 0),
	autoCut: v.optional(v.boolean(), true),
	halfCut: v.optional(v.boolean(), false),
	chainPrint: v.optional(v.boolean(), false),
	tsplAfterPrint: v.optional(TsplAfterPrintSchema, "default"),
	tsplPrintMethod: v.optional(TsplPrintMethodSchema, "default"),
	antiCrease: v.optional(AntiCreaseSchema, "off"),
	paperSensorEnabled: v.optional(v.boolean(), true),
});

const SavedDesignSchema = v.object({
	id: v.pipe(v.string(), v.minLength(1)),
	name: v.pipe(v.string(), v.minLength(1), v.maxLength(100)),
	updatedAt: v.number(),
	labelSize: LabelSizeSchema,
	elements: v.array(LabelElementSchema),
});

const ExportedDesignSchema = v.object({
	version: v.optional(v.number(), 2),
	name: v.optional(v.string(), "Imported Label"),
	labelSize: LabelSizeSchema,
	elements: v.array(LabelElementSchema),
});

export type TextElement = v.InferOutput<typeof TextElementSchema>;
export type ShapeElement = v.InferOutput<typeof ShapeElementSchema>;
export type ImageElement = v.InferOutput<typeof ImageElementSchema>;
export type BarcodeElement = v.InferOutput<typeof BarcodeElementSchema>;
export type QrElement = v.InferOutput<typeof QrElementSchema>;
export type LabelElement = v.InferOutput<typeof LabelElementSchema>;
export type ShapeType = v.InferOutput<typeof ShapeTypeSchema>;
export type DitherFill = v.InferOutput<typeof DitherFillSchema>;
export type DitherAlgorithm = v.InferOutput<typeof DitherAlgorithmSchema>;
export type BarcodeFormat = v.InferOutput<typeof BarcodeFormatSchema>;
export type LabelSize = v.InferOutput<typeof LabelSizeSchema>;
export type MediaTrackingMode = v.InferOutput<typeof MediaTrackingSchema>;
export type TsplAfterPrintMode = v.InferOutput<typeof TsplAfterPrintSchema>;
export type TsplPrintMethod = v.InferOutput<typeof TsplPrintMethodSchema>;
export type AntiCreaseLevel = v.InferOutput<typeof AntiCreaseSchema>;
export type PrintSettings = v.InferOutput<typeof PrintSettingsSchema>;
export type SavedDesign = v.InferOutput<typeof SavedDesignSchema>;
export type ExportedDesign = v.InferOutput<typeof ExportedDesignSchema>;

function migrateLegacyElement(input: unknown): unknown {
	if (typeof input !== "object" || input === null) return input;
	const el = input as Record<string, unknown>;
	if (el.type !== "shape") return input;
	if (el.shapeType === "rectangle") {
		return { ...el, shapeType: "polygon", sides: 4 };
	}
	if (el.shapeType === "triangle") {
		return { ...el, shapeType: "polygon", sides: 3, cornerRadius: 0 };
	}
	return input;
}

export function migrateLegacyElements(input: unknown): unknown {
	return Array.isArray(input) ? input.map(migrateLegacyElement) : input;
}

export function safeParseExportedDesign(input: unknown) {
	if (typeof input === "object" && input !== null && "elements" in input) {
		const raw = input as Record<string, unknown>;
		return v.safeParse(ExportedDesignSchema, { ...raw, elements: migrateLegacyElements(raw.elements) });
	}
	return v.safeParse(ExportedDesignSchema, input);
}

export function safeParseSavedDesigns(input: unknown) {
	if (Array.isArray(input)) {
		const migrated = (input as unknown[]).map((item: unknown) => {
			if (typeof item === "object" && item !== null && "elements" in item) {
				const raw = item as Record<string, unknown>;
				return { ...raw, elements: migrateLegacyElements(raw.elements) };
			}
			return item;
		});
		return v.safeParse(v.array(SavedDesignSchema), migrated);
	}
	return v.safeParse(v.array(SavedDesignSchema), input);
}
