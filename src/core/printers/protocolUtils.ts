import type { PrinterTransport, RasterData } from "./types";

export const PHOMEMO_CMD = {
	// 1F 11 02 nn (shared hardware density command across P12/A30/D-series/M02/M03/T02/M04)
	DENSITY: (level: number) => new Uint8Array([0x1f, 0x11, 0x02, level]),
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
		const chunk = data.slice(i, Math.min(i + effectiveChunkSize, total));
		await transport.send(chunk);
		await transport.delay(delayMs);
		if (onProgress && total > 0) {
			onProgress(Math.round(((i + chunk.length) / total) * 100));
		}
	}
}
