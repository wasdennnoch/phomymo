import type { PrinterDefinition, PrinterDriver } from "../types";
import { createDSeriesDriver } from "./dSeries";
import { createLabelifeEscPosDriver } from "./labelifeEscPos";
import { createM660Driver } from "./m660";
import { createMSeriesDriver } from "./mSeries";
import { createPocketDriver } from "./pocket";
import { createTapeDriver } from "./tape";
import { createTsplDriver } from "./tspl";

export function makeDriver(def: PrinterDefinition): PrinterDriver {
	switch (def.protocol) {
		case "p12":
			return createTapeDriver(def);
		case "d-series":
			return createDSeriesDriver(def);
		case "m02":
			return createPocketDriver(def);
		case "m110":
			return createMSeriesDriver(def);
		case "tspl":
			return createTsplDriver(def);
		case "labelife-escpos":
			return createLabelifeEscPosDriver(def);
		case "m660":
			return createM660Driver(def);
	}
}
