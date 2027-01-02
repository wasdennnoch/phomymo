import { describe, expect, it, vi } from "vitest";
import { AVAILABLE_FONTS, type LabelElement } from "../schemas/label";
import { ensureFontsForElements, normalizeFontFamily } from "../rendering/fonts";
import {
	calculateAutoScaleFontSize,
	calculateAutoTextWidth,
	computeTextVerticalStart,
	measureTextBlock,
	wrapText,
} from "../rendering/textMetrics";

/**
 * Deterministic mock CanvasRenderingContext2D that models realistic font metrics
 * (cap height = 0.72 * fontSize, descender = 0.18 * fontSize, avg char width = 0.58 * fontSize).
 */
function createMockCtx(): CanvasRenderingContext2D {
	let font = "normal normal 24px sans-serif";
	const parseSize = () => {
		const match = /(\d+(?:\.\d+)?)px/.exec(font);
		return match ? Number(match[1]) : 24;
	};

	return {
		get font() {
			return font;
		},
		set font(val: string) {
			font = val;
		},
		textBaseline: "alphabetic",
		measureText(text: string) {
			const size = parseSize();
			const hasDescender = /[gjpqy]/.test(text);
			return {
				width: text.length * size * 0.58,
				actualBoundingBoxAscent: size * 0.72,
				actualBoundingBoxDescent: hasDescender ? size * 0.18 : 0,
			} as TextMetrics;
		},
	} as unknown as CanvasRenderingContext2D;
}

describe("textMetrics", () => {
	it("wraps words to maxWidth unless noWrap is true", () => {
		const ctx = createMockCtx();
		ctx.font = "normal normal 20px sans-serif";
		expect(wrapText(ctx, "HELLO WORLD TEST", 100, false)).toEqual(["HELLO", "WORLD", "TEST"]);
		expect(wrapText(ctx, "HELLO WORLD TEST", 100, true)).toEqual(["HELLO WORLD TEST"]);
	});

	it("preserves leading and consecutive whitespace when wrapping text", () => {
		const ctx = createMockCtx();
		ctx.font = "normal normal 20px sans-serif";
		expect(wrapText(ctx, "  HELLO", 200, false)).toEqual(["  HELLO"]);
		expect(wrapText(ctx, "   A  B\n  C", 200, false)).toEqual(["   A  B", "  C"]);
		// Leading spaces remain attached even if the indented first word exceeds maxWidth
		expect(wrapText(ctx, "  SUPERLONGWORD", 50, false)).toEqual(["  SUPERLONGWORD"]);
	});

	it("centers text symmetrically inside boxHeight using actual glyph ascent & descent", () => {
		const ctx = createMockCtx();
		const fontSize = 100;
		ctx.font = `normal normal ${fontSize}px sans-serif`;
		const metrics = measureTextBlock(ctx, ["HELLO"], fontSize);

		// Ink height = 72px (ascent=72, descent=0) in a 96px box -> 12px top margin, 12px bottom margin
		const baselineY = computeTextVerticalStart("middle", 96, metrics);
		const inkTop = baselineY - metrics.firstAscent;
		const inkBottom = baselineY + metrics.lastDescent;

		expect(inkTop).toBeCloseTo(12, 4);
		expect(96 - inkBottom).toBeCloseTo(12, 4);
		expect(inkTop).toBeCloseTo(96 - inkBottom, 4);
	});

	it("auto-scales uppercase text to fill the entire box height without dead vertical margin", () => {
		const ctx = createMockCtx();
		const boxHeight = 96;
		const fontSize = calculateAutoScaleFontSize(
			ctx,
			{
				text: "HI",
				fontFamily: "sans-serif",
				fontWeight: "normal",
				fontStyle: "normal",
				noWrap: false,
			},
			300,
			boxHeight,
		);

		// Since cap height = 0.72 * fontSize, fontSize must exceed boxHeight (~133px) to fill 96px
		expect(fontSize).toBeGreaterThan(boxHeight);
		ctx.font = `normal normal ${fontSize}px sans-serif`;
		const metrics = measureTextBlock(ctx, ["HI"], fontSize);
		expect(metrics.height).toBeLessThanOrEqual(boxHeight);
		expect(metrics.height).toBeGreaterThan(boxHeight - 2);
	});

	it("auto-computes snug box width matching text content length", () => {
		const ctx = createMockCtx();
		const base = {
			fontSize: 24,
			fontFamily: "sans-serif",
			fontWeight: "normal" as const,
			fontStyle: "normal" as const,
			autoScale: true,
		};

		const shortW = calculateAutoTextWidth(ctx, { ...base, text: "HI" }, 96);
		const longW = calculateAutoTextWidth(ctx, { ...base, text: "KITCHEN SPICES" }, 96);
		expect(longW).toBeGreaterThan(shortW * 4);

		// Fixed font size mode measures directly at fontSize
		const manualW = calculateAutoTextWidth(ctx, { ...base, autoScale: false, fontSize: 20, text: "ABCD" }, 96);
		expect(manualW).toBeGreaterThanOrEqual(48);
		expect(manualW).toBeLessThan(shortW);
	});

	it("maps legacy system font stacks to bundled fonts and preserves bundled/custom font families", () => {
		expect(AVAILABLE_FONTS).toHaveLength(7);
		expect(normalizeFontFamily('system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif')).toBe(
			'"Inter", sans-serif',
		);
		expect(normalizeFontFamily("Arial, Helvetica, sans-serif")).toBe('"Inter", sans-serif');
		expect(normalizeFontFamily('Georgia, "Times New Roman", serif')).toBe('"Merriweather", serif');
		expect(normalizeFontFamily('"Courier New", ui-monospace, monospace')).toBe('"JetBrains Mono", monospace');
		expect(normalizeFontFamily('Impact, "Arial Black", sans-serif')).toBe('"Anton", sans-serif');
		expect(normalizeFontFamily('"Caveat", cursive')).toBe('"Caveat", cursive');
	});

	it("loads unique font faces for text elements via FontFaceSet when available", async () => {
		const load = vi.fn(async () => []);
		const fakeFontSet = { load, ready: Promise.resolve() };
		const prevFonts = Object.getOwnPropertyDescriptor(document, "fonts");
		Object.defineProperty(document, "fonts", { value: fakeFontSet, configurable: true });

		try {
			const elements: LabelElement[] = [
				{
					id: "t1",
					type: "text",
					x: 0,
					y: 0,
					width: 100,
					height: 40,
					rotation: 0,
					text: "Hello",
					fontSize: 24,
					fontFamily: '"JetBrains Mono", monospace',
					fontWeight: "bold",
					fontStyle: "italic",
					textDecoration: "none",
					align: "left",
					verticalAlign: "middle",
					color: "black",
					background: "transparent",
					noWrap: false,
					clipOverflow: false,
					autoScale: true,
					autoWidth: true,
				},
				{
					id: "s1",
					type: "shape",
					shapeType: "polygon",
					x: 0,
					y: 0,
					width: 40,
					height: 40,
					rotation: 0,
					fill: "none",
					stroke: "black",
					strokeWidth: 2,
					cornerRadius: 4,
					sides: 4,
					points: 5,
				},
			];

			await ensureFontsForElements(elements);
			expect(load).toHaveBeenCalledTimes(1);
			expect(load).toHaveBeenCalledWith('italic 700 24px "JetBrains Mono", monospace');
		} finally {
			if (prevFonts) {
				Object.defineProperty(document, "fonts", prevFonts);
			} else {
				delete (document as unknown as Record<string, unknown>).fonts;
			}
		}
	});
});
