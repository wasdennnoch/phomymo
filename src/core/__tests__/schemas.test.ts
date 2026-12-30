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
});
