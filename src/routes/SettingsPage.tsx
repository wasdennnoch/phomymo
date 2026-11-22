import { Bluetooth, Printer } from 'lucide-react';
import { toast } from 'sonner';
import { p12DensityLevel } from '@/core/printers/p12Driver';
import { listPrinterDefinitions, getPrinterDriver } from '@/core/printers/registry';
import { useDesignStore } from '@/stores/useDesignStore';
import { usePrinterStore } from '@/stores/usePrinterStore';
import { Button } from '@/components/ui/button';
import { Input, Label } from '@/components/ui/input';
import { AppSelect } from '@/components/ui/select';
import { AppSlider } from '@/components/ui/slider';

const P12_DENSITY_LABELS: Record<number, string> = {
  1: 'Level 1/4 · Light',
  2: 'Level 2/4 · Medium',
  3: 'Level 3/4 · Dark',
  4: 'Level 4/4 · Very Dark',
};

export function SettingsPage() {
  const settings = usePrinterStore((s) => s.settings);
  const connected = usePrinterStore((s) => s.connected);
  const connecting = usePrinterStore((s) => s.connecting);
  const deviceName = usePrinterStore((s) => s.deviceName);
  const printerInfo = usePrinterStore((s) => s.printerInfo);
  const updateSettings = usePrinterStore((s) => s.updateSettings);
  const connect = usePrinterStore((s) => s.connect);
  const disconnect = usePrinterStore((s) => s.disconnect);

  const setLabelPreset = useDesignStore((s) => s.setLabelPreset);

  const definitions = listPrinterDefinitions();
  const activeDef = getPrinterDriver(settings.printerId).definition;
  const p12Level = p12DensityLevel(settings.density);

  const handlePrinterChange = (printerId: string) => {
    updateSettings({ printerId });
    const nextDef = getPrinterDriver(printerId).definition;
    const defaultPreset =
      nextDef.presets.find((p) => p.id === nextDef.defaultPresetId) ?? nextDef.presets[0];
    if (defaultPreset) {
      setLabelPreset(defaultPreset);
    }
    toast.success(`Switched printer to ${nextDef.name}`);
  };

  return (
    <div className="flex-1 overflow-y-auto p-4 sm:p-6">
      <div className="mx-auto max-w-xl space-y-5">
        <div>
          <h1 className="text-lg font-semibold text-neutral-900">Print Settings</h1>
          <p className="text-xs text-neutral-500">
            Configure your Phomemo thermal printer. Settings are saved automatically.
          </p>
        </div>

        <section className="rounded-xl border border-neutral-200 bg-white p-4 sm:p-5 space-y-4">
          <div className="flex items-center gap-2 text-sm font-semibold text-neutral-900">
            <Printer className="h-4 w-4" />
            <span>Printer Profile</span>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="settings-printer">Printer Model</Label>
            <AppSelect
              id="settings-printer"
              ariaLabel="Printer model"
              value={settings.printerId}
              options={definitions.map((d) => ({ value: d.id, label: d.name }))}
              onValueChange={handlePrinterChange}
            />
            <p className="text-[11px] text-neutral-500">{activeDef.description}</p>
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <Label>Print Density</Label>
              <span
                data-testid="density-value"
                className="text-xs font-medium text-neutral-900 tabular-nums"
              >
                {settings.density} / 8
                {settings.printerId === 'p12' && (
                  <span className="ml-1.5 rounded bg-neutral-100 px-1.5 py-0.5 text-[11px] text-neutral-600">
                    {P12_DENSITY_LABELS[p12Level]}
                  </span>
                )}
              </span>
            </div>
            <AppSlider
              ariaLabel="Print density"
              value={settings.density}
              min={1}
              max={8}
              step={1}
              onValueChange={(val) => updateSettings({ density: val })}
            />
            <p className="text-[11px] text-neutral-500">
              Sent directly to the P12 before printing via hardware command <code className="font-mono">1F 11 02</code>.
            </p>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1">
              <Label htmlFor="settings-copies">Copies</Label>
              <Input
                id="settings-copies"
                type="number"
                min={1}
                max={99}
                value={settings.copies}
                onChange={(e) => {
                  const val = Math.round(Number(e.target.value));
                  if (Number.isFinite(val) && val >= 1) {
                    updateSettings({ copies: Math.min(99, val) });
                  }
                }}
              />
            </div>

            <div className="space-y-1">
              <Label htmlFor="settings-feed">Post-print Feed (dots)</Label>
              <Input
                id="settings-feed"
                type="number"
                min={0}
                max={120}
                value={settings.feed}
                onChange={(e) => {
                  const val = Math.round(Number(e.target.value));
                  if (Number.isFinite(val) && val >= 0) {
                    updateSettings({ feed: Math.min(120, val) });
                  }
                }}
              />
            </div>
          </div>
        </section>

        <section className="rounded-xl border border-neutral-200 bg-white p-4 sm:p-5 space-y-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2 text-sm font-semibold text-neutral-900">
              <Bluetooth className="h-4 w-4" />
              <span>Bluetooth Connection</span>
            </div>
            <span
              className={`rounded-full px-2 py-0.5 text-[11px] font-medium ${
                connected ? 'bg-emerald-100 text-emerald-800' : 'bg-neutral-100 text-neutral-600'
              }`}
            >
              {connected ? `Connected · ${deviceName}` : 'Not connected'}
            </span>
          </div>

          {connected && (
            <div className="grid grid-cols-2 gap-2 rounded-lg bg-neutral-50 p-3 text-xs">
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

          <div className="flex gap-2">
            {connected ? (
              <Button variant="destructive" size="md" onClick={() => void disconnect()}>
                Disconnect
              </Button>
            ) : (
              <Button
                variant="default"
                size="md"
                disabled={connecting}
                onClick={() =>
                  void connect().catch((err) =>
                    toast.error(err instanceof Error ? err.message : 'Connection failed')
                  )
                }
              >
                <Bluetooth className="h-4 w-4" />
                {connecting ? 'Connecting…' : 'Connect Printer'}
              </Button>
            )}
          </div>
        </section>
      </div>
    </div>
  );
}
