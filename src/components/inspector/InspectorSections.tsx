import { useRef } from "react";
import {
	AlignCenter,
	AlignLeft,
	AlignRight,
	AlertTriangle,
	ArrowDown,
	ArrowUp,
	Bold,
	Copy,
	Italic,
	Trash2,
	Underline,
	Upload,
} from "lucide-react";
import {
	AVAILABLE_FONTS,
	ELEMENT_MIN_SIZES,
	type BarcodeElement,
	type BarcodeFormat,
	type DitherAlgorithm,
	type DitherFill,
	type ImageElement,
	type LabelElement,
	type QrElement,
	type ShapeElement,
	type ShapeType,
	type TextElement,
} from "@/core/schemas/label";
import { renderBarcodeCanvas, renderQrCanvas } from "@/core/rendering/barcode";
import {
	buildQrData,
	isLikelyUrl,
	parseVcf,
	QR_TYPE_OPTIONS,
	type QrContentType,
	type QrFields,
} from "@/core/rendering/qrPayloads";
import { normalizeFontFamily } from "@/core/rendering/fonts";
import { getEffectiveTextFontSize } from "@/core/rendering/textMetrics";
import { Button } from "@/components/ui/button";
import { Input, Label, NumericInput, Textarea } from "@/components/ui/input";
import { AppSelect } from "@/components/ui/select";
import { AppSlider } from "@/components/ui/slider";
import { AppSwitch } from "@/components/ui/switch";

const FONT_OPTIONS = AVAILABLE_FONTS.map(f => ({
	value: f.value,
	label: f.label,
	style: { fontFamily: f.value },
}));

const VERTICAL_ALIGN_OPTIONS = [
	{ value: "top", label: "Top" },
	{ value: "middle", label: "Middle" },
	{ value: "bottom", label: "Bottom" },
];

const TEXT_COLOR_OPTIONS = [
	{ value: "black", label: "Black" },
	{ value: "white", label: "Label Color" },
];

const TEXT_BG_OPTIONS = [
	{ value: "transparent", label: "Transparent" },
	{ value: "white", label: "Label Color" },
	{ value: "black", label: "Black" },
];

const SHAPE_OPTIONS: { value: ShapeType; label: string }[] = [
	{ value: "polygon", label: "Polygon" },
	{ value: "star", label: "Star" },
	{ value: "ellipse", label: "Ellipse" },
	{ value: "line", label: "Line" },
];

const FILL_OPTIONS: { value: DitherFill; label: string }[] = [
	{ value: "black", label: "Black" },
	{ value: "white", label: "Label Color" },
	{ value: "none", label: "None" },
	{ value: "dither-25", label: "25% Dither" },
	{ value: "dither-50", label: "50% Dither" },
	{ value: "dither-75", label: "75% Dither" },
];

const STROKE_OPTIONS = [
	{ value: "none", label: "None" },
	{ value: "black", label: "Black" },
	{ value: "white", label: "Label Color" },
];

const BARCODE_FORMAT_OPTIONS: { value: BarcodeFormat; label: string }[] = [
	{ value: "CODE128", label: "CODE 128" },
	{ value: "EAN13", label: "EAN-13" },
	{ value: "CODE39", label: "CODE 39" },
	{ value: "UPCA", label: "UPC-A" },
];

const QR_EC_OPTIONS = [
	{ value: "L", label: "Low (7%)" },
	{ value: "M", label: "Medium (15%)" },
	{ value: "Q", label: "Quartile (25%)" },
	{ value: "H", label: "High (30%)" },
];

const DITHER_OPTIONS: { value: DitherAlgorithm; label: string }[] = [
	{ value: "floyd-steinberg", label: "Floyd-Steinberg" },
	{ value: "atkinson", label: "Atkinson" },
	{ value: "ordered", label: "Ordered (Bayer)" },
	{ value: "threshold", label: "Threshold (1-bit)" },
];

type UpdateElementFn = (patch: Partial<LabelElement>) => void;

