import type { DitherFill, ImageElement, LabelElement, ShapeElement } from "@/core/schemas/label";
import type { PrinterAlignment, RasterData } from "@/core/printers/types";
import { drawTextElement } from "./textMetrics";
import {
	alignRasterToWidth,
	applyBrightnessContrast,
	bitsToRgba,
	ditherGrayscale,
	packBitsToRaster,
	rgbaToGrayscale,
	thresholdDither,
} from "./dither";
import { drawCodeCanvasInBox, renderBarcodeCanvas, renderQrCanvas } from "./barcode";
import { ensureFontsForElements } from "./fonts";

const imageCache = new Map<string, HTMLImageElement>();
const imagePending = new Map<string, Promise<HTMLImageElement>>();

export function getCachedImage(src: string): HTMLImageElement | null {
	const img = imageCache.get(src);
	return img && img.complete && img.naturalWidth > 0 ? img : null;
}

export function loadImage(src: string): Promise<HTMLImageElement> {
	const cached = getCachedImage(src);
	if (cached) return Promise.resolve(cached);

	const existing = imagePending.get(src);
	if (existing) return existing;

	const promise = new Promise<HTMLImageElement>((resolve, reject) => {
		const img = new Image();
		img.onload = () => {
			imageCache.set(src, img);
			imagePending.delete(src);
			resolve(img);
		};
		img.onerror = err => {
			imagePending.delete(src);
			reject(err instanceof Error ? err : new Error("Failed to load image"));
		};
		img.src = src;
	});

	imagePending.set(src, promise);
	return promise;
}

const DITHER_PATTERNS: Record<"dither-25" | "dither-50" | "dither-75", number[][]> = {
	"dither-25": [
		[1, 0, 0, 0],
		[0, 0, 0, 0],
		[0, 0, 1, 0],
		[0, 0, 0, 0],
	],
	"dither-50": [
		[1, 0, 1, 0],
		[0, 1, 0, 1],
		[1, 0, 1, 0],
		[0, 1, 0, 1],
	],
	"dither-75": [
		[1, 1, 1, 0],
		[1, 0, 1, 1],
		[1, 1, 1, 0],
		[1, 0, 1, 1],
	],
};

function resolveShapeFillStyle(
	ctx: CanvasRenderingContext2D,
	fill: DitherFill,
	backgroundColor = "#ffffff",
): string | CanvasPattern | null {
	if (fill === "none") return null;
	if (fill === "black") return "#000000";
	if (fill === "white") return backgroundColor;

	const matrix = DITHER_PATTERNS[fill];
	const tile = document.createElement("canvas");
	tile.width = 4;
	tile.height = 4;
	const tctx = tile.getContext("2d");
	if (!tctx) return "#888888";

	tctx.fillStyle = backgroundColor;
	tctx.fillRect(0, 0, 4, 4);
	tctx.fillStyle = "#000000";
	for (let y = 0; y < 4; y++) {
		for (let x = 0; x < 4; x++) {
			if (matrix[y][x]) {
				tctx.fillRect(x, y, 1, 1);
			}
		}
	}
	return ctx.createPattern(tile, "repeat");
}

