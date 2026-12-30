import { makeDriver } from "../drivers";
import type { PrinterDefinition, PrinterDriver } from "../types";
import { D_SERIES_PRINTERS } from "./dSeries";
import { M_SERIES_PRINTERS } from "./mSeries";
import { POCKET_PRINTERS } from "./pocket";
import { SHIPPING_PRINTERS } from "./shipping";
import { TAPE_PRINTERS } from "./tape";

const GROUP_ORDER = [
	"Tape Printers",
	"D-Series",
	"M110 Series",
	"M200 Series",
	"Industrial E-Series",
	"M02 / Mini Printers",
	"M04 Series",
	"Portable A4 Printers",
	"Shipping Printers",
	"Wide-Format Printers",
] as const;

const naturalCompare = new Intl.Collator("en", { numeric: true, sensitivity: "base" }).compare;

function groupRank(group: string): number {
	const idx = (GROUP_ORDER as readonly string[]).indexOf(group);
	return idx === -1 ? GROUP_ORDER.length : idx;
}

const BUILTIN_DEFINITIONS: PrinterDefinition[] = [
	...TAPE_PRINTERS,
	...D_SERIES_PRINTERS,
	...M_SERIES_PRINTERS,
	...POCKET_PRINTERS,
	...SHIPPING_PRINTERS,
].sort((a, b) => {
	const groupDiff = groupRank(a.group) - groupRank(b.group);
	if (groupDiff !== 0) return groupDiff;
	const groupNameDiff = naturalCompare(a.group, b.group);
	if (groupNameDiff !== 0) return groupNameDiff;
	return naturalCompare(a.name, b.name);
});

export const BUILTIN_PRINTER_DRIVERS: PrinterDriver[] = BUILTIN_DEFINITIONS.map(makeDriver);