export function TextSection({ element, update }: { element: TextElement; update: UpdateElementFn }) {
	const displayedFontSize = getEffectiveTextFontSize(element);

	return (
		<div className="space-y-3">
			<div className="space-y-1">
				<Label htmlFor="prop-text-content">Text</Label>
				<Textarea
					id="prop-text-content"
					value={element.text}
					onChange={e => update({ text: e.target.value })}
					rows={2}
				/>
			</div>

			<div className="flex items-center justify-between py-0.5">
				<Label htmlFor="prop-auto-scale">Auto-fit text to box</Label>
				<AppSwitch
					id="prop-auto-scale"
					ariaLabel="Auto-fit text to box"
					checked={element.autoScale}
					onCheckedChange={checked => {
						if (!checked) {
							update({
								autoScale: false,
								fontSize: Math.min(400, Math.max(6, Math.round(displayedFontSize))),
							});
						} else {
							update({ autoScale: true });
						}
					}}
				/>
			</div>

			<div className="flex items-center justify-between py-0.5">
				<Label htmlFor="prop-auto-width">Auto-fit width to content</Label>
				<AppSwitch
					id="prop-auto-width"
					ariaLabel="Auto-fit width to content"
					checked={element.autoWidth}
					onCheckedChange={checked => update({ autoWidth: checked })}
				/>
			</div>

			<div className="grid grid-cols-2 gap-2">
				<div className="space-y-1">
					<Label htmlFor="prop-font-size">Font Size</Label>
					<NumericInput
						id="prop-font-size"
						min={6}
						max={400}
						disabled={element.autoScale}
						value={displayedFontSize}
						onValueChange={val => update({ fontSize: val })}
					/>
				</div>
				<div className="space-y-1">
					<Label>Style</Label>
					<div className="flex gap-1">
						<Button
							size="icon"
							aria-label="Bold"
							active={element.fontWeight === "bold"}
							onClick={() => update({ fontWeight: element.fontWeight === "bold" ? "normal" : "bold" })}>
							<Bold className="h-3.5 w-3.5" />
						</Button>
						<Button
							size="icon"
							aria-label="Italic"
							active={element.fontStyle === "italic"}
							onClick={() => update({ fontStyle: element.fontStyle === "italic" ? "normal" : "italic" })}>
							<Italic className="h-3.5 w-3.5" />
						</Button>
						<Button
							size="icon"
							aria-label="Underline"
							active={element.textDecoration === "underline"}
							onClick={() =>
								update({
									textDecoration: element.textDecoration === "underline" ? "none" : "underline",
								})
							}>
							<Underline className="h-3.5 w-3.5" />
						</Button>
					</div>
				</div>
			</div>

			<div className="space-y-1">
				<Label>Font</Label>
				<AppSelect
					ariaLabel="Font family"
					value={normalizeFontFamily(element.fontFamily)}
					options={FONT_OPTIONS}
					onValueChange={val => update({ fontFamily: val })}
				/>
			</div>

			<div className="grid grid-cols-2 gap-2">
				<div className="space-y-1">
					<Label>Horizontal Align</Label>
					<div className="flex gap-1">
						<Button
							size="icon"
							aria-label="Align left"
							active={element.align === "left"}
							onClick={() => update({ align: "left" })}>
							<AlignLeft className="h-3.5 w-3.5" />
						</Button>
						<Button
							size="icon"
							aria-label="Align center"
							active={element.align === "center"}
							onClick={() => update({ align: "center" })}>
							<AlignCenter className="h-3.5 w-3.5" />
						</Button>
						<Button
							size="icon"
							aria-label="Align right"
							active={element.align === "right"}
							onClick={() => update({ align: "right" })}>
							<AlignRight className="h-3.5 w-3.5" />
						</Button>
					</div>
				</div>
				<div className="space-y-1">
					<Label>Vertical Align</Label>
					<AppSelect
						ariaLabel="Vertical align"
						value={element.verticalAlign}
						options={VERTICAL_ALIGN_OPTIONS}
						onValueChange={val => update({ verticalAlign: val as "top" | "middle" | "bottom" })}
					/>
				</div>
			</div>

			<div className="grid grid-cols-2 gap-2">
				<div className="space-y-1">
					<Label>Text Color</Label>
					<AppSelect
						ariaLabel="Text color"
						value={element.color}
						options={TEXT_COLOR_OPTIONS}
						onValueChange={val => update({ color: val as "black" | "white" })}
					/>
				</div>
				<div className="space-y-1">
					<Label>Background</Label>
					<AppSelect
						ariaLabel="Text background"
						value={element.background}
						options={TEXT_BG_OPTIONS}
						onValueChange={val => update({ background: val as "transparent" | "white" | "black" })}
					/>
				</div>
			</div>

			<div className="flex items-center justify-between py-0.5">
				<Label htmlFor="prop-no-wrap">Single line (No wrap)</Label>
				<AppSwitch
					id="prop-no-wrap"
					checked={element.noWrap}
					onCheckedChange={checked => update({ noWrap: checked })}
				/>
			</div>
		</div>
	);
}

