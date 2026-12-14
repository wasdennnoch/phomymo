import { Bluetooth, FlaskConical, Printer, SlidersHorizontal, Usb } from 'lucide-react';
import { toast } from 'sonner';
import type { NewElementPlacement } from '@/core/geometry/snapping';
import { listPrinterDefinitions, getPrinterDriver } from '@/core/printers/registry';
import { BleTransport } from '@/core/printers/bleTransport';
import { UsbTransport } from '@/core/printers/usbTransport';
import type { TransportKind } from '@/core/printers/types';
import { useDesignStore } from '@/stores/useDesignStore';
import { usePrinterStore } from '@/stores/usePrinterStore';
import { Button } from '@/components/ui/button';
import { Label, NumericInput } from '@/components/ui/input';
import { AppSelect } from '@/components/ui/select';
import { AppSlider } from '@/components/ui/slider';
import { AppSwitch } from '@/components/ui/switch';

const MARGIN_PRESETS_MM = [0, 2, 4, 6, 10] as const;

const PLACEMENT_OPTIONS: Array<{ value: NewElementPlacement; label: string }> = [
  { value: 'auto', label: 'Auto (right on tape, below on tall labels)' },
  { value: 'right', label: 'Right of rightmost element' },
  { value: 'below', label: 'Below bottommost element' },
  { value: 'center', label: 'Center of label' },
];