export function drawShapeElement(ctx: CanvasRenderingContext2D, el: ShapeElement, backgroundColor = "#ffffff"): void {
	const { width, height, shapeType, fill, stroke, strokeWidth, cornerRadius } = el;
	const fillStyle = resolveShapeFillStyle(ctx, fill, backgroundColor);
	const hasStroke = stroke !== "none" && strokeWidth > 0;
	const strokeStyle = stroke === "white" ? backgroundColor : "#000000";

	ctx.save();

	if (shapeType === "line") {
		ctx.strokeStyle = hasStroke ? strokeStyle : "#000000";
		ctx.lineWidth = Math.max(1, strokeWidth);
		ctx.lineCap = "square";
		ctx.beginPath();
		ctx.moveTo(0, height / 2);
		ctx.lineTo(width, height / 2);
		ctx.stroke();
		ctx.restore();
		return;
	}

	// Inset stroked paths by half strokeWidth so outlines stay inside [0, width] x [0, height].
	const inset = hasStroke ? Math.min(strokeWidth / 2, width / 2, height / 2) : 0;
	const innerW = Math.max(0, width - inset * 2);
	const innerH = Math.max(0, height - inset * 2);

	ctx.beginPath();
	if (shapeType === "polygon" && el.sides === 4) {
		const r = Math.max(0, Math.min(cornerRadius - inset / 2, innerW / 2, innerH / 2));
		if (r > 0 && typeof ctx.roundRect === "function") {
			ctx.roundRect(inset, inset, innerW, innerH, r);
		} else if (r > 0) {
			ctx.moveTo(inset + r, inset);
			ctx.arcTo(inset + innerW, inset, inset + innerW, inset + innerH, r);
			ctx.arcTo(inset + innerW, inset + innerH, inset, inset + innerH, r);
			ctx.arcTo(inset, inset + innerH, inset, inset, r);
			ctx.arcTo(inset, inset, inset + innerW, inset, r);
			ctx.closePath();
		} else {
			ctx.rect(inset, inset, innerW, innerH);
		}
	} else if (shapeType === "ellipse") {
		ctx.ellipse(width / 2, height / 2, innerW / 2, innerH / 2, 0, 0, Math.PI * 2);
	} else if (shapeType === "polygon") {
		const sides = Math.max(3, Math.min(12, Math.round(el.sides)));
		const cx = width / 2;
		const cy = height / 2;
		const rx = innerW / 2;
		const ry = innerH / 2;
		for (let i = 0; i < sides; i++) {
			const angle = -Math.PI / 2 + (i * Math.PI * 2) / sides;
			const px = cx + Math.cos(angle) * rx;
			const py = cy + Math.sin(angle) * ry;
			if (i === 0) ctx.moveTo(px, py);
			else ctx.lineTo(px, py);
		}
		ctx.closePath();
	} else {
		const points = Math.max(4, Math.min(12, Math.round(el.points)));
		const total = points * 2;
		const cx = width / 2;
		const cy = height / 2;
		const outerRx = innerW / 2;
		const outerRy = innerH / 2;
		const innerRatio = 0.45;
		for (let i = 0; i < total; i++) {
			const angle = -Math.PI / 2 + (i * Math.PI * 2) / total;
			const rScale = i % 2 === 0 ? 1 : innerRatio;
			const px = cx + Math.cos(angle) * outerRx * rScale;
			const py = cy + Math.sin(angle) * outerRy * rScale;
			if (i === 0) ctx.moveTo(px, py);
			else ctx.lineTo(px, py);
		}
		ctx.closePath();
	}

	if (fillStyle) {
		ctx.fillStyle = fillStyle;
		ctx.fill();
	}
	if (hasStroke) {
		if (shapeType === "star" || (shapeType === "polygon" && el.sides !== 4)) {
			ctx.lineJoin = "round";
		}
		ctx.strokeStyle = strokeStyle;
		ctx.lineWidth = strokeWidth;
		ctx.stroke();
	}

	ctx.restore();
}

export function renderDitheredImageCanvas(el: ImageElement, img: HTMLImageElement, dpiScale = 1): HTMLCanvasElement {
	const w = Math.max(1, Math.round(el.width * dpiScale));
	const h = Math.max(1, Math.round(el.height * dpiScale));
	const canvas = document.createElement("canvas");
	canvas.width = w;
	canvas.height = h;
	const ctx = canvas.getContext("2d", { willReadFrequently: true });
	if (!ctx) return canvas;

	ctx.fillStyle = "#ffffff";
	ctx.fillRect(0, 0, w, h);
	ctx.drawImage(img, 0, 0, w, h);

	const imgData = ctx.getImageData(0, 0, w, h);
	const gray = applyBrightnessContrast(rgbaToGrayscale(imgData.data, w, h), el.brightness, el.contrast);
	const bits = ditherGrayscale(gray, w, h, el.dither);
	const rgba = bitsToRgba(bits, w, h);
	ctx.putImageData(new ImageData(new Uint8ClampedArray(rgba), w, h), 0, 0);

	return canvas;
}

function drawElement(
	ctx: CanvasRenderingContext2D,
	el: LabelElement,
	loadedImages?: Map<string, HTMLImageElement>,
	dpiScale = 1,
): void {
	ctx.save();
	const cx = el.x + el.width / 2;
	const cy = el.y + el.height / 2;
	ctx.translate(cx, cy);
	if (el.rotation) {
		ctx.rotate((el.rotation * Math.PI) / 180);
	}
	ctx.translate(-el.width / 2, -el.height / 2);

	switch (el.type) {
		case "text":
			drawTextElement(ctx, el);
			break;
		case "shape":
			drawShapeElement(ctx, el);
			break;
		case "barcode": {
			const res = renderBarcodeCanvas(el);
			if (res.canvas) {
				drawCodeCanvasInBox(ctx, res.canvas, el.width, el.height);
			}
			break;
		}
		case "qr": {
			const res = renderQrCanvas(el);
			if (res.canvas) {
				drawCodeCanvasInBox(ctx, res.canvas, el.width, el.height);
			}
			break;
		}
		case "image": {
			const img = loadedImages?.get(el.imageData) ?? getCachedImage(el.imageData);
			if (img) {
				const dithered = renderDitheredImageCanvas(el, img, dpiScale);
				ctx.imageSmoothingEnabled = false;
				ctx.drawImage(dithered, 0, 0, el.width, el.height);
			}
			break;
		}
	}

	ctx.restore();
}

export async function preloadElementImages(elements: LabelElement[]): Promise<Map<string, HTMLImageElement>> {
	const map = new Map<string, HTMLImageElement>();
	const imageEls = elements.filter((el): el is ImageElement => el.type === "image");
	await Promise.all(
		imageEls.map(async el => {
			try {
				const img = await loadImage(el.imageData);
				map.set(el.imageData, img);
			} catch {
				// Ignore broken images during rasterization
			}
		}),
	);
	return map;
}

