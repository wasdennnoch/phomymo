import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import * as v from 'valibot';
import {
  PrintSettingsSchema,
  PX_PER_MM,
  type LabelElement,
  type LabelSize,
  type PrintSettings,
} from '@/core/schemas/label';
import { BleTransport } from '@/core/printers/bleTransport';
import { getDefaultPrinter, getPrinterDriver } from '@/core/printers/registry';
import type { PrinterInfo, PrinterTransport } from '@/core/printers/types';
import { rasterizeLabel } from '@/core/rendering/rasterizer';

let activeTransport: PrinterTransport = new BleTransport();

export function setPrinterTransport(transport: PrinterTransport) {
  activeTransport = transport;
}

export function getPrinterTransport(): PrinterTransport {
  return activeTransport;
}

export const DEFAULT_PRINT_SETTINGS: PrintSettings = {
  printerId: getDefaultPrinter().definition.id,
  density: 6,
  copies: 1,
  feedAfterPrint: true,
  leadMarginMm: 0,
  trailMarginMm: 4,
};

export interface PrinterState {
  settings: PrintSettings;
  connected: boolean;
  connecting: boolean;
  printing: boolean;
  printProgress: number;
  deviceName: string;
  printerInfo: PrinterInfo;
  lastError: string | null;

  updateSettings: (patch: Partial<PrintSettings>) => void;
  connect: (options?: { showAllDevices?: boolean }) => Promise<boolean>;
  disconnect: () => Promise<void>;
  refreshPrinterInfo: () => Promise<void>;
  printLabel: (elements: LabelElement[], labelSize: LabelSize) => Promise<void>;
  printDensityTest: () => Promise<void>;
}

const EMPTY_INFO: PrinterInfo = {
  battery: null,
  paper: null,
  firmware: null,
  serial: null,
  cover: null,
};

export const usePrinterStore = create<PrinterState>()(
  persist(
    (set, get) => ({
      settings: DEFAULT_PRINT_SETTINGS,
      connected: false,
      connecting: false,
      printing: false,
      printProgress: 0,
      deviceName: '',
      printerInfo: EMPTY_INFO,
      lastError: null,

      updateSettings: (patch) =>
        set((state) => ({
          settings: { ...state.settings, ...patch },
        })),

      connect: async (options) => {
        set({ connecting: true, lastError: null });
        try {
          activeTransport.onDisconnect = () => {
            set({ connected: false, deviceName: '', printerInfo: EMPTY_INFO });
          };
          activeTransport.onPrinterInfo = (_field, _value, all) => {
            set({ printerInfo: { ...all } });
          };

          const ok = await activeTransport.connect(options);
          if (ok) {
            set({
              connected: true,
              connecting: false,
              deviceName: activeTransport.getDeviceName(),
            });
            void activeTransport.queryAll?.();
          } else {
            set({ connecting: false });
          }
          return ok;
        } catch (err) {
          const message = err instanceof Error ? err.message : 'Failed to connect';
          set({ connecting: false, connected: false, lastError: message });
          throw err;
        }
      },

      disconnect: async () => {
        await activeTransport.disconnect();
        set({ connected: false, deviceName: '', printerInfo: EMPTY_INFO });
      },

      refreshPrinterInfo: async () => {
        if (!activeTransport.isConnected()) return;
        await activeTransport.queryAll?.();
      },

      printLabel: async (elements, labelSize) => {
        const { settings } = get();
        if (!activeTransport.isConnected()) {
          throw new Error('Printer is not connected');
        }

        const driver = getPrinterDriver(settings.printerId) ?? getDefaultPrinter();
        set({ printing: true, printProgress: 0, lastError: null });

        try {
          const widthPx = labelSize.widthMm * PX_PER_MM;
          const heightPx = labelSize.heightMm * PX_PER_MM;
          const raster = await rasterizeLabel(elements, widthPx, heightPx, labelSize.shape);

          for (let copy = 0; copy < settings.copies; copy++) {
            await driver.print(activeTransport, raster, {
              density: settings.density,
              feedAfterPrint: settings.feedAfterPrint,
              leadMarginMm: settings.leadMarginMm,
              trailMarginMm: settings.trailMarginMm,
              continuous: labelSize.continuous,
              onProgress: (pct) => {
                const overall = Math.round(((copy + pct / 100) / settings.copies) * 100);
                set({ printProgress: overall });
              },
            });
            if (copy + 1 < settings.copies) {
              await activeTransport.delay(500);
            }
          }

          set({ printing: false, printProgress: 100 });
        } catch (err) {
          const message = err instanceof Error ? err.message : 'Print failed';
          set({ printing: false, lastError: message });
          throw err;
        }
      },

      printDensityTest: async () => {
        const { settings } = get();
        if (!activeTransport.isConnected()) {
          throw new Error('Printer is not connected');
        }

        const driver = getPrinterDriver(settings.printerId) ?? getDefaultPrinter();
        if (!driver.printDensityTest) {
          throw new Error(`Density test is not supported for ${driver.definition.name}`);
        }

        set({ printing: true, printProgress: 0, lastError: null });
        try {
          await driver.printDensityTest(activeTransport, (pct) => {
            set({ printProgress: pct });
          });
          set({ printing: false, printProgress: 100 });
        } catch (err) {
          const message = err instanceof Error ? err.message : 'Density test failed';
          set({ printing: false, lastError: message });
          throw err;
        }
      },
    }),
    {
      name: 'phomymo-print-settings-v2',
      partialize: (state) => ({ settings: state.settings }),
      merge: (persisted, current) => {
        const raw = (persisted as { settings?: Record<string, unknown> } | undefined)?.settings;
        if (!raw || typeof raw !== 'object') return current;

        // Migrate legacy dot-based `feed` setting to mm-based `trailMarginMm`
        const migrated: Record<string, unknown> = { ...raw };
        if (typeof raw.feed === 'number' && typeof raw.trailMarginMm !== 'number') {
          migrated.trailMarginMm = Math.max(0, Math.min(50, Math.round(raw.feed / PX_PER_MM)));
        }

        const parsed = v.safeParse(PrintSettingsSchema, migrated);
        if (!parsed.success) return current;
        return { ...current, settings: parsed.output };
      },
    }
  )
);
