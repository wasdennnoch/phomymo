import { create } from "zustand";
import { persist } from "zustand/middleware";
import * as v from "valibot";
import {
	PrintSettingsSchema,
	PX_PER_MM,
	type LabelElement,
	type LabelSize,
	type PrintSettings,
} from "@/core/schemas/label";
import { getBlockingPrinterFault } from "@/core/printers/bleNotifications";
import { BleTransport } from "@/core/printers/bleTransport";
import { TSPL_CALIBRATE_CMD, TSPL_SELFTEST_CMD } from "@/core/printers/drivers/tspl";
import { PHOMEMO_CMD, shiftRaster } from "@/core/printers/protocolUtils";
import { UsbTransport } from "@/core/printers/usbTransport";
import { detectPrinterByDeviceName, getDefaultPrinter, getPrinterDriver } from "@/core/printers/registry";
import type { PrinterDefinition, PrinterInfo, PrinterTransport, QueryMode, TransportKind } from "@/core/printers/types";
import { rasterizeLabel } from "@/core/rendering/rasterizer";
import { useDesignStore } from "./useDesignStore";

const bleTransport = new BleTransport();
const usbTransport = new UsbTransport();
let customTransport: PrinterTransport | null = null;
let activeTransport: PrinterTransport = bleTransport;
let activeSheetAbortController: AbortController | null = null;

function getQueryMode(printerId: string): QueryMode {
	return getPrinterDriver(printerId).definition.queryMode ?? "binary";
}

export function setPrinterTransport(transport: PrinterTransport | null) {
	customTransport = transport;
	activeTransport = transport ?? bleTransport;
}

export function isLabelSizeCompatibleWithPrinter(labelSize: LabelSize, def: PrinterDefinition): boolean {
	if (labelSize.autoWidth && !def.supportsAutoWidth) return false;
	if (
		labelSize.mode !== "custom" &&
		labelSize.presetId &&
		!def.presets.some(preset => preset.id === labelSize.presetId)
	) {
		return false;
	}
	if (def.rotated) {
		return labelSize.heightMm <= def.maxPrintWidthMm;
	}
	return labelSize.widthMm <= def.maxPrintWidthMm;
}

export const DEFAULT_PRINT_SETTINGS: PrintSettings = {
	printerId: getDefaultPrinter().definition.id,
	density: getDefaultPrinter().definition.defaultDensity,
	copies: 1,
	feedAfterPrint: true,
	leadMarginMm: 0,
	trailMarginMm: 0,
	autoDetectPrinter: true,
	mediaTracking: "auto",
	mirrorPrint: false,
	printSpeed: 0,
	offsetXMm: 0,
	offsetYMm: 0,
	feedOffsetMm: 0,
	autoCut: true,
	halfCut: false,
	chainPrint: false,
	tsplAfterPrint: "default",
	tsplPrintMethod: "default",
	antiCrease: "off",
	paperSensorEnabled: true,
};

interface ConnectOptions {
	transport?: TransportKind;
	showAllDevices?: boolean;
}

export interface PrinterState {
	settings: PrintSettings;
	connected: boolean;
	connecting: boolean;
	printing: boolean;
	printProgress: number;
	waitingForSheet: { nextCopy: number; totalCopies: number } | null;
	deviceName: string;
	transportKind: TransportKind | null;
	detectedPrinterId: string | null;
	printerInfo: PrinterInfo;
	lastError: string | null;

	updateSettings: (patch: Partial<PrintSettings>) => void;
	selectPrinter: (printerId: string, options?: { syncLabelSize?: "always" | "if-incompatible" | "never" }) => void;
	connect: (options?: ConnectOptions) => Promise<boolean>;
	disconnect: () => Promise<void>;
	refreshPrinterInfo: () => Promise<void>;
	printLabel: (elements: LabelElement[], labelSize: LabelSize) => Promise<void>;
	cancelSheetWait: () => void;
	printDensityTest: () => Promise<void>;
	calibratePrinter: () => Promise<void>;
	printSelfTest: () => Promise<void>;
	setAutoPowerOff: (minutes: number) => Promise<void>;
}