const BASE_CANVAS_DPI = 203;

export interface RasterizeOptions {
	dpi?: number;
	targetWidthBytes?: number;
	alignment?: PrinterAlignment;
	mirror?: boolean;
}

export function dpiToCanvasScale(dpi?: number): number {
	return dpi && dpi > 0 && dpi !== BASE_CANVAS_DPI ? dpi / BASE_CANVAS_DPI : 1;
}

export function renderElementsToCanvas(
	elements: LabelElement[],
	widthPx: number,
	heightPx: number,
	shape: "rect" | "round" = "rect",
	loadedImages?: Map<string, HTMLImageElement>,
	dpiScale = 1,
): HTMLCanvasElement {
	const w = Math.max(1, Math.round(widthPx * dpiScale));
	const h = Math.max(1, Math.round(heightPx * dpiScale));
	const canvas = document.createElement("canvas");
	canvas.width = w;
	canvas.height = h;
	const ctx = canvas.getContext("2d", { willReadFrequently: true });
	if (!ctx) return canvas;

	ctx.fillStyle = "#ffffff";
	ctx.fillRect(0, 0, w, h);

	ctx.save();
	if (dpiScale !== 1) {
		ctx.scale(dpiScale, dpiScale);
	}

	if (shape === "round") {
		ctx.beginPath();
		ctx.ellipse(widthPx / 2, heightPx / 2, widthPx / 2, heightPx / 2, 0, 0, Math.PI * 2);
		ctx.clip();
	}

	for (const el of elements) {
		drawElement(ctx, el, loadedImages, dpiScale);
	}

	ctx.restore();

	return canvas;
}

export async function rasterizeLabel(
	elements: LabelElement[],
	widthPx: number,
	heightPx: number,
	shape: "rect" | "round" = "rect",
	options?: RasterizeOptions,
): Promise<RasterData> {
	const [loadedImages] = await Promise.all([preloadElementImages(elements), ensureFontsForElements(elements)]);
	const dpiScale = dpiToCanvasScale(options?.dpi);
	const canvas = renderElementsToCanvas(elements, widthPx, heightPx, shape, loadedImages, dpiScale);
	const ctx = canvas.getContext("2d", { willReadFrequently: true });
	if (!ctx) {
		return { data: new Uint8Array(0), widthBytes: 0, heightLines: 0 };
	}

	const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height);
	const gray = rgbaToGrayscale(imgData.data, canvas.width, canvas.height);
	// Per-element dithering is already applied to images and dither-filled shapes,
	// so thresholding at 128 preserves both exact dither dots and razor-sharp text/barcodes.
	const bits = thresholdDither(gray, canvas.width, canvas.height, 128);
	if (options?.mirror) {
		for (let y = 0; y < canvas.height; y++) {
			const row = y * canvas.width;
			for (let left = 0, right = canvas.width - 1; left < right; left++, right--) {
				const tmp = bits[row + left];
				bits[row + left] = bits[row + right];
				bits[row + right] = tmp;
			}
		}
	}
	const packed = packBitsToRaster(bits, canvas.width, canvas.height);

	if (options?.targetWidthBytes) {
		return alignRasterToWidth(packed, options.targetWidthBytes, options.alignment ?? "center");
	}
	return packed;
}

function parseHexRgb(hex: string): [number, number, number] {
	const clean = /^#[0-9a-f]{6}$/i.test(hex) ? hex.slice(1) : "ffffff";
	return [
		Number.parseInt(clean.slice(0, 2), 16),
		Number.parseInt(clean.slice(2, 4), 16),
		Number.parseInt(clean.slice(4, 6), 16),
	];
}

export function renderDitherPreviewCanvas(
	elements: LabelElement[],
	widthPx: number,
	heightPx: number,
	shape: "rect" | "round" = "rect",
	dpi?: number,
	backgroundColor = "#ffffff",
): HTMLCanvasElement {
	const canvas = renderElementsToCanvas(elements, widthPx, heightPx, shape, undefined, dpiToCanvasScale(dpi));
	const ctx = canvas.getContext("2d", { willReadFrequently: true });
	if (!ctx) return canvas;

	const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height);
	const gray = rgbaToGrayscale(imgData.data, canvas.width, canvas.height);
	const bits = thresholdDither(gray, canvas.width, canvas.height, 128);
	const rgba = bitsToRgba(bits, canvas.width, canvas.height);
	if (backgroundColor.toLowerCase() !== "#ffffff") {
		const [r, g, b] = parseHexRgb(backgroundColor);
		for (let i = 0; i < rgba.length; i += 4) {
			if (rgba[i] === 255) {
				rgba[i] = r;
				rgba[i + 1] = g;
				rgba[i + 2] = b;
			}
		}
	}
	ctx.putImageData(new ImageData(new Uint8ClampedArray(rgba), canvas.width, canvas.height), 0, 0);
	return canvas;
}
