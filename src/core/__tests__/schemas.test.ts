import { describe, expect, it } from "vitest";
import * as v from "valibot";
import { LabelSizeSchema, PrintSettingsSchema, TextElementSchema, safeParseExportedDesign } from "../schemas/label";

describe("Valibot label schemas", () => {
	it("defaults text autoScale to true and verticalAlign to middle", () => {
		const parsed = v.parse(TextElementSchema, {
			id: "txt-1",
			type: "text",
			x: 0,
			y: 0,
			width: 150,
			height: 96,
			text: "Hello",
		});
		expect(parsed.autoScale).toBe(true);
		expect(parsed.verticalAlign).toBe("middle");
		expect(parsed.rotation).toBe(0);
	});

	it("allows label widths up to 500mm for continuous tape", () => {
		const parsed = v.parse(LabelSizeSchema, {
			mode: "continuous",
			widthMm: 350,
			heightMm: 12,
			continuous: true,
			autoWidth: true,
		});
		expect(parsed.widthMm).toBe(350);
		expect(() =>
			v.parse(LabelSizeSchema, {
				mode: "custom",
				widthMm: 600,
				heightMm: 12,
				continuous: false,
				autoWidth: false,
			}),
		).toThrow();
	});

	it("validates print density range 1..15 and A4 label heights", () => {
		const parsed = v.safeParse(PrintSettingsSchema, { printerId: "p12", density: 6, copies: 1 });
		expect(parsed.success).toBe(true);
		if (parsed.success) {
			expect(parsed.output.feedAfterPrint).toBe(true);
			expect(parsed.output.leadMarginMm).toBe(0);
			expect(parsed.output.trailMarginMm).toBe(0);
		}
		expect(v.safeParse(PrintSettingsSchema, { printerId: "pm241", density: 15, copies: 1 }).success).toBe(true);
		expect(v.safeParse(PrintSettingsSchema, { printerId: "p12", density: 16, copies: 1 }).success).toBe(false);
		expect(v.safeParse(PrintSettingsSchema, { printerId: "p12", density: 0, copies: 1 }).success).toBe(false);
		expect(
			v.safeParse(LabelSizeSchema, {
				mode: "preset",
				widthMm: 210,
				heightMm: 297,
				continuous: false,
				autoWidth: false,
			}).success,
		).toBe(true);
		expect(
			v.safeParse(LabelSizeSchema, {
				mode: "custom",
				widthMm: 210,
				heightMm: 450,
				continuous: false,
				autoWidth: false,
			}).success,
		).toBe(false);
	});

	it("validates exported design JSON payload", () => {
		const valid = safeParseExportedDesign({
			name: "Cable Label",
			labelSize: { mode: "continuous", widthMm: 40, heightMm: 12, continuous: true, autoWidth: true },
			elements: [
				{ id: "1", type: "text", x: 0, y: 0, width: 150, height: 96, text: "Router" },
				{ id: "2", type: "qr", x: 150, y: 8, width: 80, height: 80, qrData: "https://example.com" },
			],
		});
		expect(valid.success).toBe(true);

		const invalid = safeParseExportedDesign({ labelSize: {}, elements: "nope" });
		expect(invalid.success).toBe(false);
	});

	it.each([
		{ label: "base64 PNG", imageData: "data:image/png;base64,AAAA", valid: true },
		{ label: "base64 JPEG", imageData: "data:image/jpeg;base64,/9j/4AAQ==", valid: true },
		{ label: "base64 WebP", imageData: "data:image/webp;base64,UklGRg==", valid: true },
		{ label: "base64 SVG", imageData: "data:image/svg+xml;base64,PHN2Zz48L3N2Zz4=", valid: true },
		{ label: "HTTPS remote URL", imageData: "https://tracker.example/pixel.png", valid: false },
		{ label: "HTTP remote URL", imageData: "http://tracker.example/pixel.png", valid: false },
		{ label: "protocol-relative URL", imageData: "//tracker.example/pixel.png", valid: false },
		{ label: "non-image data URI", imageData: "data:text/html;base64,AAAA", valid: false },
		{ label: "non-base64 SVG data URI", imageData: "data:image/svg+xml,<svg></svg>", valid: false },
		{ label: "empty base64 payload", imageData: "data:image/png;base64,", valid: false },
		{ label: "blob URL", imageData: "blob:https://example.com/1234", valid: false },
	])("validates imageData ($label -> $valid)", ({ imageData, valid }) => {
		const res = safeParseExportedDesign({
			labelSize: { mode: "custom", widthMm: 40, heightMm: 30, continuous: false, autoWidth: false },
			elements: [
				{ id: "1", type: "image", x: 0, y: 0, width: 80, height: 80, imageData, naturalWidth: 1, naturalHeight: 1 },
			],
		});
		expect(res.success).toBe(valid);
	});

	it("migrates legacy rectangle and triangle shapes to polygon on parse", () => {
		const res = safeParseExportedDesign({
			labelSize: { mode: "custom", widthMm: 40, heightMm: 30, continuous: false, autoWidth: false },
			elements: [
				{ id: "rect-1", type: "shape", shapeType: "rectangle", x: 0, y: 0, width: 40, height: 40, cornerRadius: 10 },
				{ id: "tri-1", type: "shape", shapeType: "triangle", x: 40, y: 0, width: 40, height: 40, cornerRadius: 5 },
				{ id: "star-1", type: "shape", shapeType: "star", x: 80, y: 0, width: 40, height: 40, points: 6 },
			],
		});
		expect(res.success).toBe(true);
		if (res.success) {
			const [rect, tri, star] = res.output.elements;
			expect(
				rect.type === "shape" && rect.shapeType === "polygon" && rect.sides === 4 && rect.cornerRadius === 10,
			).toBe(true);
			expect(tri.type === "shape" && tri.shapeType === "polygon" && tri.sides === 3 && tri.cornerRadius === 0).toBe(
				true,
			);
			expect(star.type === "shape" && star.shapeType === "star" && star.points === 6).toBe(true);
		}
	});
});