export function ShapeSection({ element, update }: { element: ShapeElement; update: UpdateElementFn }) {
	return (
		<div className="space-y-3">
			<div className="space-y-1">
				<Label>Shape Type</Label>
				<AppSelect
					ariaLabel="Shape type"
					value={element.shapeType}
					options={SHAPE_OPTIONS}
					onValueChange={val => update({ shapeType: val as ShapeType })}
				/>
			</div>

			{element.shapeType !== "line" && (
				<div className="space-y-1">
					<Label>Fill</Label>
					<AppSelect
						ariaLabel="Shape fill"
						value={element.fill}
						options={FILL_OPTIONS}
						onValueChange={val => update({ fill: val as DitherFill })}
					/>
				</div>
			)}

			<div className="grid grid-cols-2 gap-2">
				<div className="space-y-1">
					<Label>Stroke</Label>
					<AppSelect
						ariaLabel="Shape stroke"
						value={element.stroke}
						options={STROKE_OPTIONS}
						onValueChange={val => update({ stroke: val as "none" | "black" | "white" })}
					/>
				</div>
				<div className="space-y-1">
					<Label htmlFor="prop-stroke-width">Stroke px</Label>
					<NumericInput
						id="prop-stroke-width"
						min={1}
						max={20}
						value={element.strokeWidth}
						onValueChange={val => update({ strokeWidth: val })}
					/>
				</div>
			</div>

			{element.shapeType === "polygon" && (
				<div className="space-y-1">
					<Label htmlFor="prop-polygon-sides">Sides</Label>
					<NumericInput
						id="prop-polygon-sides"
						min={3}
						max={12}
						value={element.sides}
						onValueChange={val => update({ sides: Math.max(3, Math.min(12, Math.round(val))) })}
					/>
				</div>
			)}

			{element.shapeType === "star" && (
				<div className="space-y-1">
					<Label htmlFor="prop-star-points">Points</Label>
					<NumericInput
						id="prop-star-points"
						min={4}
						max={12}
						value={element.points}
						onValueChange={val => update({ points: Math.max(4, Math.min(12, Math.round(val))) })}
					/>
				</div>
			)}

			{element.shapeType === "polygon" && element.sides === 4 && (
				<div className="space-y-1">
					<div className="flex justify-between">
						<Label>Corner Radius</Label>
						<span className="text-neutral-500 tabular-nums">{element.cornerRadius}px</span>
					</div>
					<AppSlider
						ariaLabel="Corner radius"
						value={element.cornerRadius}
						min={0}
						max={40}
						onValueChange={val => update({ cornerRadius: val })}
					/>
				</div>
			)}
		</div>
	);
}