export function SettingsPage() {
  const settings = usePrinterStore((s) => s.settings);
  const connected = usePrinterStore((s) => s.connected);
  const connecting = usePrinterStore((s) => s.connecting);
  const printing = usePrinterStore((s) => s.printing);
  const printProgress = usePrinterStore((s) => s.printProgress);
  const deviceName = usePrinterStore((s) => s.deviceName);
  const transportKind = usePrinterStore((s) => s.transportKind);
  const detectedPrinterId = usePrinterStore((s) => s.detectedPrinterId);
  const printerInfo = usePrinterStore((s) => s.printerInfo);
  const updateSettings = usePrinterStore((s) => s.updateSettings);
  const selectPrinter = usePrinterStore((s) => s.selectPrinter);
  const connect = usePrinterStore((s) => s.connect);
  const disconnect = usePrinterStore((s) => s.disconnect);
  const printDensityTest = usePrinterStore((s) => s.printDensityTest);

  const labelSize = useDesignStore((s) => s.labelSize);
  const setLabelPreset = useDesignStore((s) => s.setLabelPreset);
  const setCustomLabelSize = useDesignStore((s) => s.setCustomLabelSize);
  const constrainToBounds = useDesignStore((s) => s.constrainToBounds);
  const setConstrainToBounds = useDesignStore((s) => s.setConstrainToBounds);
  const newElementPlacement = useDesignStore((s) => s.newElementPlacement);
  const setNewElementPlacement = useDesignStore((s) => s.setNewElementPlacement);

  const definitions = listPrinterDefinitions();
  const activeDriver = getPrinterDriver(settings.printerId);
  const activeDef = activeDriver.definition;
  const presets = activeDef.presets;

  const maxDensity = activeDef.densityLevels;
  const clampedDensity = Math.min(maxDensity, Math.max(1, settings.density));
  const densityLabel = activeDef.densityLabels?.[clampedDensity - 1];

  const supportsLeadMargin = activeDef.protocol === 'p12' || activeDef.protocol === 'd-series';
  const supportsFeedControl = activeDef.protocol !== 'tspl' && activeDef.protocol !== 'm110';
  const bleAvailable = BleTransport.isAvailable();
  const usbAvailable = UsbTransport.isAvailable();
  const printerSupportsBle = activeDef.transports.includes('ble');
  const printerSupportsUsb = activeDef.transports.includes('usb');

  const customMaxWidthMm = activeDef.rotated ? 500 : activeDef.maxPrintWidthMm;
  const customMaxHeightMm = activeDef.rotated ? activeDef.maxPrintWidthMm : 200;

  const currentSizeValue =
    labelSize.mode === 'custom'
      ? 'custom'
      : presets.some((p) => p.id === labelSize.presetId)
        ? (labelSize.presetId as string)
        : presets[0].id;

  const sizeOptions = [
    ...presets.map((p) => ({ value: p.id, label: p.label, group: p.group })),
    { value: 'custom', label: 'Custom size…', group: 'Custom' },
  ];

  const handleSizeChange = (value: string) => {
    if (value === 'custom') {
      setCustomLabelSize(
        Math.min(labelSize.widthMm, customMaxWidthMm),
        Math.min(labelSize.heightMm, customMaxHeightMm),
        activeDef.supportsContinuous
      );
      return;
    }
    const preset = presets.find((p) => p.id === value);
    if (preset) setLabelPreset(preset);
  };

  const handlePrinterChange = (printerId: string) => {
    const nextDef = getPrinterDriver(printerId).definition;
    selectPrinter(printerId, { syncLabelSize: 'always' });
    toast.success(`Switched printer to ${nextDef.name}`);
  };

  const handleConnect = async (transport: TransportKind) => {
    const prevPrinterId = usePrinterStore.getState().settings.printerId;
    try {
      const ok = await connect({ transport });
      if (!ok) return;
      const next = usePrinterStore.getState();
      if (next.settings.printerId !== prevPrinterId) {
        const nextName = getPrinterDriver(next.settings.printerId).definition.name;
        toast.success(`Connected to ${next.deviceName} — switched to ${nextName}`);
      } else {
        toast.success(`Connected to ${next.deviceName}`);
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Connection failed');
    }
  };

  const handleDensityTest = async () => {
    try {
      if (!connected) {
        const ok = await connect();
        if (!ok) return;
      }
      await printDensityTest();
      toast.success(
        `Density test complete — compare strips 1 (light) to ${maxDensity} (dark)`
      );
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Density test failed');
    }
  };

  return (
    <div className="flex-1 overflow-y-auto p-4 sm:p-6">
      <div className="mx-auto max-w-xl space-y-5">
        <div>
          <h1 className="text-lg font-semibold text-neutral-900">Settings</h1>
          <p className="text-xs text-neutral-500">
            Configure your printer, tape/label size, and editor behavior. Changes save automatically.
          </p>
        </div>

        <section className="rounded-xl border border-neutral-200 bg-white p-4 sm:p-5 space-y-4">
          <div className="flex items-center gap-2 text-sm font-semibold text-neutral-900">
            <Printer className="h-4 w-4" />
            <span>Printer & Label</span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label htmlFor="settings-printer">Printer Model</Label>
              <AppSelect
                id="settings-printer"
                ariaLabel="Printer model"
                value={settings.printerId}
                options={definitions.map((d) => ({ value: d.id, label: d.name, group: d.group }))}
                onValueChange={handlePrinterChange}
              />
              <p className="text-[11px] text-neutral-500" data-testid="printer-spec-summary">
                {activeDef.description} · {activeDef.transports.map((t) => t.toUpperCase()).join(' / ')}
              </p>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="label-size-select">Label / Tape Size</Label>
              <AppSelect
                id="label-size-select"
                ariaLabel="Label size"
                value={currentSizeValue}
                options={sizeOptions}
                onValueChange={handleSizeChange}
              />
              <p className="text-[11px] text-neutral-500">
                {labelSize.autoWidth
                  ? 'Automatically resizes tape length to fit your design.'
                  : `${labelSize.widthMm} × ${labelSize.heightMm} mm ${labelSize.shape === 'round' ? 'round' : 'fixed'} label.`}
              </p>
            </div>
          </div>

          {labelSize.mode === 'custom' && (
            <div className="grid grid-cols-2 gap-3 rounded-lg bg-neutral-50 p-3">
              <div className="space-y-1">
                <Label htmlFor="custom-width-mm">Custom Width (mm)</Label>
                <NumericInput
                  id="custom-width-mm"
                  min={10}
                  max={customMaxWidthMm}
                  value={labelSize.widthMm}
                  onValueChange={(val) =>
                    setCustomLabelSize(val, labelSize.heightMm, activeDef.supportsContinuous)
                  }
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="custom-height-mm">Custom Height (mm)</Label>
                <NumericInput
                  id="custom-height-mm"
                  min={10}
                  max={customMaxHeightMm}
                  value={labelSize.heightMm}
                  onValueChange={(val) =>
                    setCustomLabelSize(labelSize.widthMm, val, activeDef.supportsContinuous)
                  }
                />
              </div>
            </div>
          )}

          <div className="border-t border-neutral-100 pt-3 space-y-2">
            <div className="flex items-center justify-between">
              <Label>Print Density</Label>
              <span
                data-testid="density-value"
                className="text-xs font-medium text-neutral-900 tabular-nums"
              >
                {clampedDensity} / {maxDensity}
                {densityLabel && (
                  <span className="ml-1.5 rounded bg-neutral-100 px-1.5 py-0.5 text-[11px] text-neutral-600">
                    {densityLabel}
                  </span>
                )}
              </span>
            </div>
            <AppSlider
              ariaLabel="Print density"
              value={clampedDensity}
              min={1}
              max={maxDensity}
              step={1}
              onValueChange={(val) => updateSettings({ density: val })}
            />
            {activeDriver.printDensityTest && (
              <div className="flex justify-end">
                <Button
                  variant="outline"
                  size="sm"
                  data-testid="density-test-btn"
                  disabled={printing || connecting}
                  onClick={() => void handleDensityTest()}
                >
                  <FlaskConical className="h-3.5 w-3.5" />
                  {printing ? `Testing ${printProgress}%…` : 'Print Density Test'}
                </Button>
              </div>
            )}
          </div>

          <div className="border-t border-neutral-100 pt-3 space-y-3">
            {supportsFeedControl && (
              <>
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <Label htmlFor="settings-feed-after-print">Feed after print</Label>
                    <p className="text-[11px] text-neutral-500">
                      Ejects the finished label past the cutter blade. Turn off only when chaining multiple prints on one strip.
                    </p>
                  </div>
                  <AppSwitch
                    id="settings-feed-after-print"
                    ariaLabel="Feed after print"
                    checked={settings.feedAfterPrint}
                    onCheckedChange={(checked) => updateSettings({ feedAfterPrint: checked })}
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {supportsLeadMargin && (
                    <div className="space-y-1.5">
                      <Label htmlFor="settings-lead-margin">Gap before print (mm)</Label>
                      <NumericInput
                        id="settings-lead-margin"
                        min={0}
                        max={50}
                        step={1}
                        decimals={1}
                        value={settings.leadMarginMm}
                        onValueChange={(val) => updateSettings({ leadMarginMm: val })}
                      />
                      <div className="flex flex-wrap gap-1">
                        {MARGIN_PRESETS_MM.map((mm) => (
                          <button
                            key={`lead-${mm}`}
                            type="button"
                            onClick={() => updateSettings({ leadMarginMm: mm })}
                            className={`rounded px-1.5 py-0.5 text-[10px] font-medium cursor-pointer border ${
                              settings.leadMarginMm === mm
                                ? 'border-neutral-900 bg-neutral-900 text-white'
                                : 'border-neutral-200 bg-neutral-50 text-neutral-600 hover:bg-neutral-100'
                            }`}
                          >
                            {mm}mm
                          </button>
                        ))}
                      </div>
                    </div>
                  )}

                  <div className="space-y-1.5">
                    <Label htmlFor="settings-trail-margin">Gap after print (mm)</Label>
                    <NumericInput
                      id="settings-trail-margin"
                      min={0}
                      max={50}
                      step={1}
                      decimals={1}
                      value={settings.trailMarginMm}
                      onValueChange={(val) => updateSettings({ trailMarginMm: val })}
                    />
                    <div className="flex flex-wrap gap-1">
                      {MARGIN_PRESETS_MM.map((mm) => (
                        <button
                          key={`trail-${mm}`}
                          type="button"
                          onClick={() => updateSettings({ trailMarginMm: mm })}
                          className={`rounded px-1.5 py-0.5 text-[10px] font-medium cursor-pointer border ${
                            settings.trailMarginMm === mm
                              ? 'border-neutral-900 bg-neutral-900 text-white'
                              : 'border-neutral-200 bg-neutral-50 text-neutral-600 hover:bg-neutral-100'
                          }`}
                        >
                          {mm}mm
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              </>
            )}

            <div className="max-w-36 space-y-1">
              <Label htmlFor="settings-copies">Copies</Label>
              <NumericInput
                id="settings-copies"
                min={1}
                max={99}
                value={settings.copies}
                onValueChange={(val) => updateSettings({ copies: val })}
              />
            </div>
          </div>
        </section>

        <section className="rounded-xl border border-neutral-200 bg-white p-4 sm:p-5 space-y-3">
          <div className="flex items-center gap-2 text-sm font-semibold text-neutral-900">
            <SlidersHorizontal className="h-4 w-4" />
            <span>Editor</span>
          </div>

          <div className="flex items-center justify-between gap-3">
            <div>
              <Label htmlFor="settings-clamp-bounds">Keep elements within label bounds</Label>
              <p className="text-[11px] text-neutral-500">
                Prevents placing items past the top, bottom, or left edges (rightward still expands in Continuous mode; rotated corners may extend slightly).
              </p>
            </div>
            <AppSwitch
              id="settings-clamp-bounds"
              ariaLabel="Keep elements within label bounds"
              checked={constrainToBounds}
              onCheckedChange={setConstrainToBounds}
            />
          </div>

          <div className="border-t border-neutral-100 pt-3 space-y-1.5">
            <Label htmlFor="settings-element-placement">New element placement</Label>
            <AppSelect
              id="settings-element-placement"
              ariaLabel="New element placement"
              value={newElementPlacement}
              options={PLACEMENT_OPTIONS}
              onValueChange={(val) => setNewElementPlacement(val as NewElementPlacement)}
            />
            <p className="text-[11px] text-neutral-500">
              Controls where newly added text, shapes, barcodes, QR codes, and images are placed on the label.
            </p>
          </div>
        </section>

        <section className="rounded-xl border border-neutral-200 bg-white p-4 sm:p-5 space-y-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2 text-sm font-semibold text-neutral-900">
              {transportKind === 'usb' ? (
                <Usb className="h-4 w-4" />
              ) : (
                <Bluetooth className="h-4 w-4" />
              )}
              <span>Printer Connection</span>
            </div>
            <span
              className={`rounded-full px-2 py-0.5 text-[11px] font-medium ${
                connected ? 'bg-emerald-100 text-emerald-800' : 'bg-neutral-100 text-neutral-600'
              }`}
            >
              {connected
                ? `Connected (${(transportKind ?? 'ble').toUpperCase()}) · ${deviceName}`
                : 'Not connected'}
            </span>
          </div>

          <div className="flex items-center justify-between gap-3">
            <div>
              <Label htmlFor="settings-auto-detect">Auto-detect printer on connect</Label>
              <p className="text-[11px] text-neutral-500">
                Automatically selects the matching model and protocol from the connected printer name.
              </p>
            </div>
            <AppSwitch
              id="settings-auto-detect"
              ariaLabel="Auto-detect printer on connect"
              checked={settings.autoDetectPrinter}
              onCheckedChange={(checked) => updateSettings({ autoDetectPrinter: checked })}
            />
          </div>

          {connected && (
            <div className="grid grid-cols-2 gap-2 rounded-lg bg-neutral-50 p-3 text-xs">
              {detectedPrinterId && (
                <div className="col-span-2">
                  <div className="text-neutral-400">Detected Model</div>
                  <div className="font-medium text-neutral-900">
                    {getPrinterDriver(detectedPrinterId).definition.name}
                  </div>
                </div>
              )}
              <div>
                <div className="text-neutral-400">Battery</div>
                <div className="font-medium text-neutral-900">
                  {printerInfo.battery !== null ? `${printerInfo.battery}%` : '—'}
                </div>
              </div>
              <div>
                <div className="text-neutral-400">Paper</div>
                <div className="font-medium text-neutral-900">
                  {printerInfo.paper ? printerInfo.paper.toUpperCase() : '—'}
                </div>
              </div>
              <div>
                <div className="text-neutral-400">Firmware</div>
                <div className="font-medium text-neutral-900">{printerInfo.firmware ?? '—'}</div>
              </div>
              <div>
                <div className="text-neutral-400">Serial</div>
                <div className="font-medium text-neutral-900">{printerInfo.serial ?? '—'}</div>
              </div>
            </div>
          )}

          <div className="flex flex-wrap gap-2">
            {connected ? (
              <Button variant="destructive" size="md" onClick={() => void disconnect()}>
                Disconnect
              </Button>
            ) : (
              <>
                {printerSupportsBle && (
                  <Button
                    variant="default"
                    size="md"
                    disabled={connecting || !bleAvailable}
                    title={!bleAvailable ? "Bluetooth printing isn't supported in this browser" : undefined}
                    onClick={() => void handleConnect('ble')}
                  >
                    <Bluetooth className="h-4 w-4" />
                    {connecting ? 'Connecting…' : 'Connect Bluetooth'}
                  </Button>
                )}
                {printerSupportsUsb && (
                  <Button
                    variant={bleAvailable && printerSupportsBle ? 'outline' : 'default'}
                    size="md"
                    data-testid="settings-connect-usb-btn"
                    disabled={connecting || !usbAvailable}
                    title={!usbAvailable ? "USB printing isn't supported in this browser" : undefined}
                    onClick={() => void handleConnect('usb')}
                  >
                    <Usb className="h-4 w-4" />
                    Connect USB
                  </Button>
                )}
              </>
            )}
          </div>
        </section>
      </div>
    </div>
  );
}
