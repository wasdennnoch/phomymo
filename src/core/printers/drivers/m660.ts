import { ESCPOS_CMD, PHOMEMO_CMD, sendChunked } from "../protocolUtils";
import type { PrinterDefinition, PrinterDriver } from "../types";

const M660_START = new Uint8Array([0x1f, 0x11, 0x40]);
const M660_FOOTER = new Uint8Array([0x1f, 0xf0, 0x03, 0x00]);
const M660_DENSITY = (level: number) => new Uint8Array([0x1b, 0x4e, 0x04, Math.max(1, Math.min(7, Math.round(level)))]);

/** Labelife Protocol Family 5 (M660 300 DPI specialized printer). */
export function createM660Driver(definition: PrinterDefinition): PrinterDriver {
	return {
		definition,
		handlesCopies: true,
		async print(transport, raster, options) {
			const copies = Math.max(1, Math.round(options.copies ?? 1));

			await transport.send(M660_DENSITY(options.density));
			await transport.delay(20);
			await transport.send(M660_START);
			await transport.delay(20);
			await transport.send(PHOMEMO_CMD.COPIES(copies));
			await transport.delay(20);
			await transport.send(PHOMEMO_CMD.COMPRESSION(false));
			await transport.delay(20);
			await transport.send(ESCPOS_CMD.RASTER_HEADER(raster.widthBytes, raster.heightLines));
			await sendChunked(transport, raster.data, 512, 15, options.onProgress);
			await transport.send(M660_FOOTER);
		},
	};
}