export function BarcodeSection({ element, update }: { element: BarcodeElement; update: UpdateElementFn }) {
	const barcodeStatus = renderBarcodeCanvas(element);

	return (
		<div className="space-y-3">
			<div className="space-y-1">
				<Label htmlFor="prop-barcode-data">Barcode Data</Label>
				<Input
					id="prop-barcode-data"
					value={element.barcodeData}
					onChange={e => update({ barcodeData: e.target.value })}
				/>
			</div>
			<div className="space-y-1">
				<Label>Format</Label>
				<AppSelect
					ariaLabel="Barcode format"
					value={element.barcodeFormat}
					options={BARCODE_FORMAT_OPTIONS}
					onValueChange={val => update({ barcodeFormat: val as BarcodeFormat })}
				/>
			</div>
			<div className="flex items-center justify-between py-0.5">
				<Label htmlFor="prop-barcode-text">Show human-readable text</Label>
				<AppSwitch
					id="prop-barcode-text"
					checked={element.showText}
					onCheckedChange={checked => update({ showText: checked })}
				/>
			</div>
			{barcodeStatus.error && (
				<div className="flex items-start gap-2 rounded-md border border-red-200 bg-red-50 p-2 text-red-700">
					<AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
					<span>{barcodeStatus.error}</span>
				</div>
			)}
			{!barcodeStatus.error && barcodeStatus.tooSmall && (
				<div className="flex items-start gap-2 rounded-md border border-amber-200 bg-amber-50 p-2 text-amber-800">
					<AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
					<span>Barcode may be too narrow to scan reliably. Widen the element.</span>
				</div>
			)}
		</div>
	);
}

const WIFI_ENCRYPTION_OPTIONS = [
	{ value: "WPA", label: "WPA / WPA2 / WPA3" },
	{ value: "WEP", label: "WEP" },
	{ value: "nopass", label: "None (Open)" },
];

