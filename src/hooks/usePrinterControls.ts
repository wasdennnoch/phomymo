import { toast } from 'sonner';
import { BleTransport } from '@/core/printers/bleTransport';
import { getPrinterDriver, listPrinterDefinitions } from '@/core/printers/registry';
import type { TransportKind } from '@/core/printers/types';
import { UsbTransport } from '@/core/printers/usbTransport';
import { useDesignStore } from '@/stores/useDesignStore';
import { usePrinterStore } from '@/stores/usePrinterStore';

interface UsePrinterControlsOptions {
  showCustomDimensions?: boolean;
  onSelectCustomSize?: () => void;
}

export function usePrinterControls(options: UsePrinterControlsOptions = {}) {
  const { showCustomDimensions = false, onSelectCustomSize } = options;

  const printerId = usePrinterStore((s) => s.settings.printerId);
  const selectPrinter = usePrinterStore((s) => s.selectPrinter);
  const connect = usePrinterStore((s) => s.connect);

  const labelSize = useDesignStore((s) => s.labelSize);
  const setLabelPreset = useDesignStore((s) => s.setLabelPreset);
  const setCustomLabelSize = useDesignStore((s) => s.setCustomLabelSize);

  const definitions = listPrinterDefinitions();
  const activeDriver = getPrinterDriver(printerId);
  const activeDef = activeDriver.definition;
  const presets = activeDef.presets;

  const bleAvailable = BleTransport.isAvailable();
  const usbAvailable = UsbTransport.isAvailable();
  const printerSupportsBle = activeDef.transports.includes('ble');
  const printerSupportsUsb = activeDef.transports.includes('usb');

  const customMaxWidthMm = activeDef.rotated ? 500 : activeDef.maxPrintWidthMm;
  const customMaxHeightMm = activeDef.rotated ? activeDef.maxPrintWidthMm : 200;

  const printerOptions = definitions.map((d) => ({
    value: d.id,
    label: d.name,
    group: d.group,
  }));

  const currentSizeValue =
    labelSize.mode === 'custom'
      ? 'custom'
      : presets.some((p) => p.id === labelSize.presetId)
        ? (labelSize.presetId as string)
        : presets[0].id;

  const sizeOptions = [
    ...presets.map((p) => ({ value: p.id, label: p.label, group: p.group })),
    {
      value: 'custom',
      label:
        showCustomDimensions && labelSize.mode === 'custom'
          ? `Custom (${labelSize.widthMm} × ${labelSize.heightMm} mm)`
          : 'Custom size…',
      group: 'Custom',
    },
  ];

  const handlePrinterChange = (nextPrinterId: string) => {
    const nextDef = getPrinterDriver(nextPrinterId).definition;
    selectPrinter(nextPrinterId, { syncLabelSize: 'always' });
    toast.success(`Switched printer to ${nextDef.name}`);
  };

  const handleSizeChange = (value: string) => {
    if (value === 'custom') {
      setCustomLabelSize(
        Math.min(labelSize.widthMm, customMaxWidthMm),
        Math.min(labelSize.heightMm, customMaxHeightMm),
        activeDef.supportsContinuous
      );
      onSelectCustomSize?.();
      return;
    }
    const preset = presets.find((p) => p.id === value);
    if (preset) setLabelPreset(preset);
  };

  const notifyConnected = (prevPrinterId: string) => {
    const next = usePrinterStore.getState();
    if (next.settings.printerId !== prevPrinterId) {
      const nextName = getPrinterDriver(next.settings.printerId).definition.name;
      toast.success(`Connected to ${next.deviceName} (switched to ${nextName})`);
    } else {
      toast.success(`Connected to ${next.deviceName}`);
    }
  };

  const handleConnect = async (transport: TransportKind = 'ble', showAllDevices = false) => {
    const prevPrinterId = usePrinterStore.getState().settings.printerId;
    try {
      const ok = await connect({ transport, showAllDevices });
      if (ok) {
        notifyConnected(prevPrinterId);
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Printer connection failed');
    }
  };

  return {
    activeDriver,
    activeDef,
    printerOptions,
    currentSizeValue,
    sizeOptions,
    customMaxWidthMm,
    customMaxHeightMm,
    bleAvailable,
    usbAvailable,
    printerSupportsBle,
    printerSupportsUsb,
    handlePrinterChange,
    handleSizeChange,
    notifyConnected,
    handleConnect,
  };
}
