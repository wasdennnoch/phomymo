import type { MediaTrackingMode } from "@/core/schemas/label";
import type { PrinterTransport, RasterData } from "./types";

export const ESCPOS_CMD = {
	INIT: new Uint8Array([0x1b, 0x40]),
	RASTER_HEADER: (widthBytes: number, heightLines: number) =>
		new Uint8Array([
			0x1d,
			0x76,
			0x30,
			0x00,
			widthBytes & 0xff,
			(widthBytes >> 8) & 0xff,
			heightLines & 0xff,
			(heightLines >> 8) & 0xff,
		]),
} as const;

export const PHOMEMO_CMD = {
	// 1F 11 02 nn (shared hardware density command across QuinPrinter & Phomemo models)
	DENSITY: (level: number) => new Uint8Array([0x1f, 0x11, 0x02, level]),
	SPEED_BLE: (speed: number) => new Uint8Array([0x1f, 0x11, 0x23, Math.max(1, Math.min(255, Math.round(speed)))]),
	SPEED_USB: (speed: number) => new Uint8Array([0x1b, 0x4e, 0x0d, Math.max(1, Math.min(255, Math.round(speed)))]),
	MEDIA_TYPE: (type: number) => new Uint8Array([0x1f, 0x11, type]),
	COPIES: (copies: number) => new Uint8Array([0x1f, 0x11, 0x21, Math.max(1, Math.min(255, Math.round(copies)))]),
	LEFT_OFFSET: (bytes: number) => new Uint8Array([0x1f, 0x11, 0x24, Math.max(0, Math.min(255, Math.round(bytes)))]),
	COMPRESSION: (enabled: boolean) => new Uint8Array([0x1f, 0x11, 0x35, enabled ? 0x01 : 0x00]),
	CUT: new Uint8Array([0x1f, 0x11, 0x3c]),
	AUTO_CUT: (enabled: boolean) => new Uint8Array([0x1f, 0x11, enabled ? 0xa0 : 0xa3]),
	HALF_CUT: (enabled: boolean) => new Uint8Array([0x1f, 0x11, enabled ? 0xa1 : 0xa4]),
	CHAIN_PRINT: (enabled: boolean) => new Uint8Array([0x1f, 0x11, enabled ? 0xa2 : 0xa5]),
	ANTI_CREASE: (level: "off" | "low" | "high") =>
		new Uint8Array([0x1f, 0x11, 0x88, level === "low" ? 0x01 : level === "high" ? 0x02 : 0x03]),
	PAPER_SENSOR: (enabled: boolean) => new Uint8Array([0x1f, 0x11, 0x75, enabled ? 0x00 : 0x01]),
	AUTO_POWER_OFF: (minutes: number) =>
		new Uint8Array([0x1b, 0x4e, 0x07, Math.max(0, Math.min(255, Math.round(minutes)))]),
	FEED_LINES: (lines: number) => new Uint8Array([0x1b, 0x64, Math.max(0, Math.min(255, Math.round(lines)))]),
	// ESC @ + GS v 0 \0 + 16-bit LE widthBytes + 16-bit LE rows
	RASTER_INIT_HEADER: (widthBytes: number, rows: number) =>
		new Uint8Array([
			0x1b,
			0x40,
			0x1d,
			0x76,
			0x30,
			0x00,
			widthBytes & 0xff,
			(widthBytes >> 8) & 0xff,
			rows & 0xff,
			(rows >> 8) & 0xff,
		]),
} as const;

export const MEDIA_TYPE_GAP = 0x0a;
export const MEDIA_TYPE_CONTINUOUS = 0x0b;
const MEDIA_TYPE_BLACK_MARK = 0x26;
const MEDIA_TYPE_TRANSPARENT = 0x4e;

export function isDevicePickerCancelled(err: unknown): boolean {
	if (typeof err !== "object" || err === null) return false;
	const { name, message } = err as { name?: unknown; message?: unknown };
	if (typeof name !== "string") return false;
	if (name === "AbortError") return true;
	return name === "NotFoundError" && typeof message === "string" && /cancel|no device selected/i.test(message);
}

