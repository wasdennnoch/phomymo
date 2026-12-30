const DICT_BITS = 14;
const DICT_SIZE = 1 << DICT_BITS;
const DICT_MASK = DICT_SIZE - 1;

const M2_MAX_OFFSET = 0x0800; // 2048
const M3_MAX_OFFSET = 0x4000; // 16384
const M4_MAX_OFFSET = 0xbfff; // 49151
const M2_MAX_LEN = 8;
const M3_MAX_LEN = 33;
const M4_MAX_LEN = 9;

const M3_MARKER = 32;
const M4_MARKER = 16;
const EOF_MARKER = 17;

const DEFAULT_MINILZO_BLOCK_SIZE = 4096;

function writeLongLength(out: number[], extra: number): void {
	let remaining = extra;
	while (remaining > 255) {
		remaining -= 255;
		out.push(0);
	}
	out.push(remaining);
}

function emitLiterals(out: number[], input: Uint8Array, literalStart: number, count: number): void {
	if (count === 0) return;

	if (count <= 3) {
		out[out.length - 2] |= count;
	} else if (count <= 18) {
		out.push(count - 3);
	} else {
		out.push(0);
		writeLongLength(out, count - 18);
	}

	for (let i = 0; i < count; i++) {
		out.push(input[literalStart + i]);
	}
}

function emitMatch(out: number[], matchLen: number, matchOffset: number): void {
	if (matchLen <= M2_MAX_LEN && matchOffset <= M2_MAX_OFFSET) {
		const offset = matchOffset - 1;
		out.push(((matchLen - 1) << 5) | ((offset & 7) << 2));
		out.push(offset >> 3);
		return;
	}

	if (matchOffset <= M3_MAX_OFFSET) {
		const offset = matchOffset - 1;
		if (matchLen <= M3_MAX_LEN) {
			out.push(M3_MARKER | (matchLen - 2));
		} else {
			out.push(M3_MARKER);
			writeLongLength(out, matchLen - M3_MAX_LEN);
		}
		out.push((offset & 63) << 2);
		out.push(offset >> 6);
		return;
	}

	const offset = matchOffset - M3_MAX_OFFSET;
	const marker = M4_MARKER | ((offset & 0x4000) >> 11);
	if (matchLen <= M4_MAX_LEN) {
		out.push(marker | (matchLen - 2));
	} else {
		out.push(marker);
		writeLongLength(out, matchLen - M4_MAX_LEN);
	}
	out.push((offset & 63) << 2);
	out.push((offset >> 6) & 0xff);
}

function hash4(input: Uint8Array, pos: number): number {
	const v = input[pos] | (input[pos + 1] << 8) | (input[pos + 2] << 16) | (input[pos + 3] << 24);
	return (Math.imul(v, 0x1824429d) >>> (32 - DICT_BITS)) & DICT_MASK;
}

/**
 * Standard LZO1X-1 compressor compatible with miniLZO's lzo1x_decompress_safe
 * used in Phomemo / Print Master / Labelife printer firmware.
 */
