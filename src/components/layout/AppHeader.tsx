import { useState } from 'react';
import { Link, useNavigate, useRouterState } from '@tanstack/react-router';
import {
  Battery,
  Bluetooth,
  BluetoothConnected,
  Eye,
  FolderOpen,
  Printer,
  RefreshCw,
  Save,
  Settings,
  Tag,
  Usb,
} from 'lucide-react';
import { toast } from 'sonner';
import { getPrinterDriver, listPrinterDefinitions } from '@/core/printers/registry';
import { BleTransport } from '@/core/printers/bleTransport';
import { UsbTransport } from '@/core/printers/usbTransport';
import type { TransportKind } from '@/core/printers/types';
import { useDesignStore } from '@/stores/useDesignStore';
import { useEditorStore } from '@/stores/useEditorStore';
import { usePrinterStore } from '@/stores/usePrinterStore';
import { Button } from '@/components/ui/button';
import { AppPopover } from '@/components/ui/popover';
import { AppSelect } from '@/components/ui/select';
import { SaveDesignDialog } from '@/components/dialogs/SaveDesignDialog';

export function AppHeader() {
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const navigate = useNavigate();
  const isEditor = pathname === '/';
  const [saveOpen, setSaveOpen] = useState(false);

  const elements = useDesignStore((s) => s.elements);
  const labelSize = useDesignStore((s) => s.labelSize);
  const setLabelPreset = useDesignStore((s) => s.setLabelPreset);
  const setCustomLabelSize = useDesignStore((s) => s.setCustomLabelSize);

  const ditherPreview = useEditorStore((s) => s.ditherPreview);
  const setDitherPreview = useEditorStore((s) => s.setDitherPreview);

  const settings = usePrinterStore((s) => s.settings);
  const connected = usePrinterStore((s) => s.connected);
  const connecting = usePrinterStore((s) => s.connecting);
  const printing = usePrinterStore((s) => s.printing);
  const printProgress = usePrinterStore((s) => s.printProgress);
  const deviceName = usePrinterStore((s) => s.deviceName);
  const transportKind = usePrinterStore((s) => s.transportKind);
  const printerInfo = usePrinterStore((s) => s.printerInfo);
  const selectPrinter = usePrinterStore((s) => s.selectPrinter);
  const connect = usePrinterStore((s) => s.connect);
  const disconnect = usePrinterStore((s) => s.disconnect);
  const refreshPrinterInfo = usePrinterStore((s) => s.refreshPrinterInfo);
  const printLabel = usePrinterStore((s) => s.printLabel);

  const definitions = listPrinterDefinitions();
  const driver = getPrinterDriver(settings.printerId);
  const activeDef = driver.definition;
  const presets = activeDef.presets;
  const bleAvailable = BleTransport.isAvailable();
  const usbAvailable = UsbTransport.isAvailable();
  const printerSupportsBle = activeDef.transports.includes('ble');
  const printerSupportsUsb = activeDef.transports.includes('usb');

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
        labelSize.mode === 'custom'
          ? `Custom (${labelSize.widthMm} × ${labelSize.heightMm} mm)`
          : 'Custom size…',
      group: 'Custom',
    },
  ];

  const handleHeaderPrinterChange = (printerId: string) => {
    const nextDef = getPrinterDriver(printerId).definition;
    selectPrinter(printerId, { syncLabelSize: 'always' });
    toast.success(`Switched printer to ${nextDef.name}`);
  };

  const handleHeaderSizeChange = (value: string) => {
    if (value === 'custom') {
      const customMaxW = activeDef.rotated ? 500 : activeDef.maxPrintWidthMm;
      const customMaxH = activeDef.rotated ? activeDef.maxPrintWidthMm : 200;
      setCustomLabelSize(
        Math.min(labelSize.widthMm, customMaxW),
        Math.min(labelSize.heightMm, customMaxH),
        activeDef.supportsContinuous
      );
      if (pathname !== '/settings') {
        void navigate({ to: '/settings' });
      }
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

  const handlePrint = async () => {
    if (elements.length === 0) {
      toast.error('Add an element to the label before printing');
      return;
    }
    try {
      if (!usePrinterStore.getState().connected) {
        const prevPrinterId = usePrinterStore.getState().settings.printerId;
        const preferredTransport: TransportKind =
          !bleAvailable && usbAvailable && printerSupportsUsb ? 'usb' : 'ble';
        const ok = await connect({ transport: preferredTransport });
        if (!ok) return;
        notifyConnected(prevPrinterId);
      }
      await printLabel(elements, useDesignStore.getState().labelSize);
      toast.success('Label printed');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Printing failed');
    }
  };

  return (
    <header className="flex items-center justify-between gap-2 border-b border-neutral-200 bg-white px-2.5 sm:px-4 h-12 shrink-0">
      {/* Brand, Navigation & Desktop quick selectors */}
      <div className="flex items-center gap-1 min-w-0">
        <Link
          to="/"
          aria-label="Phomymo Editor"
          className="flex items-center gap-1.5 rounded-md px-1.5 py-1 font-semibold text-sm text-neutral-900 hover:bg-neutral-100 shrink-0"
        >
          <Tag className="h-4 w-4" />
          <span className="hidden sm:inline">Phomymo</span>
        </Link>

        <nav className="flex items-center gap-0.5 ml-0.5 shrink-0" aria-label="Primary">
          <Link
            to="/designs"
            aria-label="Designs"
            className={`inline-flex items-center gap-1 rounded-md px-2 py-1.5 text-xs font-medium transition-colors ${
              pathname === '/designs'
                ? 'bg-neutral-900 text-white'
                : 'text-neutral-600 hover:bg-neutral-100 hover:text-neutral-900'
            }`}
          >
            <FolderOpen className="h-3.5 w-3.5" />
            <span className="hidden md:inline">Designs</span>
          </Link>
          <Link
            to="/settings"
            aria-label="Settings"
            className={`inline-flex items-center gap-1 rounded-md px-2 py-1.5 text-xs font-medium transition-colors ${
              pathname === '/settings'
                ? 'bg-neutral-900 text-white'
                : 'text-neutral-600 hover:bg-neutral-100 hover:text-neutral-900'
            }`}
          >
            <Settings className="h-3.5 w-3.5" />
            <span className="hidden md:inline">Settings</span>
          </Link>
        </nav>

        {pathname !== '/settings' && (
          <div className="hidden lg:flex items-center gap-1.5 min-w-0">
            <div className="h-5 w-px bg-neutral-200 mx-1 shrink-0" />
            <AppSelect
              id="header-printer-select"
              ariaLabel="Header printer model"
              value={settings.printerId}
              options={definitions.map((d) => ({ value: d.id, label: d.name, group: d.group }))}
              onValueChange={handleHeaderPrinterChange}
              className="w-44 xl:w-52"
            />
            <AppSelect
              id="header-label-size-select"
              ariaLabel="Header label size"
              value={currentSizeValue}
              options={sizeOptions}
              onValueChange={handleHeaderSizeChange}
              className="w-40 xl:w-44"
            />
          </div>
        )}
      </div>

      {/* Right actions: Preview, Save, Connection status, Print */}
      <div className="flex items-center gap-1.5 shrink-0">
        {isEditor && (
          <>
            <Button
              variant="outline"
              size="sm"
              active={ditherPreview}
              data-testid="dither-preview-btn"
              aria-label="Toggle 1-bit print preview"
              title="Toggle 1-bit thermal print preview"
              onClick={() => setDitherPreview(!ditherPreview)}
              className="px-2"
            >
              <Eye className="h-3.5 w-3.5" />
              <span className="hidden md:inline">Preview</span>
            </Button>

            <Button
              variant="outline"
              size="sm"
              data-testid="save-btn"
              aria-label="Save or export label"
              title="Save or export label"
              onClick={() => setSaveOpen(true)}
              className="px-2 sm:px-2.5"
            >
              <Save className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Save</span>
            </Button>
          </>
        )}

        <AppPopover
          ariaLabel="Printer connection status"
          triggerClassName={`inline-flex h-8 items-center gap-1.5 rounded-md border px-2 text-xs font-medium transition-colors ${
            connected
              ? 'border-emerald-300 bg-emerald-50 text-emerald-800 hover:bg-emerald-100'
              : 'border-neutral-300 bg-white text-neutral-700 hover:bg-neutral-50'
          }`}
          trigger={
            <>
              {connected ? (
                transportKind === 'usb' ? (
                  <Usb className="h-3.5 w-3.5 text-emerald-600" />
                ) : (
                  <BluetoothConnected className="h-3.5 w-3.5 text-emerald-600" />
                )
              ) : (
                <Bluetooth className="h-3.5 w-3.5" />
              )}
              <span className="hidden sm:inline max-w-24 truncate">
                {connecting ? 'Connecting…' : connected ? deviceName || 'Connected' : 'Connect'}
              </span>
              {connected && printerInfo.battery !== null && (
                <span className="hidden md:inline-flex items-center gap-0.5 text-[11px] text-emerald-700">
                  <Battery className="h-3 w-3" />
                  {printerInfo.battery}%
                </span>
              )}
            </>
          }
        >
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="font-semibold text-neutral-900 text-xs truncate">
                {driver.definition.name}
              </div>
              <span
                className={`inline-flex shrink-0 items-center rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                  connected ? 'bg-emerald-100 text-emerald-800' : 'bg-neutral-100 text-neutral-600'
                }`}
              >
                {connected ? (transportKind === 'usb' ? 'USB' : 'BLE') : 'Disconnected'}
              </span>
            </div>

            {!bleAvailable && !usbAvailable && (
              <p className="rounded-md bg-amber-50 border border-amber-200 p-2 text-[11px] text-amber-800">
                Bluetooth and USB printing are unavailable in this browser. Use Chrome, Edge, or Chromium over HTTPS (or localhost).
              </p>
            )}
            {!bleAvailable && usbAvailable && (
              <p className="rounded-md bg-amber-50 border border-amber-200 p-2 text-[11px] text-amber-800">
                Bluetooth isn&apos;t available in this browser, but USB printing is available.
              </p>
            )}
            {bleAvailable && !usbAvailable && printerSupportsUsb && (
              <p className="rounded-md bg-amber-50 border border-amber-200 p-2 text-[11px] text-amber-800">
                USB isn&apos;t available in this browser, but Bluetooth printing is available.
              </p>
            )}

            {connected ? (
              <div className="space-y-2 text-xs text-neutral-600">
                <div className="flex justify-between">
                  <span>Device</span>
                  <span className="font-medium text-neutral-900">{deviceName}</span>
                </div>
                {printerInfo.battery !== null && (
                  <div className="flex justify-between">
                    <span>Battery</span>
                    <span className="font-medium text-neutral-900">{printerInfo.battery}%</span>
                  </div>
                )}
                {printerInfo.paper && (
                  <div className="flex justify-between">
                    <span>Paper</span>
                    <span
                      className={`font-medium ${
                        printerInfo.paper === 'ok' ? 'text-emerald-700' : 'text-red-600'
                      }`}
                    >
                      {printerInfo.paper === 'ok' ? 'Loaded' : 'Out of paper'}
                    </span>
                  </div>
                )}
                {printerInfo.firmware && (
                  <div className="flex justify-between">
                    <span>Firmware</span>
                    <span className="font-medium text-neutral-900">{printerInfo.firmware}</span>
                  </div>
                )}

                <div className="flex gap-1.5 pt-1">
                  {transportKind !== 'usb' && (
                    <Button
                      variant="outline"
                      size="sm"
                      className="flex-1"
                      onClick={() => void refreshPrinterInfo()}
                    >
                      <RefreshCw className="h-3.5 w-3.5" /> Refresh
                    </Button>
                  )}
                  <Button
                    variant="destructive"
                    size="sm"
                    className="flex-1"
                    onClick={() => void disconnect()}
                  >
                    Disconnect
                  </Button>
                </div>
              </div>
            ) : (
              <div className="space-y-1.5">
                {printerSupportsBle && (
                  <Button
                    variant="default"
                    size="sm"
                    className="w-full"
                    disabled={connecting || !bleAvailable}
                    title={!bleAvailable ? "Bluetooth printing isn't supported in this browser" : undefined}
                    onClick={() => void handleConnect('ble', false)}
                  >
                    <Bluetooth className="h-3.5 w-3.5" />
                    {connecting ? 'Connecting…' : 'Connect Phomemo (BLE)'}
                  </Button>
                )}
                {printerSupportsUsb && (
                  <Button
                    variant={bleAvailable && printerSupportsBle ? 'outline' : 'default'}
                    size="sm"
                    data-testid="connect-usb-btn"
                    className="w-full"
                    disabled={connecting || !usbAvailable}
                    title={!usbAvailable ? "USB printing isn't supported in this browser" : undefined}
                    onClick={() => void handleConnect('usb', false)}
                  >
                    <Usb className="h-3.5 w-3.5" />
                    Connect via USB
                  </Button>
                )}
                {printerSupportsBle && bleAvailable && (
                  <Button
                    variant="ghost"
                    size="sm"
                    className="w-full text-[11px] text-neutral-500"
                    disabled={connecting}
                    onClick={() => void handleConnect('ble', true)}
                  >
                    Show all Bluetooth devices…
                  </Button>
                )}
              </div>
            )}
          </div>
        </AppPopover>

        <Button
          variant="default"
          size="sm"
          data-testid="print-btn"
          disabled={printing || connecting}
          onClick={() => void handlePrint()}
        >
          <Printer className="h-3.5 w-3.5" />
          <span>{connecting ? 'Pairing…' : printing ? `${printProgress}%` : 'Print'}</span>
        </Button>
      </div>

      <SaveDesignDialog open={saveOpen} onOpenChange={setSaveOpen} />
    </header>
  );
}
