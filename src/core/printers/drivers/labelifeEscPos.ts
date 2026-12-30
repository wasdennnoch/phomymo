import { encodeEscPosMiniLzo } from "../minilzo";
import {
	ESCPOS_CMD,
	MEDIA_TYPE_CONTINUOUS,
	MEDIA_TYPE_GAP,
	PHOMEMO_CMD,
	mapLinearDensity,
	resolveEscPosMediaByte,
	sendChunked,
} from "../protocolUtils";
import type { PrinterDefinition, PrinterDriver } from "../types";

const LABELIFE_ESCPOS_FOOTER = new Uint8Array([0x00, 0x00, 0x00, 0x1f, 0xf0, 0x05, 0x00]);

/** Labelife Protocol Family 4 (KT320, KT320S, KT600, KT260P wide-format ESC/POS + MiniLZO). */
export function createLabelifeEscPosDriver(definition: PrinterDefinition): PrinterDriver {
	const useMiniLzo = definition.labelifeEscPos?.useMiniLzo ?? true;

	return {
		definition,
		handlesCopies: true,
		async print(transport, raster, options) {
			const isUsb = (options.transportKind ?? transport.kind) === "usb";
			const copies = Math.max(1, Math.round(options.copies ?? 1));
			const density = mapLinearDensity(options.density, definition.densityLevels, 15);

			await transport.send(PHOMEMO_CMD.DENSITY(density));
			await transport.delay(20);
			if (options.printSpeed && options.printSpeed > 0) {
				await transport.send(
					isUsb ? PHOMEMO_CMD.SPEED_USB(options.printSpeed) : PHOMEMO_CMD.SPEED_BLE(options.printSpeed),
				);
				await transport.delay(20);
			}
			const defaultMedia = options.continuous ? MEDIA_TYPE_CONTINUOUS : MEDIA_TYPE_GAP;
			await transport.send(PHOMEMO_CMD.MEDIA_TYPE(resolveEscPosMediaByte(options.mediaTracking, defaultMedia)));
			await transport.delay(20);

			if (copies > 1) {
				await transport.send(PHOMEMO_CMD.COPIES(copies));
				await transport.delay(20);
			}

			if (useMiniLzo) {
				await transport.send(PHOMEMO_CMD.COMPRESSION(true));
				await transport.delay(20);
			} else {
				await transport.send(ESCPOS_CMD.INIT);
			}

			await transport.send(ESCPOS_CMD.RASTER_HEADER(raster.widthBytes, raster.heightLines));
			const payload = useMiniLzo ? encodeEscPosMiniLzo(raster.data) : raster.data;
			await sendChunked(transport, payload, isUsb ? 512 : 256, isUsb ? 10 : 20, options.onProgress);

			if (useMiniLzo) {
				await transport.send(LABELIFE_ESCPOS_FOOTER);
			}
		},
	};
}
