import { makeDriver } from "../drivers";
import type { PrinterDefinition, PrinterDriver } from "../types";
import { D_SERIES_PRINTERS } from "./dSeries";
import { M_SERIES_PRINTERS } from "./mSeries";
import { POCKET_PRINTERS } from "./pocket";
import { SHIPPING_PRINTERS } from "./shipping";
import { TAPE_PRINTERS } from "./tape";

const BUILTIN_DEFINITIONS: PrinterDefinition[] = [
	...TAPE_PRINTERS,
	...D_SERIES_PRINTERS,
	...M_SERIES_PRINTERS,
	...POCKET_PRINTERS,
	...SHIPPING_PRINTERS,
];

export const BUILTIN_PRINTER_DRIVERS: PrinterDriver[] = BUILTIN_DEFINITIONS.map(makeDriver);
