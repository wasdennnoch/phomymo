import { describe, expect, it } from "vitest";
import {
	encodeEscPosMiniLzo,
	encodeTsplMode3MiniLzo,
	encodeTsplMode4MiniLzo,
	lzo1xCompress,
} from "../printers/minilzo";

/**
 * Reference LZO1X-1 decompressor matching miniLZO's lzo1x_decompress_safe state machine.
 */
function lzo1xDecompress(src: Uint8Array): Uint8Array {
	const out: number[] = [];
	let ip = 0;

	const copyLiterals = (count: number) => {
		for (let i = 0; i < count; i++) {
			if (ip >= src.length) throw new Error("Unexpected EOF during literal copy");
			out.push(src[ip++]);
		}
	};

	const copyMatch = (dist: number, length: number) => {
		if (dist <= 0 || dist > out.length) {
			throw new Error(`Invalid match distance ${dist} at output length ${out.length}`);
		}
		const start = out.length - dist;
		for (let i = 0; i < length; i++) {
			out.push(out[start + i]);
		}
	};

	const readExtendedLen = (base: number) => {
		let len = base;
		while (src[ip] === 0) {
			len += 255;
			ip++;
		}
		return len + src[ip++];
	};

	let t = src[ip++];
	let state: "loop" | "first_literal_run" | "match" = "loop";

	if (t > 17) {
		t -= 17;
		if (t < 4) {
			copyLiterals(t);
			t = src[ip++];
			state = "match";
		} else {
			copyLiterals(t);
			state = "first_literal_run";
		}
	} else {
		ip--;
	}

	while (ip <= src.length) {
		if (state === "loop") {
			t = src[ip++];
			if (t >= 16) {
				state = "match";
				continue;
			}
			if (t === 0) {
				t = readExtendedLen(15);
			}
			copyLiterals(t + 3);
			state = "first_literal_run";
			continue;
		}

		if (state === "first_literal_run") {
			t = src[ip++];
			if (t >= 16) {
				state = "match";
				continue;
			}
			const dist = 1 + 0x0800 + (t >> 2) + (src[ip++] << 2);
			copyMatch(dist, 3);
			const trail = t & 3;
			if (trail === 0) {
				state = "loop";
			} else {
				copyLiterals(trail);
				t = src[ip++];
				state = "match";
			}
			continue;
		}

		let dist: number;
		let length: number;
		let trail: number;

		if (t >= 64) {
			dist = 1 + ((t >> 2) & 7) + (src[ip++] << 3);
			length = (t >> 5) + 1;
			trail = t & 3;
		} else if (t >= 32) {
			length = (t & 31) === 0 ? readExtendedLen(31) + 2 : (t & 31) + 2;
			const lo = src[ip++];
			const hi = src[ip++];
			dist = 1 + (lo >> 2) + (hi << 6);
			trail = lo & 3;
		} else if (t >= 16) {
			const highBit = (t & 8) << 11;
			length = (t & 7) === 0 ? readExtendedLen(7) + 2 : (t & 7) + 2;
			const lo = src[ip++];
			const hi = src[ip++];
			const offset = highBit + (lo >> 2) + (hi << 6);
			if (offset === 0) {
				return new Uint8Array(out);
			}
			dist = offset + 0x4000;
			trail = lo & 3;
		} else {
			dist = 1 + (t >> 2) + (src[ip++] << 2);
			length = 2;
			trail = t & 3;
		}

		copyMatch(dist, length);
		if (trail === 0) {
			state = "loop";
		} else {
			copyLiterals(trail);
			t = src[ip++];
			state = "match";
		}
	}

	throw new Error("Missing LZO1X EOF marker");
}

function deterministicPseudoRandom(length: number, seed = 0x12345678): Uint8Array {
	const buf = new Uint8Array(length);
	let x = seed >>> 0;
	for (let i = 0; i < length; i++) {
		x ^= x << 13;
		x ^= x >>> 17;
		x ^= x << 5;
		buf[i] = x & 0xff;
	}
	return buf;
}