export function QrSection({ element, update }: { element: QrElement; update: UpdateElementFn }) {
	const vcfInputRef = useRef<HTMLInputElement | null>(null);
	const qrStatus = renderQrCanvas(element);
	const qrType: QrContentType = element.qrType;
	const fields: QrFields = element.qrFields ?? (qrType === "text" ? { text: element.qrData } : {});

	const setField = (key: string, value: string) => {
		const nextFields: QrFields = { ...fields, [key]: value };
		update({ qrType, qrFields: nextFields, qrData: buildQrData(qrType, nextFields) });
	};

	const handleTypeChange = (nextType: QrContentType) => {
		if (nextType === qrType) return;
		if (nextType === "text") {
			const nextFields: QrFields = { ...fields, text: element.qrData };
			update({ qrType: "text", qrFields: nextFields, qrData: element.qrData });
			return;
		}
		if (nextType === "url" && !fields.url && isLikelyUrl(element.qrData)) {
			const nextFields: QrFields = { ...fields, url: element.qrData.trim() };
			update({ qrType: "url", qrFields: nextFields, qrData: buildQrData("url", nextFields) });
			return;
		}
		update({ qrType: nextType, qrFields: fields, qrData: buildQrData(nextType, fields) });
	};

	const handleVcfImport = async (file: File | undefined) => {
		if (!file) return;
		const parsed = parseVcf(await file.text());
		const nextFields: QrFields = { ...fields, ...parsed };
		const targetType = qrType === "mecard" ? "mecard" : "vcard";
		update({ qrType: targetType, qrFields: nextFields, qrData: buildQrData(targetType, nextFields) });
	};

	return (
		<div className="space-y-3">
			<div className="space-y-1">
				<Label>QR Type</Label>
				<AppSelect
					ariaLabel="QR type"
					value={qrType}
					options={QR_TYPE_OPTIONS}
					onValueChange={val => handleTypeChange(val as QrContentType)}
				/>
			</div>

			{qrType === "text" && (
				<div className="space-y-1">
					<Label htmlFor="prop-qr-data">QR Content</Label>
					<Textarea
						id="prop-qr-data"
						value={element.qrData}
						onChange={e =>
							update({ qrType: "text", qrFields: { ...fields, text: e.target.value }, qrData: e.target.value })
						}
						rows={2}
					/>
				</div>
			)}

			{qrType === "url" && (
				<div className="space-y-1">
					<Label htmlFor="prop-qr-url">URL</Label>
					<Input
						id="prop-qr-url"
						type="url"
						placeholder="https://example.com"
						value={fields.url ?? ""}
						onChange={e => setField("url", e.target.value)}
					/>
				</div>
			)}

			{qrType === "email" && (
				<div className="space-y-2">
					<div className="space-y-1">
						<Label htmlFor="prop-qr-email">Email</Label>
						<Input
							id="prop-qr-email"
							type="email"
							value={fields.email ?? ""}
							onChange={e => setField("email", e.target.value)}
						/>
					</div>
					<div className="space-y-1">
						<Label htmlFor="prop-qr-subject">Subject</Label>
						<Input
							id="prop-qr-subject"
							value={fields.subject ?? ""}
							onChange={e => setField("subject", e.target.value)}
						/>
					</div>
					<div className="space-y-1">
						<Label htmlFor="prop-qr-body">Body</Label>
						<Textarea
							id="prop-qr-body"
							rows={2}
							value={fields.body ?? ""}
							onChange={e => setField("body", e.target.value)}
						/>
					</div>
				</div>
			)}

			{qrType === "phone" && (
				<div className="space-y-1">
					<Label htmlFor="prop-qr-phone">Phone Number</Label>
					<Input
						id="prop-qr-phone"
						type="tel"
						value={fields.phone ?? ""}
						onChange={e => setField("phone", e.target.value)}
					/>
				</div>
			)}

			{qrType === "sms" && (
				<div className="space-y-2">
					<div className="space-y-1">
						<Label htmlFor="prop-qr-sms-phone">Phone Number</Label>
						<Input
							id="prop-qr-sms-phone"
							type="tel"
							value={fields.phone ?? ""}
							onChange={e => setField("phone", e.target.value)}
						/>
					</div>
					<div className="space-y-1">
						<Label htmlFor="prop-qr-sms-msg">Message</Label>
						<Textarea
							id="prop-qr-sms-msg"
							rows={2}
							value={fields.message ?? ""}
							onChange={e => setField("message", e.target.value)}
						/>
					</div>
				</div>
			)}

			{qrType === "wifi" && (
				<div className="space-y-2">
					<div className="space-y-1">
						<Label htmlFor="prop-qr-ssid">Network Name (SSID)</Label>
						<Input id="prop-qr-ssid" value={fields.ssid ?? ""} onChange={e => setField("ssid", e.target.value)} />
					</div>
					<div className="space-y-1">
						<Label>Security</Label>
						<AppSelect
							ariaLabel="Wi-Fi security"
							value={fields.encryption ?? "WPA"}
							options={WIFI_ENCRYPTION_OPTIONS}
							onValueChange={val => setField("encryption", val)}
						/>
					</div>
					{(fields.encryption ?? "WPA") !== "nopass" && (
						<div className="space-y-1">
							<Label htmlFor="prop-qr-wifi-pass">Password</Label>
							<Input
								id="prop-qr-wifi-pass"
								value={fields.password ?? ""}
								onChange={e => setField("password", e.target.value)}
							/>
						</div>
					)}
					<div className="flex items-center justify-between py-0.5">
						<Label htmlFor="prop-qr-wifi-hidden">Hidden network</Label>
						<AppSwitch
							id="prop-qr-wifi-hidden"
							checked={fields.hidden === "true"}
							onCheckedChange={checked => setField("hidden", checked ? "true" : "false")}
						/>
					</div>
				</div>
			)}

			{qrType === "location" && (
				<div className="grid grid-cols-2 gap-2">
					<div className="space-y-1">
						<Label htmlFor="prop-qr-lat">Latitude</Label>
						<Input id="prop-qr-lat" value={fields.lat ?? ""} onChange={e => setField("lat", e.target.value)} />
					</div>
					<div className="space-y-1">
						<Label htmlFor="prop-qr-lon">Longitude</Label>
						<Input id="prop-qr-lon" value={fields.lon ?? ""} onChange={e => setField("lon", e.target.value)} />
					</div>
				</div>
			)}

			{(qrType === "vcard" || qrType === "mecard") && (
				<div className="space-y-2">
					<div className="flex justify-end">
						<input
							ref={vcfInputRef}
							type="file"
							accept=".vcf,text/vcard"
							className="hidden"
							onChange={e => {
								void handleVcfImport(e.target.files?.[0]);
								e.target.value = "";
							}}
						/>
						<Button variant="outline" size="sm" onClick={() => vcfInputRef.current?.click()}>
							<Upload className="h-3.5 w-3.5" /> Import .vcf
						</Button>
					</div>
					<div className="grid grid-cols-2 gap-2">
						<div className="space-y-1">
							<Label htmlFor="prop-qr-first">First Name</Label>
							<Input
								id="prop-qr-first"
								value={fields.firstName ?? ""}
								onChange={e => setField("firstName", e.target.value)}
							/>
						</div>
						<div className="space-y-1">
							<Label htmlFor="prop-qr-last">Last Name</Label>
							<Input
								id="prop-qr-last"
								value={fields.lastName ?? ""}
								onChange={e => setField("lastName", e.target.value)}
							/>
						</div>
					</div>
					<div className="space-y-1">
						<Label htmlFor="prop-qr-contact-phone">Phone</Label>
						<Input
							id="prop-qr-contact-phone"
							type="tel"
							value={fields.phone ?? ""}
							onChange={e => setField("phone", e.target.value)}
						/>
					</div>
					<div className="space-y-1">
						<Label htmlFor="prop-qr-contact-email">Email</Label>
						<Input
							id="prop-qr-contact-email"
							type="email"
							value={fields.email ?? ""}
							onChange={e => setField("email", e.target.value)}
						/>
					</div>
					<div className="space-y-1">
						<Label htmlFor="prop-qr-org">Organization</Label>
						<Input id="prop-qr-org" value={fields.org ?? ""} onChange={e => setField("org", e.target.value)} />
					</div>
					{qrType === "vcard" && (
						<div className="space-y-1">
							<Label htmlFor="prop-qr-title">Title</Label>
							<Input id="prop-qr-title" value={fields.title ?? ""} onChange={e => setField("title", e.target.value)} />
						</div>
					)}
					<div className="space-y-1">
						<Label htmlFor="prop-qr-website">Website</Label>
						<Input
							id="prop-qr-website"
							value={fields.website ?? ""}
							onChange={e => setField("website", e.target.value)}
						/>
					</div>
					<div className="space-y-1">
						<Label htmlFor="prop-qr-address">Address</Label>
						<Input
							id="prop-qr-address"
							value={fields.address ?? ""}
							onChange={e => setField("address", e.target.value)}
						/>
					</div>
					<div className="space-y-1">
						<Label htmlFor="prop-qr-note">Note</Label>
						<Textarea
							id="prop-qr-note"
							rows={2}
							value={fields.note ?? ""}
							onChange={e => setField("note", e.target.value)}
						/>
					</div>
				</div>
			)}

			<div className="space-y-1">
				<Label>Error Correction</Label>
				<AppSelect
					ariaLabel="QR error correction"
					value={element.errorCorrection}
					options={QR_EC_OPTIONS}
					onValueChange={val => update({ errorCorrection: val as "L" | "M" | "Q" | "H" })}
				/>
			</div>
			{qrStatus.error && (
				<div className="flex items-start gap-2 rounded-md border border-red-200 bg-red-50 p-2 text-red-700">
					<AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
					<span>{qrStatus.error}</span>
				</div>
			)}
			{!qrStatus.error && qrStatus.tooSmall && (
				<div className="flex items-start gap-2 rounded-md border border-amber-200 bg-amber-50 p-2 text-amber-800">
					<AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
					<span>QR code is very small and may not scan cleanly.</span>
				</div>
			)}
		</div>
	);
}

