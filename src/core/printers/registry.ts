import type { LabelPreset, PrinterDefinition, PrinterDriver } from './types';
import { p12Driver } from './p12Driver';
import { BUILTIN_PRINTER_DRIVERS } from './catalog';

const drivers = new Map<string, PrinterDriver>();

export function registerPrinterDriver(driver: PrinterDriver): void {
  drivers.set(driver.definition.id, driver);
}

export function getDefaultPrinter(): PrinterDriver {
  return p12Driver;
}

export function getPrinterDriver(id: string): PrinterDriver {
  return drivers.get(id) ?? p12Driver;
}

export function listPrinterDrivers(): PrinterDriver[] {
  return Array.from(drivers.values());
}

export function listPrinterDefinitions(): PrinterDefinition[] {
  return listPrinterDrivers().map(d => d.definition);
}

export function detectPrinterByDeviceName(deviceName: string): PrinterDriver | null {
  if (!deviceName) return null;
  const upper = deviceName.toUpperCase();
  const candidates: Array<{ pattern: string; driver: PrinterDriver }> = [];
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

export function getPresetById(printerId: string, presetId: string): LabelPreset | undefined {
  return getPrinterDriver(printerId).definition.presets.find(p => p.id === presetId);
}

for (const driver of BUILTIN_PRINTER_DRIVERS) {
  registerPrinterDriver(driver);
}