const EMPTY_INFO: PrinterInfo = {
	battery: null,
	paper: null,
	firmware: null,
	serial: null,
	cover: null,
	overheat: null,
};

export const usePrinterStore = create<PrinterState>()(
	persist(
		(set, get) => ({
			settings: DEFAULT_PRINT_SETTINGS,
			connected: false,
			connecting: false,
			printing: false,
			printProgress: 0,
			waitingForSheet: null,
			deviceName: "",
			transportKind: null,
			detectedPrinterId: null,
			printerInfo: EMPTY_INFO,
			lastError: null,

			updateSettings: patch =>
				set(state => ({
					settings: { ...state.settings, ...patch },
				})),

			selectPrinter: (printerId, options) => {
				const syncMode = options?.syncLabelSize ?? "always";
				const { settings } = get();
				const prevDef = getPrinterDriver(settings.printerId).definition;
				const nextDef = getPrinterDriver(printerId).definition;
				const nextDensity =
					prevDef.densityLevels !== nextDef.densityLevels
						? nextDef.defaultDensity
						: Math.min(nextDef.densityLevels, Math.max(1, settings.density));

				const nextMediaTracking =
					settings.mediaTracking !== "auto" && !nextDef.supportedMediaTypes?.includes(settings.mediaTracking)
						? "auto"
						: settings.mediaTracking;
				const nextPrintSpeed = nextDef.maxSpeed ? Math.min(nextDef.maxSpeed, settings.printSpeed) : 0;

				set({
					settings: {
						...settings,
						printerId: nextDef.id,
						density: nextDensity,
						mediaTracking: nextMediaTracking,
						printSpeed: nextPrintSpeed,
					},
				});

				if (syncMode === "never") return;
				const designState = useDesignStore.getState();
				const shouldSwitchPreset =
					syncMode === "always" || !isLabelSizeCompatibleWithPrinter(designState.labelSize, nextDef);
				if (shouldSwitchPreset) {
					const defaultPreset =
						nextDef.presets.find(preset => preset.id === nextDef.defaultPresetId) ?? nextDef.presets[0];
					designState.setLabelPreset(defaultPreset);
				}
			},

			connect: async options => {
				set({ connecting: true, lastError: null });
				try {
					const requestedKind = options?.transport ?? "ble";
					const targetTransport = customTransport ?? (requestedKind === "usb" ? usbTransport : bleTransport);

					if (activeTransport !== targetTransport && activeTransport.isConnected()) {
						await activeTransport.disconnect();
					}
					activeTransport = targetTransport;

					activeTransport.onDisconnect = () => {
						set({
							connected: false,
							deviceName: "",
							transportKind: null,
							detectedPrinterId: null,
							printerInfo: EMPTY_INFO,
						});
					};
					activeTransport.onPrinterInfo = (_field, _value, all) => {
						set({ printerInfo: { ...all } });
					};

					const ok = await activeTransport.connect({
						showAllDevices: options?.showAllDevices,
					});
					if (ok) {
						const deviceName = activeTransport.getDeviceName();
						const transportKind: TransportKind = activeTransport.kind ?? requestedKind;
						const detected = detectPrinterByDeviceName(deviceName);

						set({
							connected: true,
							connecting: false,
							deviceName,
							transportKind,
							detectedPrinterId: detected?.definition.id ?? null,
							printerInfo: activeTransport.getPrinterInfo?.() ?? EMPTY_INFO,
						});

						if (detected && get().settings.autoDetectPrinter && detected.definition.id !== get().settings.printerId) {
							get().selectPrinter(detected.definition.id, { syncLabelSize: "if-incompatible" });
						}

						void activeTransport.queryAll?.(getQueryMode(get().settings.printerId));
					} else {
						set({ connecting: false });
					}
					return ok;
				} catch (err) {
					const message = err instanceof Error ? err.message : "Failed to connect";
					set({ connecting: false, connected: false, lastError: message });
					throw err;
				}
			},

			disconnect: async () => {
				await activeTransport.disconnect();
				set({
					connected: false,
					deviceName: "",
					transportKind: null,
					detectedPrinterId: null,
					printerInfo: EMPTY_INFO,
				});
			},

			refreshPrinterInfo: async () => {
				if (!activeTransport.isConnected()) return;
				await activeTransport.queryAll?.(getQueryMode(get().settings.printerId));
			},

			printLabel: async (elements, labelSize) => {
				const { settings, transportKind, printing, printerInfo } = get();
				if (printing) {
					throw new Error("A print job is already in progress");
				}
				if (!activeTransport.isConnected()) {
					throw new Error("Printer is not connected");
				}
				const driver = getPrinterDriver(settings.printerId);
				const def = driver.definition;
				const ignorePaperOut = def.pocket?.supportsSensorToggle === true && !settings.paperSensorEnabled;
				const blockingFault = getBlockingPrinterFault(printerInfo, { ignorePaperOut });
				if (blockingFault) {
					throw new Error(blockingFault);
				}

				activeTransport.clearAbortError?.();
				activeSheetAbortController = new AbortController();
				set({ printing: true, printProgress: 0, waitingForSheet: null, lastError: null });

				try {
					const widthPx = labelSize.widthMm * PX_PER_MM;
					const heightPx = labelSize.heightMm * PX_PER_MM;
					const activePreset = labelSize.presetId
						? def.presets.find(preset => preset.id === labelSize.presetId)
						: undefined;
					const effectiveWidthBytes = activePreset?.widthBytes ?? def.widthBytes;
					const shouldAlignWidth = def.alignRasterToHead && effectiveWidthBytes !== null;

					const rawRaster = await rasterizeLabel(elements, widthPx, heightPx, labelSize.shape, {
						dpi: def.dpi,
						targetWidthBytes: shouldAlignWidth ? effectiveWidthBytes : undefined,
						alignment: def.alignment,
						mirror: settings.mirrorPrint,
					});
					const dotsPerMm = def.dpi / 25.4;
					const raster =
						def.protocol !== "tspl" && (settings.offsetXMm !== 0 || settings.offsetYMm !== 0)
							? shiftRaster(rawRaster, settings.offsetXMm * dotsPerMm, settings.offsetYMm * dotsPerMm)
							: rawRaster;

					const baseOptions = {
						density: settings.density,
						feedAfterPrint: settings.feedAfterPrint,
						leadMarginMm: settings.leadMarginMm,
						trailMarginMm: settings.trailMarginMm,
						continuous: labelSize.continuous,
						mediaTracking: settings.mediaTracking,
						printSpeed: settings.printSpeed,
						offsetXMm: settings.offsetXMm,
						offsetYMm: settings.offsetYMm,
						feedOffsetMm: settings.feedOffsetMm,
						autoCut: settings.autoCut,
						halfCut: settings.halfCut,
						chainPrint: settings.chainPrint,
						tsplAfterPrint: settings.tsplAfterPrint,
						tsplPrintMethod: settings.tsplPrintMethod,
						antiCrease: settings.antiCrease,
						paperSensorEnabled: settings.paperSensorEnabled,
						labelWidthMm: labelSize.widthMm,
						labelHeightMm: labelSize.heightMm,
						labelShape: labelSize.shape,
						transportKind: activeTransport.kind ?? transportKind ?? "ble",
						signal: activeSheetAbortController.signal,
						onWaitingForSheet: (nextCopy: number, totalCopies: number) =>
							set({ waitingForSheet: nextCopy > 0 ? { nextCopy, totalCopies } : null }),
					};

					if (driver.handlesCopies) {
						await driver.print(activeTransport, raster, {
							...baseOptions,
							copies: settings.copies,
							onProgress: pct => set({ printProgress: pct }),
						});
					} else {
						for (let copy = 0; copy < settings.copies; copy++) {
							await driver.print(activeTransport, raster, {
								...baseOptions,
								copies: 1,
								onProgress: pct => {
									const overall = Math.round(((copy + pct / 100) / settings.copies) * 100);
									set({ printProgress: overall });
								},
							});
							if (copy + 1 < settings.copies) {
								await activeTransport.delay(500);
							}
						}
					}

					set({ printing: false, printProgress: 100, waitingForSheet: null });
				} catch (err) {
					const message = err instanceof Error ? err.message : "Print failed";
					set({ printing: false, waitingForSheet: null, lastError: message });
					throw err;
				} finally {
					activeSheetAbortController = null;
				}
			},

			cancelSheetWait: () => {
				activeSheetAbortController?.abort();
			},

			printDensityTest: async () => {
				const { settings, printing, printerInfo } = get();
				if (printing) {
					throw new Error("A print job is already in progress");
				}
				if (!activeTransport.isConnected()) {
					throw new Error("Printer is not connected");
				}
				const driver = getPrinterDriver(settings.printerId);
				const ignorePaperOut = driver.definition.pocket?.supportsSensorToggle === true && !settings.paperSensorEnabled;
				const blockingFault = getBlockingPrinterFault(printerInfo, { ignorePaperOut });
				if (blockingFault) {
					throw new Error(blockingFault);
				}
				if (!driver.printDensityTest) {
					throw new Error(`Density test is not supported for ${driver.definition.name}`);
				}

				activeTransport.clearAbortError?.();
				set({ printing: true, printProgress: 0, lastError: null });
				try {
					await driver.printDensityTest(activeTransport, pct => {
						set({ printProgress: pct });
					});
					set({ printing: false, printProgress: 100 });
				} catch (err) {
					const message = err instanceof Error ? err.message : "Density test failed";
					set({ printing: false, lastError: message });
					throw err;
				}
			},

			calibratePrinter: async () => {
				const { settings, printing } = get();
				if (printing) throw new Error("A print job is already in progress");
				if (!activeTransport.isConnected()) throw new Error("Printer is not connected");
				const def = getPrinterDriver(settings.printerId).definition;
				if (!def.supportsCalibration) {
					throw new Error(`Label calibration is not supported for ${def.name}`);
				}
				await activeTransport.send(TSPL_CALIBRATE_CMD);
			},

			printSelfTest: async () => {
				const { settings, printing } = get();
				if (printing) throw new Error("A print job is already in progress");
				if (!activeTransport.isConnected()) throw new Error("Printer is not connected");
				const def = getPrinterDriver(settings.printerId).definition;
				if (!def.supportsCalibration) {
					throw new Error(`Self-test is not supported for ${def.name}`);
				}
				await activeTransport.send(TSPL_SELFTEST_CMD);
			},

			setAutoPowerOff: async minutes => {
				const { settings, printing } = get();
				if (printing) throw new Error("A print job is already in progress");
				if (!activeTransport.isConnected()) throw new Error("Printer is not connected");
				if (getQueryMode(settings.printerId) !== "binary") {
					throw new Error("Auto power-off configuration is not supported for this printer");
				}
				const clamped = Math.max(0, Math.min(255, Math.round(minutes)));
				await activeTransport.send(PHOMEMO_CMD.AUTO_POWER_OFF(clamped));
				set(state => ({
					printerInfo: { ...state.printerInfo, autoPowerOffMinutes: clamped },
				}));
			},
		}),
		{
			name: "phomymo-print-settings-v2",
			partialize: state => ({ settings: state.settings }),
			merge: (persisted, current) => {
				const candidate = (persisted as { settings?: unknown } | undefined)?.settings;
				const parsed = v.safeParse(PrintSettingsSchema, candidate);
				if (!parsed.success) return current;
				const maxDensity = getPrinterDriver(parsed.output.printerId).definition.densityLevels;
				return {
					...current,
					settings: {
						...parsed.output,
						density: Math.min(maxDensity, Math.max(1, parsed.output.density)),
					},
				};
			},
		},
	),
);