describe("lzo1xCompress", () => {
	it.each([
		{ name: "empty buffer", data: new Uint8Array(0) },
		{ name: "1 byte", data: new Uint8Array([0x42]) },
		{ name: "3 bytes", data: new Uint8Array([0x01, 0x02, 0x03]) },
		{ name: "4 bytes", data: new Uint8Array([0x10, 0x20, 0x30, 0x40]) },
		{ name: "18 bytes", data: deterministicPseudoRandom(18, 1) },
		{ name: "19 bytes", data: deterministicPseudoRandom(19, 2) },
		{ name: "20 bytes", data: deterministicPseudoRandom(20, 3) },
		{ name: "238 random bytes", data: deterministicPseudoRandom(238, 4) },
		{ name: "239 random bytes", data: deterministicPseudoRandom(239, 5) },
		{ name: "600 random bytes (long literal > 255)", data: deterministicPseudoRandom(600, 6) },
		{ name: "4096 blank white rows", data: new Uint8Array(4096) },
		{ name: "4096 solid black rows", data: new Uint8Array(4096).fill(0xff) },
	])("round-trips cleanly for $name", ({ data }) => {
		const compressed = lzo1xCompress(data);
		expect(lzo1xDecompress(compressed)).toEqual(data);
	});

	it("exercises M2, M3, and M4 match offsets and achieves strong compression on thermal rasters", () => {
		// Build a 24KB buffer with repeated patterns at short (M2), medium (M3), and >16KB (M4) distances
		const buf = new Uint8Array(24000);
		// Populate unique anchor blocks separated by >18KB to force M4 offset encoding
		const anchor = deterministicPseudoRandom(64, 99);
		buf.set(anchor, 100);
		// Fill middle with incompressible bytes to force offset > 16384
		buf.set(deterministicPseudoRandom(18000, 777), 200);
		// Repeat anchor at 18500 (distance 18400 > 16384 -> M4)
		buf.set(anchor, 18500);
		// Repeat a 12-byte pattern at 3000-byte distance -> M3
		const medium = deterministicPseudoRandom(40, 55);
		buf.set(medium, 19000);
		buf.set(medium, 22000);
		// Trailing blank thermal rows -> M2 long run
		buf.fill(0x00, 22100);

		const compressed = lzo1xCompress(buf);
		expect(lzo1xDecompress(compressed)).toEqual(buf);

		// Typical label raster (72 bytes x 240 rows = 17,280 bytes with text stripes)
		const raster = new Uint8Array(72 * 240);
		for (let row = 40; row < 200; row++) {
			for (let col = 10; col < 60; col++) {
				raster[row * 72 + col] = row % 4 === 0 ? 0xff : 0xaa;
			}
		}
		const compressedRaster = lzo1xCompress(raster);
		expect(lzo1xDecompress(compressedRaster)).toEqual(raster);
		expect(compressedRaster.length).toBeLessThan(raster.length / 5);
	});
});

describe("MiniLZO wire framers", () => {
	it("encodes ESC/POS 4096-byte chunks with 3-byte LE length prefixes", () => {
		expect(encodeEscPosMiniLzo(new Uint8Array(0))).toEqual(new Uint8Array(0));

		const raw = new Uint8Array(4096 * 2 + 500);
		raw.set(deterministicPseudoRandom(500, 42), 4096);
		raw.fill(0x55, 8192);

		const framed = encodeEscPosMiniLzo(raw);
		const reconstructed: number[] = [];
		let pos = 0;
		let chunks = 0;

		while (pos < framed.length) {
			const chunkLen = framed[pos] | (framed[pos + 1] << 8) | (framed[pos + 2] << 16);
			pos += 3;
			const decoded = lzo1xDecompress(framed.subarray(pos, pos + chunkLen));
			reconstructed.push(...decoded);
			pos += chunkLen;
			chunks++;
		}

		expect(chunks).toBe(3);
		expect(new Uint8Array(reconstructed)).toEqual(raw);
	});

	it("encodes TSPL Mode 3 whole-image payload", () => {
		const raw = new Uint8Array(108 * 120).fill(0xff);
		raw.set(deterministicPseudoRandom(300, 11), 500);
		const encoded = encodeTsplMode3MiniLzo(raw);
		expect(lzo1xDecompress(encoded)).toEqual(raw);
	});

	it("encodes TSPL Mode 4 4096-byte chunks with 4-byte LE length prefixes and 00 00 00 00 terminator", () => {
		expect(encodeTsplMode4MiniLzo(new Uint8Array(0))).toEqual(new Uint8Array(0));

		const raw = new Uint8Array(4096 + 1000).fill(0xff);
		raw.set(deterministicPseudoRandom(400, 19), 200);

		const framed = encodeTsplMode4MiniLzo(raw);
		const reconstructed: number[] = [];
		let pos = 0;
		let chunks = 0;

		while (pos + 4 <= framed.length) {
			const chunkLen = (framed[pos] | (framed[pos + 1] << 8) | (framed[pos + 2] << 16) | (framed[pos + 3] << 24)) >>> 0;
			pos += 4;
			if (chunkLen === 0) break;
			const decoded = lzo1xDecompress(framed.subarray(pos, pos + chunkLen));
			reconstructed.push(...decoded);
			pos += chunkLen;
			chunks++;
		}

		expect(chunks).toBe(2);
		expect(pos).toBe(framed.length);
		expect(Array.from(framed.slice(-4))).toEqual([0, 0, 0, 0]);
		expect(new Uint8Array(reconstructed)).toEqual(raw);
	});
});