export function resolveEscPosMediaByte(mediaTracking: MediaTrackingMode | undefined, defaultByte: number): number {
	switch (mediaTracking) {
		case "gap":
			return MEDIA_TYPE_GAP;
		case "continuous":
			return MEDIA_TYPE_CONTINUOUS;
		case "black-mark":
			return MEDIA_TYPE_BLACK_MARK;
		case "transparent":
			return MEDIA_TYPE_TRANSPARENT;
		default:
			return defaultByte;
	}
}

export function mapDensityFromTable<T>(density: number, table: readonly T[]): T {
	const idx = Math.min(table.length - 1, Math.max(0, Math.round(density) - 1));
	return table[idx];
}

export function mapLinearDensity(density: number, uiMax: number, hwMax: number): number {
	const clamped = Math.min(uiMax, Math.max(1, Math.round(density)));
	return Math.max(1, Math.round((clamped / uiMax) * hwMax));
}

/**
 * Center-crop raster rows horizontally if widthBytes exceeds the printer's physical head width.
 */
export function clampRasterWidth(raster: RasterData, maxWidthBytes: number): RasterData {
	if (raster.widthBytes <= maxWidthBytes) return raster;
	const srcOffset = Math.floor((raster.widthBytes - maxWidthBytes) / 2);
	const out = new Uint8Array(maxWidthBytes * raster.heightLines);
	for (let row = 0; row < raster.heightLines; row++) {
		const srcStart = row * raster.widthBytes + srcOffset;
		out.set(raster.data.subarray(srcStart, srcStart + maxWidthBytes), row * maxWidthBytes);
	}
	return { data: out, widthBytes: maxWidthBytes, heightLines: raster.heightLines };
}

/**
 * Rotate 1-bit packed raster data 90 degrees clockwise.
 * Tape printers (P12, D30) feed lengthwise, so landscape designs rotate sideways.
 */
export function rotateRaster90CW(raster: RasterData): RasterData {
	const { data, widthBytes, heightLines } = raster;
	const srcWidthPx = widthBytes * 8;
	const srcHeightPx = heightLines;

	const dstWidthPx = srcHeightPx;
	const dstHeightPx = srcWidthPx;
	const dstWidthBytes = Math.ceil(dstWidthPx / 8);
	const rotated = new Uint8Array(dstWidthBytes * dstHeightPx);

	for (let srcY = 0; srcY < srcHeightPx; srcY++) {
		for (let srcX = 0; srcX < srcWidthPx; srcX++) {
			const srcByteIdx = srcY * widthBytes + (srcX >> 3);
			const srcBitIdx = 7 - (srcX & 7);
			if ((data[srcByteIdx] >> srcBitIdx) & 1) {
				const dstX = srcHeightPx - 1 - srcY;
				const dstY = srcX;
				const dstByteIdx = dstY * dstWidthBytes + (dstX >> 3);
				const dstBitIdx = 7 - (dstX & 7);
				rotated[dstByteIdx] |= 1 << dstBitIdx;
			}
		}
	}

	return {
		data: rotated,
		widthBytes: dstWidthBytes,
		heightLines: dstHeightPx,
	};
}

/**
 * Rotate 1-bit packed raster data 90 degrees counter-clockwise (used for S821 A5 portrait sheets).
 */
export function rotateRaster90CCW(raster: RasterData): RasterData {
	const { data, widthBytes, heightLines } = raster;
	const srcWidthPx = widthBytes * 8;
	const srcHeightPx = heightLines;

	const dstWidthPx = srcHeightPx;
	const dstHeightPx = srcWidthPx;
	const dstWidthBytes = Math.ceil(dstWidthPx / 8);
	const rotated = new Uint8Array(dstWidthBytes * dstHeightPx);

	for (let srcY = 0; srcY < srcHeightPx; srcY++) {
		for (let srcX = 0; srcX < srcWidthPx; srcX++) {
			const srcByteIdx = srcY * widthBytes + (srcX >> 3);
			const srcBitIdx = 7 - (srcX & 7);
			if ((data[srcByteIdx] >> srcBitIdx) & 1) {
				const dstX = srcY;
				const dstY = srcWidthPx - 1 - srcX;
				const dstByteIdx = dstY * dstWidthBytes + (dstX >> 3);
				const dstBitIdx = 7 - (dstX & 7);
				rotated[dstByteIdx] |= 1 << dstBitIdx;
			}
		}
	}

	return {
		data: rotated,
		widthBytes: dstWidthBytes,
		heightLines: dstHeightPx,
	};
}