export function lzo1xCompress(input: Uint8Array): Uint8Array {
	const len = input.length;
	const out: number[] = [];

	if (len === 0) {
		return new Uint8Array([EOF_MARKER, 0, 0]);
	}

	let literalStart = 0;

	if (len > 20) {
		const dict = new Int32Array(DICT_SIZE).fill(-1);
		const ipLimit = len - 20;
		const matchEnd = len - 5;
		let ip = 4;

		while (ip < ipLimit) {
			const h = hash4(input, ip);
			const candidate = dict[h];
			dict[h] = ip;

			const offset = ip - candidate;
			if (
				candidate < 0 ||
				offset <= 0 ||
				offset > M4_MAX_OFFSET ||
				input[candidate] !== input[ip] ||
				input[candidate + 1] !== input[ip + 1] ||
				input[candidate + 2] !== input[ip + 2]
			) {
				ip += 1 + ((ip - literalStart) >>> 5);
				continue;
			}

			// M3/M4 short matches of length 3 require offset <= M2_MAX_OFFSET;
			// otherwise require at least 4 matching bytes.
			if (offset > M2_MAX_OFFSET && input[candidate + 3] !== input[ip + 3]) {
				ip += 1 + ((ip - literalStart) >>> 5);
				continue;
			}

			const litCount = ip - literalStart;
			if (litCount > 0) {
				if (out.length === 0 && litCount <= 3) {
					out.push(EOF_MARKER + litCount);
					for (let i = 0; i < litCount; i++) {
						out.push(input[literalStart + i]);
					}
				} else {
					emitLiterals(out, input, literalStart, litCount);
				}
			}

			let matchLen = 3;
			while (ip + matchLen < matchEnd && input[candidate + matchLen] === input[ip + matchLen]) {
				matchLen++;
			}

			emitMatch(out, matchLen, offset);
			ip += matchLen;
			literalStart = ip;
		}
	}

	const remaining = len - literalStart;
	if (remaining > 0) {
		if (out.length === 0 && remaining <= 238) {
			out.push(EOF_MARKER + remaining);
			for (let i = 0; i < remaining; i++) {
				out.push(input[literalStart + i]);
			}
		} else {
			emitLiterals(out, input, literalStart, remaining);
		}
	}

	out.push(EOF_MARKER, 0, 0);
	return new Uint8Array(out);
}

function concatChunks(chunks: Uint8Array[]): Uint8Array {
	let totalLength = 0;
	for (const chunk of chunks) {
		totalLength += chunk.length;
	}
	const result = new Uint8Array(totalLength);
	let offset = 0;
	for (const chunk of chunks) {
		result.set(chunk, offset);
		offset += chunk.length;
	}
	return result;
}

/**
 * ESC/POS 1F 11 35 01 chunked MiniLZO framing (Print Master, Phomemo, Labelife).
 * Splits raw monochrome raster into 4096-byte blocks, each prefixed with a 3-byte LE length.
 */
export function encodeEscPosMiniLzo(raster: Uint8Array, blockSize = DEFAULT_MINILZO_BLOCK_SIZE): Uint8Array {
	if (raster.length === 0) return new Uint8Array(0);

	const parts: Uint8Array[] = [];
	for (let offset = 0; offset < raster.length; offset += blockSize) {
		const compressed = lzo1xCompress(raster.subarray(offset, Math.min(offset + blockSize, raster.length)));
		const len = compressed.length;
		const header = new Uint8Array([len & 0xff, (len >> 8) & 0xff, (len >> 16) & 0xff]);
		parts.push(header, compressed);
	}
	return concatChunks(parts);
}

/**
 * TSPL Mode 3 whole-image MiniLZO payload (Labelife PM-241 / Print Master B246D).
 */
export function encodeTsplMode3MiniLzo(invertedBitmap: Uint8Array): Uint8Array {
	return lzo1xCompress(invertedBitmap);
}

/**
 * TSPL Mode 4 chunked MiniLZO payload (Labelife D520BT / SSSGETBMAPMODE:4).
 * Splits inverted TSPL bitmap into 4096-byte blocks, each prefixed with a 4-byte LE length,
 * terminated with four zero bytes.
 */
export function encodeTsplMode4MiniLzo(invertedBitmap: Uint8Array, blockSize = DEFAULT_MINILZO_BLOCK_SIZE): Uint8Array {
	if (invertedBitmap.length === 0) return new Uint8Array(0);

	const parts: Uint8Array[] = [];
	for (let offset = 0; offset < invertedBitmap.length; offset += blockSize) {
		const compressed = lzo1xCompress(
			invertedBitmap.subarray(offset, Math.min(offset + blockSize, invertedBitmap.length)),
		);
		const len = compressed.length;
		const header = new Uint8Array([len & 0xff, (len >> 8) & 0xff, (len >> 16) & 0xff, (len >> 24) & 0xff]);
		parts.push(header, compressed);
	}
	parts.push(new Uint8Array([0, 0, 0, 0]));
	return concatChunks(parts);
}
