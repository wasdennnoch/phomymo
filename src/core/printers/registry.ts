import type { PrinterDefinition, PrinterDriver } from "./types";
import { BUILTIN_PRINTER_DRIVERS } from "./catalog";

const drivers = new Map<string, PrinterDriver>();

function registerPrinterDriver(driver: PrinterDriver): void {
	drivers.set(driver.definition.id, driver);
}

for (const driver of BUILTIN_PRINTER_DRIVERS) {
	registerPrinterDriver(driver);
}

const DEFAULT_PRINTER_ID = "p12";
const defaultDriver = drivers.get(DEFAULT_PRINTER_ID) ?? BUILTIN_PRINTER_DRIVERS[0];

export function getDefaultPrinter(): PrinterDriver {
	return defaultDriver;
}

export function getPrinterDriver(id: string): PrinterDriver {
	return drivers.get(id) ?? defaultDriver;
}

function listPrinterDrivers(): PrinterDriver[] {
	return Array.from(drivers.values());
}

export function listPrinterDefinitions(): PrinterDefinition[] {
	return listPrinterDrivers().map(d => d.definition);
}

export function detectPrinterByDeviceName(deviceName: string): PrinterDriver | null {
	if (!deviceName) return null;
	const upper = deviceName.toUpperCase();
	const candidates: { pattern: string; driver: PrinterDriver }[] = [];
	for (const driver of drivers.values()) {
		for (const pattern of driver.definition.namePatterns) {
			candidates.push({ pattern: pattern.toUpperCase(), driver });
		}
	}
	// Longer patterns match first for specificity (e.g., "P12 PRO" before "P12")
	candidates.sort((a, b) => b.pattern.length - a.pattern.length);
	for (const { pattern, driver } of candidates) {
		if (upper.startsWith(pattern)) return driver;
	}
	return null;
}