export function ImageSection({ element, update }: { element: ImageElement; update: UpdateElementFn }) {
	return (
		<div className="space-y-3">
			<div className="space-y-1">
				<Label>Dithering</Label>
				<AppSelect
					ariaLabel="Image dithering algorithm"
					value={element.dither}
					options={DITHER_OPTIONS}
					onValueChange={val => update({ dither: val as DitherAlgorithm })}
				/>
			</div>

			<div className="space-y-1">
				<div className="flex justify-between">
					<Label>Brightness</Label>
					<span className="text-neutral-500 tabular-nums">{element.brightness}</span>
				</div>
				<AppSlider
					ariaLabel="Brightness"
					value={element.brightness}
					min={-100}
					max={100}
					onValueChange={val => update({ brightness: val })}
				/>
			</div>

			<div className="space-y-1">
				<div className="flex justify-between">
					<Label>Contrast</Label>
					<span className="text-neutral-500 tabular-nums">{element.contrast}</span>
				</div>
				<AppSlider
					ariaLabel="Contrast"
					value={element.contrast}
					min={-100}
					max={100}
					onValueChange={val => update({ contrast: val })}
				/>
			</div>

			<div className="flex items-center justify-between py-0.5">
				<Label htmlFor="prop-lock-ar">Lock aspect ratio</Label>
				<AppSwitch
					id="prop-lock-ar"
					checked={element.lockAspectRatio}
					onCheckedChange={checked => update({ lockAspectRatio: checked })}
				/>
			</div>
		</div>
	);
}