function reverseByteBits(byte: number): number {
	let b = byte;
	b = ((b & 0xf0) >> 4) | ((b & 0x0f) << 4);
	b = ((b & 0xcc) >> 2) | ((b & 0x33) << 2);
	b = ((b & 0xaa) >> 1) | ((b & 0x55) << 1);
	return b;
}

/**
 * Rotate 1-bit packed raster data 180 degrees (used for inverted-mount tape printers like F12 and M950).
 */
export function rotateRaster180(raster: RasterData): RasterData {
	const { data, widthBytes, heightLines } = raster;
	const out = new Uint8Array(data.length);
	for (let y = 0; y < heightLines; y++) {
		const dstRow = (heightLines - 1 - y) * widthBytes;
		const srcRow = y * widthBytes;
		for (let bx = 0; bx < widthBytes; bx++) {
			out[dstRow + (widthBytes - 1 - bx)] = reverseByteBits(data[srcRow + bx]);
		}
	}
	return { data: out, widthBytes, heightLines };
}

/**
 * Shift 1-bit packed raster data by (dxPx, dyPx) pixels for print alignment calibration.
 */
export function shiftRaster(raster: RasterData, dxPx: number, dyPx: number): RasterData {
	const dx = Math.round(dxPx);
	const dy = Math.round(dyPx);
	if (dx === 0 && dy === 0) return raster;

	const { data, widthBytes, heightLines } = raster;
	const widthPx = widthBytes * 8;
	const out = new Uint8Array(data.length);

	for (let srcY = 0; srcY < heightLines; srcY++) {
		const dstY = srcY + dy;
		if (dstY < 0 || dstY >= heightLines) continue;
		const srcRow = srcY * widthBytes;
		const dstRow = dstY * widthBytes;
		for (let srcX = 0; srcX < widthPx; srcX++) {
			const dstX = srcX + dx;
			if (dstX < 0 || dstX >= widthPx) continue;
			if ((data[srcRow + (srcX >> 3)] >> (7 - (srcX & 7))) & 1) {
				out[dstRow + (dstX >> 3)] |= 1 << (7 - (dstX & 7));
			}
		}
	}

	return { data: out, widthBytes, heightLines };
}

/**
 * Prepend/append blank raster rows along the tape feed axis for exact mm leading/trailing gaps.
 */
export function padRasterRows(raster: RasterData, leadRows: number, trailRows: number): RasterData {
	const safeLead = Math.max(0, Math.round(leadRows));
	const safeTrail = Math.max(0, Math.round(trailRows));
	if (safeLead === 0 && safeTrail === 0) return raster;

	const totalRows = safeLead + raster.heightLines + safeTrail;
	const padded = new Uint8Array(raster.widthBytes * totalRows);
	padded.set(raster.data, safeLead * raster.widthBytes);

	return {
		data: padded,
		widthBytes: raster.widthBytes,
		heightLines: totalRows,
	};
}

export async function sendChunked(
	transport: PrinterTransport,
	data: Uint8Array,
	chunkSize: number,
	delayMs: number,
	onProgress?: (percent: number) => void,
): Promise<void> {
	const transportMax = transport.getMaxChunkSize?.() ?? null;
	const effectiveChunkSize = transportMax !== null && transportMax > 0 ? Math.min(chunkSize, transportMax) : chunkSize;
	const total = data.length;
	for (let i = 0; i < total; i += effectiveChunkSize) {
		const abortReason = transport.getAbortError?.();
		if (abortReason) {
			throw new Error(abortReason);
		}
		const chunk = data.slice(i, Math.min(i + effectiveChunkSize, total));
		await transport.send(chunk);
		await transport.delay(delayMs);
		if (onProgress && total > 0) {
			onProgress(Math.round(((i + chunk.length) / total) * 100));
		}
	}
}
