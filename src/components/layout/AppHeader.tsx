import { useState } from 'react';
import { Link, useRouterState } from '@tanstack/react-router';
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
} from 'lucide-react';
import { toast } from 'sonner';
import { getPrinterDriver } from '@/core/printers/registry';
import { BleTransport } from '@/core/printers/bleTransport';
import { useDesignStore } from '@/stores/useDesignStore';
import { useEditorStore } from '@/stores/useEditorStore';
import { usePrinterStore } from '@/stores/usePrinterStore';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { AppPopover } from '@/components/ui/popover';
import { AppSelect } from '@/components/ui/select';
import { SaveDesignDialog } from '@/components/dialogs/SaveDesignDialog';

export function AppHeader() {
  const pathname = useRouterState({ select: (s) => s.location.pathname });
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
  const printerInfo = usePrinterStore((s) => s.printerInfo);
  const connect = usePrinterStore((s) => s.connect);
  const disconnect = usePrinterStore((s) => s.disconnect);
  const refreshPrinterInfo = usePrinterStore((s) => s.refreshPrinterInfo);
  const printLabel = usePrinterStore((s) => s.printLabel);

  const driver = getPrinterDriver(settings.printerId);
  const presets = driver.definition.presets;

  const currentSelectValue =
    labelSize.mode === 'custom'
      ? 'custom'
      : labelSize.presetId ?? (labelSize.autoWidth ? 'continuous' : presets[0].id);

  const sizeOptions = [
    ...presets.map((p) => ({ value: p.id, label: p.label })),
    { value: 'custom', label: 'Custom size…' },
  ];

  const handleSizeChange = (value: string) => {
    if (value === 'custom') {
      setCustomLabelSize(labelSize.widthMm, labelSize.heightMm);
      return;
    }
    const preset = presets.find((p) => p.id === value);
    if (preset) setLabelPreset(preset);
  };

  const handleConnect = async (showAllDevices = false) => {
    try {
      const ok = await connect({ showAllDevices });
      if (ok) {
        toast.success(`Connected to ${usePrinterStore.getState().deviceName}`);
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Bluetooth connection failed');
    }
  };

  const handlePrint = async () => {
    if (!connected) {
      toast.error('Connect to your Phomemo printer first');
      return;
    }
    if (elements.length === 0) {
      toast.error('Add an element to the label before printing');
      return;
    }
    try {
      await printLabel(elements, labelSize);
      toast.success('Label printed');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Printing failed');
    }
  };

  return (
    <header className="flex items-center gap-2 border-b border-neutral-200 bg-white px-2.5 sm:px-4 h-12 shrink-0">
      {/* Brand & Navigation */}
      <div className="flex items-center gap-1 shrink-0">
        <Link
          to="/"
          className="flex items-center gap-1.5 rounded-md px-1.5 py-1 font-semibold text-sm text-neutral-900 hover:bg-neutral-100"
        >
          <Tag className="h-4 w-4" />
          <span className="hidden sm:inline">Phomymo</span>
        </Link>

        <nav className="flex items-center gap-0.5 ml-1" aria-label="Primary">
          <Link
            to="/designs"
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
      </div>

      {/* Label Size Selector (Editor route) */}
      {isEditor && (
        <div className="flex items-center gap-1.5 min-w-0">
          <div className="w-36 sm:w-44">
            <AppSelect
              id="label-size-select"
              ariaLabel="Label size"
              value={currentSelectValue}
              options={sizeOptions}
              onValueChange={handleSizeChange}
            />
          </div>

          {labelSize.mode === 'custom' && (
            <div className="hidden sm:flex items-center gap-1">
              <Input
                aria-label="Custom width in mm"
                type="number"
                min={10}
                max={500}
                value={labelSize.widthMm}
                onChange={(e) => {
                  const val = Number(e.target.value);
                  if (Number.isFinite(val) && val >= 10) setCustomLabelSize(val, labelSize.heightMm);
                }}
                className="w-16 h-8 text-xs px-2"
              />
              <span className="text-xs text-neutral-400">×</span>
              <Input
                aria-label="Custom height in mm"
                type="number"
                min={10}
                max={200}
                value={labelSize.heightMm}
                onChange={(e) => {
                  const val = Number(e.target.value);
                  if (Number.isFinite(val) && val >= 10) setCustomLabelSize(labelSize.widthMm, val);
                }}
                className="w-16 h-8 text-xs px-2"
              />
            </div>
          )}

          <Button
            variant="outline"
            size="sm"
            active={ditherPreview}
            data-testid="dither-preview-btn"
            title="Toggle 1-bit thermal print preview"
            onClick={() => setDitherPreview(!ditherPreview)}
            className="px-2"
          >
            <Eye className="h-3.5 w-3.5" />
            <span className="hidden lg:inline">Preview</span>
          </Button>
        </div>
      )}

      {/* Right actions: Save, BLE status, Print */}
      <div className="ml-auto flex items-center gap-1.5 shrink-0">
        {isEditor && (
          <Button
            variant="outline"
            size="sm"
            data-testid="save-btn"
            title="Save or export label"
            onClick={() => setSaveOpen(true)}
          >
            <Save className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Save</span>
          </Button>
        )}

        <AppPopover
          ariaLabel="Bluetooth printer status"
          triggerClassName={`inline-flex h-8 items-center gap-1.5 rounded-md border px-2 text-xs font-medium transition-colors ${
            connected
              ? 'border-emerald-300 bg-emerald-50 text-emerald-800 hover:bg-emerald-100'
              : 'border-neutral-300 bg-white text-neutral-700 hover:bg-neutral-50'
          }`}
          trigger={
            <>
              {connected ? (
                <BluetoothConnected className="h-3.5 w-3.5 text-emerald-600" />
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
            <div className="flex items-center justify-between">
              <div className="font-semibold text-neutral-900 text-xs">
                {driver.definition.name}
              </div>
              <span
                className={`inline-flex items-center rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                  connected ? 'bg-emerald-100 text-emerald-800' : 'bg-neutral-100 text-neutral-600'
                }`}
              >
                {connected ? 'Connected' : 'Disconnected'}
              </span>
            </div>

            {!BleTransport.isAvailable() && (
              <p className="rounded-md bg-amber-50 border border-amber-200 p-2 text-[11px] text-amber-800">
                Web Bluetooth requires Chrome, Edge, or Opera over HTTPS (or localhost).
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
                      {printerInfo.paper === 'ok' ? 'Loaded' : 'Out of tape'}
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
                  <Button
                    variant="outline"
                    size="sm"
                    className="flex-1"
                    onClick={() => void refreshPrinterInfo()}
                  >
                    <RefreshCw className="h-3.5 w-3.5" /> Refresh
                  </Button>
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
                <Button
                  variant="default"
                  size="sm"
                  className="w-full"
                  disabled={connecting}
                  onClick={() => void handleConnect(false)}
                >
                  <Bluetooth className="h-3.5 w-3.5" />
                  {connecting ? 'Connecting…' : 'Connect Phomemo (BLE)'}
                </Button>
                <Button
                  variant="ghost"
                  size="sm"
                  className="w-full text-[11px] text-neutral-500"
                  disabled={connecting}
                  onClick={() => void handleConnect(true)}
                >
                  Show all Bluetooth devices…
                </Button>
              </div>
            )}
          </div>
        </AppPopover>

        <Button
          variant="default"
          size="sm"
          data-testid="print-btn"
          disabled={printing}
          onClick={() => void handlePrint()}
        >
          <Printer className="h-3.5 w-3.5" />
          <span>{printing ? `${printProgress}%` : 'Print'}</span>
        </Button>
      </div>

      <SaveDesignDialog open={saveOpen} onOpenChange={setSaveOpen} />
    </header>
  );
}