export function GeometrySection({
	element,
	update,
	onReorder,
	onDuplicate,
	onDelete,
}: {
	element: LabelElement;
	update: UpdateElementFn;
	onReorder: (direction: "forward" | "backward") => void;
	onDuplicate: () => void;
	onDelete: () => void;
}) {
	const minSize = ELEMENT_MIN_SIZES[element.type];

	return (
		<div className="space-y-3 border-t border-neutral-200 pt-3">
			<div className="font-semibold text-neutral-700">Position & Size (px)</div>
			<div className="grid grid-cols-2 gap-2">
				<div className="space-y-1">
					<Label htmlFor="prop-x">X</Label>
					<NumericInput id="prop-x" value={Math.round(element.x)} onValueChange={val => update({ x: val })} />
				</div>
				<div className="space-y-1">
					<Label htmlFor="prop-y">Y</Label>
					<NumericInput id="prop-y" value={Math.round(element.y)} onValueChange={val => update({ y: val })} />
				</div>
				<div className="space-y-1">
					<Label htmlFor="prop-w">Width</Label>
					<NumericInput
						id="prop-w"
						min={minSize.width}
						value={Math.round(element.width)}
						onValueChange={val => update({ width: val })}
					/>
				</div>
				<div className="space-y-1">
					<Label htmlFor="prop-h">Height</Label>
					<NumericInput
						id="prop-h"
						min={minSize.height}
						value={Math.round(element.height)}
						onValueChange={val => update({ height: val })}
					/>
				</div>
			</div>

			<div className="space-y-1">
				<Label htmlFor="prop-rotation">Rotation (°)</Label>
				<NumericInput
					id="prop-rotation"
					min={-360}
					max={360}
					value={Math.round(element.rotation)}
					onValueChange={val => update({ rotation: ((val % 360) + 360) % 360 })}
				/>
			</div>

			<div className="flex items-center gap-1.5 pt-1">
				<Button
					variant="outline"
					size="sm"
					className="flex-1"
					title="Bring forward"
					onClick={() => onReorder("forward")}>
					<ArrowUp className="h-3.5 w-3.5" /> Forward
				</Button>
				<Button
					variant="outline"
					size="sm"
					className="flex-1"
					title="Send backward"
					onClick={() => onReorder("backward")}>
					<ArrowDown className="h-3.5 w-3.5" /> Back
				</Button>
			</div>

			<div className="flex items-center gap-1.5">
				<Button variant="outline" size="sm" className="flex-1" onClick={onDuplicate}>
					<Copy className="h-3.5 w-3.5" /> Duplicate
				</Button>
				<Button variant="destructive" size="sm" className="flex-1" onClick={onDelete}>
					<Trash2 className="h-3.5 w-3.5" /> Delete
				</Button>
			</div>
		</div>
	);
}
