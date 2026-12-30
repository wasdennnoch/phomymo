import { Bluetooth, FileCheck2, FlaskConical, Printer, Scale, SlidersHorizontal, Target, Usb } from "lucide-react";
import { toast } from "sonner";
import type { NewElementPlacement } from "@/core/geometry/snapping";
import type { MediaTrackingMode } from "@/core/schemas/label";
import { getPrinterDriver } from "@/core/printers/registry";
import { usePrinterControls } from "@/hooks/usePrinterControls";
import { useDesignStore } from "@/stores/useDesignStore";
import { usePrinterStore } from "@/stores/usePrinterStore";
import { Button } from "@/components/ui/button";
import { Label, NumericInput } from "@/components/ui/input";
import { AppSelect } from "@/components/ui/select";
import { AppSlider } from "@/components/ui/slider";
import { AppSwitch } from "@/components/ui/switch";

const MARGIN_PRESETS_MM = [0, 2, 4, 6, 10] as const;

const MEDIA_TRACKING_LABELS: Record<Exclude<MediaTrackingMode, "auto">, string> = {
	gap: "Gap / Die-Cut",
	"black-mark": "Black Mark",
	continuous: "Continuous Roll",
	transparent: "Transparent",
};

const PLACEMENT_OPTIONS: { value: NewElementPlacement; label: string }[] = [
	{ value: "auto", label: "Auto (right on tape, below on tall labels)" },
	{ value: "right", label: "Right of rightmost element" },
	{ value: "below", label: "Below bottommost element" },
	{ value: "center", label: "Center of label" },
];

interface MarginFieldProps {
	id: string;
	label: string;
	value: number;
	onChange: (value: number) => void;
}

function MarginField({ id, label, value, onChange }: MarginFieldProps) {
	return (
		<div className="space-y-1.5">
			<Label htmlFor={id}>{label}</Label>
			<NumericInput id={id} min={0} max={50} step={1} decimals={1} value={value} onValueChange={onChange} />
			<div className="flex flex-wrap gap-1">
				{MARGIN_PRESETS_MM.map(mm => (
					<button
						key={`${id}-${mm}`}
						type="button"
						onClick={() => onChange(mm)}
						className={`cursor-pointer rounded border px-1.5 py-0.5 text-[10px] font-medium ${
							value === mm
								? "border-neutral-900 bg-neutral-900 text-white"
								: "border-neutral-200 bg-neutral-50 text-neutral-600 hover:bg-neutral-100"
						}`}>
						{mm}mm
					</button>
				))}
			</div>
		</div>
	);
}

function GitHubIcon({ className }: { className?: string }) {
	return (
		<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" className={className}>
			<path d="M12 .297c-6.63 0-12 5.373-12 12 0 5.303 3.438 9.8 8.205 11.385.6.113.82-.258.82-.577 0-.285-.01-1.04-.015-2.04-3.338.724-4.042-1.61-4.042-1.61C4.422 18.07 3.633 17.7 3.633 17.7c-1.087-.744.084-.729.084-.729 1.205.084 1.838 1.236 1.838 1.236 1.07 1.835 2.809 1.305 3.495.998.108-.776.417-1.305.76-1.605-2.665-.3-5.466-1.332-5.466-5.93 0-1.31.465-2.38 1.235-3.22-.135-.303-.54-1.523.105-3.176 0 0 1.005-.322 3.3 1.23.96-.267 1.98-.399 3-.405 1.02.006 2.04.138 3 .405 2.28-1.552 3.285-1.23 3.285-1.23.645 1.653.24 2.873.12 3.176.765.84 1.23 1.91 1.23 3.22 0 4.61-2.805 5.625-5.475 5.92.42.36.81 1.096.81 2.22 0 1.606-.015 2.896-.015 3.286 0 .315.21.69.825.57C20.565 22.092 24 17.592 24 12.297c0-6.627-5.373-12-12-12" />
		</svg>
	);
}

export function SettingsPage() {
	const settings = usePrinterStore(s => s.settings);
	const connected = usePrinterStore(s => s.connected);
	const connecting = usePrinterStore(s => s.connecting);
	const printing = usePrinterStore(s => s.printing);
	const printProgress = usePrinterStore(s => s.printProgress);
	const deviceName = usePrinterStore(s => s.deviceName);
	const transportKind = usePrinterStore(s => s.transportKind);
	const detectedPrinterId = usePrinterStore(s => s.detectedPrinterId);
	const printerInfo = usePrinterStore(s => s.printerInfo);
	const updateSettings = usePrinterStore(s => s.updateSettings);
	const connect = usePrinterStore(s => s.connect);
	const disconnect = usePrinterStore(s => s.disconnect);
	const printDensityTest = usePrinterStore(s => s.printDensityTest);
	const calibratePrinter = usePrinterStore(s => s.calibratePrinter);
	const printSelfTest = usePrinterStore(s => s.printSelfTest);

	const labelSize = useDesignStore(s => s.labelSize);
	const setCustomLabelSize = useDesignStore(s => s.setCustomLabelSize);
	const constrainToBounds = useDesignStore(s => s.constrainToBounds);
	const setConstrainToBounds = useDesignStore(s => s.setConstrainToBounds);
	const newElementPlacement = useDesignStore(s => s.newElementPlacement);
	const setNewElementPlacement = useDesignStore(s => s.setNewElementPlacement);

	const {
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
		handleConnect,
	} = usePrinterControls();

	const maxDensity = activeDef.densityLevels;
	const clampedDensity = Math.min(maxDensity, Math.max(1, settings.density));
	const densityLabel = activeDef.densityLabels?.[clampedDensity - 1];

	const supportsLeadMargin = activeDef.supportsLeadMargin;
	const supportsFeedControl = activeDef.supportsFeedControl;

	const handleDensityTest = async () => {
		try {
			if (!connected) {
				const ok = await connect();
				if (!ok) return;
			}
			await printDensityTest();
			toast.success(`Density test complete: compare strips 1 (light) to ${maxDensity} (dark)`);
		} catch (err) {
			toast.error(err instanceof Error ? err.message : "Density test failed");
		}
	};

	const handleCalibrate = async () => {
		try {
			if (!connected) {
				const ok = await connect();
				if (!ok) return;
			}
			await calibratePrinter();
			toast.success("Label calibration command sent");
		} catch (err) {
			toast.error(err instanceof Error ? err.message : "Label calibration failed");
		}
	};

	const handleSelfTest = async () => {
		try {
			if (!connected) {
				const ok = await connect();
				if (!ok) return;
			}
			await printSelfTest();
			toast.success("Self-test page requested");
		} catch (err) {
			toast.error(err instanceof Error ? err.message : "Self-test failed");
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

				<section className="space-y-4 rounded-xl border border-neutral-200 bg-white p-4 sm:p-5">
					<div className="flex items-center gap-2 text-sm font-semibold text-neutral-900">
						<Printer className="h-4 w-4" />
						<span>Printer & Label</span>
					</div>

					<div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
						<div className="space-y-1.5">
							<Label htmlFor="settings-printer">Printer Model</Label>
							<AppSelect
								id="settings-printer"
								ariaLabel="Printer model"
								value={settings.printerId}
								options={printerOptions}
								onValueChange={handlePrinterChange}
							/>
							<p className="text-[11px] text-neutral-500" data-testid="printer-spec-summary">
								{activeDef.description} · {activeDef.transports.map(t => t.toUpperCase()).join(" / ")}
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
									? "Automatically resizes tape length to fit your design."
									: `${labelSize.widthMm} × ${labelSize.heightMm} mm ${labelSize.shape === "round" ? "round" : "fixed"} label.`}
							</p>
						</div>
					</div>

					{labelSize.mode === "custom" && (
						<div className="grid grid-cols-2 gap-3 rounded-lg bg-neutral-50 p-3">
							<div className="space-y-1">
								<Label htmlFor="custom-width-mm">Custom Width (mm)</Label>
								<NumericInput
									id="custom-width-mm"
									min={10}
									max={customMaxWidthMm}
									value={labelSize.widthMm}
									onValueChange={val => setCustomLabelSize(val, labelSize.heightMm, activeDef.supportsContinuous)}
								/>
							</div>
							<div className="space-y-1">
								<Label htmlFor="custom-height-mm">Custom Height (mm)</Label>
								<NumericInput
									id="custom-height-mm"
									min={6}
									max={customMaxHeightMm}
									value={labelSize.heightMm}
									onValueChange={val => setCustomLabelSize(labelSize.widthMm, val, activeDef.supportsContinuous)}
								/>
							</div>
						</div>
					)}

					<div className="space-y-2 border-t border-neutral-100 pt-3">
						<div className="flex items-center justify-between">
							<Label>Print Density</Label>
							<span data-testid="density-value" className="text-xs font-medium text-neutral-900 tabular-nums">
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
							onValueChange={val => updateSettings({ density: val })}
						/>
						{activeDriver.printDensityTest && (
							<div className="flex justify-end">
								<Button
									variant="outline"
									size="sm"
									data-testid="density-test-btn"
									disabled={printing || connecting}
									onClick={() => void handleDensityTest()}>
									<FlaskConical className="h-3.5 w-3.5" />
									{printing ? `Testing ${printProgress}%…` : "Print Density Test"}
								</Button>
							</div>
						)}
					</div>

					<div className="space-y-3 border-t border-neutral-100 pt-3">
						{supportsFeedControl && (
							<>
								<div className="flex items-center justify-between gap-3">
									<div>
										<Label htmlFor="settings-feed-after-print">Feed after print</Label>
										<p className="text-[11px] text-neutral-500">
											Ejects the finished label past the cutter blade. Turn off only when chaining multiple prints on
											one strip.
										</p>
									</div>
									<AppSwitch
										id="settings-feed-after-print"
										ariaLabel="Feed after print"
										checked={settings.feedAfterPrint}
										onCheckedChange={checked => updateSettings({ feedAfterPrint: checked })}
									/>
								</div>

								<div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
									{supportsLeadMargin && (
										<MarginField
											id="settings-lead-margin"
											label="Gap before print (mm)"
											value={settings.leadMarginMm}
											onChange={leadMarginMm => updateSettings({ leadMarginMm })}
										/>
									)}
									<MarginField
										id="settings-trail-margin"
										label="Gap after print (mm)"
										value={settings.trailMarginMm}
										onChange={trailMarginMm => updateSettings({ trailMarginMm })}
									/>
								</div>
							</>
						)}

						<div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
							<div className="max-w-36 space-y-1">
								<Label htmlFor="settings-copies">Copies</Label>
								<NumericInput
									id="settings-copies"
									min={1}
									max={99}
									value={settings.copies}
									onValueChange={val => updateSettings({ copies: val })}
								/>
							</div>

							{activeDef.supportedMediaTypes && activeDef.supportedMediaTypes.length > 0 && (
								<div className="space-y-1">
									<Label htmlFor="settings-media-tracking">Media Sensor</Label>
									<AppSelect
										id="settings-media-tracking"
										ariaLabel="Media sensor"
										value={settings.mediaTracking}
										options={[
											{ value: "auto", label: "Auto (from label)" },
											...activeDef.supportedMediaTypes.map(mode => ({
												value: mode,
												label: MEDIA_TRACKING_LABELS[mode],
											})),
										]}
										onValueChange={val => updateSettings({ mediaTracking: val as MediaTrackingMode })}
									/>
								</div>
							)}

							{activeDef.maxSpeed && (
								<div className="space-y-1">
									<Label htmlFor="settings-print-speed">Print Speed</Label>
									<AppSelect
										id="settings-print-speed"
										ariaLabel="Print speed"
										value={String(settings.printSpeed)}
										options={[
											{ value: "0", label: "Printer default" },
											...Array.from({ length: activeDef.maxSpeed }, (_, i) => {
												const level = i + 1;
												const suffix = level === 1 ? " (Slowest)" : level === activeDef.maxSpeed ? " (Fastest)" : "";
												return { value: String(level), label: `Speed ${level}${suffix}` };
											}),
										]}
										onValueChange={val => updateSettings({ printSpeed: Number(val) })}
									/>
								</div>
							)}
						</div>

						<div className="flex items-center justify-between gap-3 border-t border-neutral-100 pt-3">
							<div>
								<Label htmlFor="settings-mirror-print">Mirror print</Label>
								<p className="text-[11px] text-neutral-500">
									Flips output horizontally for iron-on transfers and tattoo stencils.
								</p>
							</div>
							<AppSwitch
								id="settings-mirror-print"
								ariaLabel="Mirror print"
								checked={settings.mirrorPrint}
								onCheckedChange={mirrorPrint => updateSettings({ mirrorPrint })}
							/>
						</div>

						<div className="space-y-2 border-t border-neutral-100 pt-3">
							<div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
								<div className="space-y-1">
									<Label htmlFor="settings-offset-x">X Offset (mm)</Label>
									<NumericInput
										id="settings-offset-x"
										min={-10}
										max={10}
										step={0.5}
										decimals={1}
										value={settings.offsetXMm}
										onValueChange={offsetXMm => updateSettings({ offsetXMm })}
									/>
								</div>
								<div className="space-y-1">
									<Label htmlFor="settings-offset-y">Y Offset (mm)</Label>
									<NumericInput
										id="settings-offset-y"
										min={-10}
										max={10}
										step={0.5}
										decimals={1}
										value={settings.offsetYMm}
										onValueChange={offsetYMm => updateSettings({ offsetYMm })}
									/>
								</div>
								{activeDef.supportsCalibration && (
									<div className="space-y-1">
										<Label htmlFor="settings-feed-offset">Feed Offset (mm)</Label>
										<NumericInput
											id="settings-feed-offset"
											min={-10}
											max={10}
											step={0.5}
											decimals={1}
											value={settings.feedOffsetMm}
											onValueChange={feedOffsetMm => updateSettings({ feedOffsetMm })}
										/>
									</div>
								)}
							</div>
							{activeDef.supportsCalibration && (
								<div className="flex flex-wrap gap-2 pt-1">
									<Button
										variant="outline"
										size="sm"
										data-testid="calibrate-label-btn"
										disabled={printing || connecting}
										onClick={() => void handleCalibrate()}>
										<Target className="h-3.5 w-3.5" />
										Calibrate Label
									</Button>
									<Button
										variant="outline"
										size="sm"
										data-testid="self-test-btn"
										disabled={printing || connecting}
										onClick={() => void handleSelfTest()}>
										<FileCheck2 className="h-3.5 w-3.5" />
										Print Self-Test
									</Button>
								</div>
							)}
						</div>
					</div>
				</section>

				<section className="space-y-3 rounded-xl border border-neutral-200 bg-white p-4 sm:p-5">
					<div className="flex items-center gap-2 text-sm font-semibold text-neutral-900">
						<SlidersHorizontal className="h-4 w-4" />
						<span>Editor</span>
					</div>

					<div className="flex items-center justify-between gap-3">
						<div>
							<Label htmlFor="settings-clamp-bounds">Keep elements within label bounds</Label>
							<p className="text-[11px] text-neutral-500">
								Prevents placing items past the top, bottom, or left edges (rightward still expands in Continuous mode;
								rotated corners may extend slightly).
							</p>
						</div>
						<AppSwitch
							id="settings-clamp-bounds"
							ariaLabel="Keep elements within label bounds"
							checked={constrainToBounds}
							onCheckedChange={setConstrainToBounds}
						/>
					</div>

					<div className="space-y-1.5 border-t border-neutral-100 pt-3">
						<Label htmlFor="settings-element-placement">New element placement</Label>
						<AppSelect
							id="settings-element-placement"
							ariaLabel="New element placement"
							value={newElementPlacement}
							options={PLACEMENT_OPTIONS}
							onValueChange={val => setNewElementPlacement(val as NewElementPlacement)}
						/>
						<p className="text-[11px] text-neutral-500">Controls where newly added elements are placed on the label.</p>
					</div>
				</section>

				<section className="space-y-3 rounded-xl border border-neutral-200 bg-white p-4 sm:p-5">
					<div className="flex items-center justify-between">
						<div className="flex items-center gap-2 text-sm font-semibold text-neutral-900">
							{transportKind === "usb" ? <Usb className="h-4 w-4" /> : <Bluetooth className="h-4 w-4" />}
							<span>Printer Connection</span>
						</div>
						<span
							className={`rounded-full px-2 py-0.5 text-[11px] font-medium ${
								connected ? "bg-emerald-100 text-emerald-800" : "bg-neutral-100 text-neutral-600"
							}`}>
							{connected ? `Connected (${(transportKind ?? "ble").toUpperCase()}) · ${deviceName}` : "Not connected"}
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
							onCheckedChange={checked => updateSettings({ autoDetectPrinter: checked })}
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
								<div
									className={`font-medium ${
										printerInfo.battery !== null && (printerInfo.battery < 0 || printerInfo.battery <= 10)
											? "text-red-600"
											: "text-neutral-900"
									}`}>
									{printerInfo.battery === null
										? "-"
										: printerInfo.battery < 0
											? "Low"
											: `${printerInfo.battery}%${printerInfo.charging ? " (Charging)" : ""}`}
								</div>
							</div>
							<div>
								<div className="text-neutral-400">Paper</div>
								<div className="font-medium text-neutral-900">
									{printerInfo.paper ? printerInfo.paper.toUpperCase() : "-"}
								</div>
							</div>
							<div>
								<div className="text-neutral-400">Firmware</div>
								<div className="font-medium text-neutral-900">{printerInfo.firmware ?? "-"}</div>
							</div>
							<div>
								<div className="text-neutral-400">Serial</div>
								<div className="font-medium text-neutral-900">{printerInfo.serial ?? "-"}</div>
							</div>
							{printerInfo.cover === "open" && <div className="col-span-2 font-medium text-red-600">Cover is open</div>}
							{printerInfo.overheat === true && (
								<div className="col-span-2 font-medium text-red-600">Print head overheated</div>
							)}
							{printerInfo.ribbonError === true && (
								<div className="col-span-2 font-medium text-red-600">Ribbon error detected</div>
							)}
							{printerInfo.noPrintWhileCharging && printerInfo.charging && (
								<div className="col-span-2 font-medium text-amber-700">Unplug the charger before printing</div>
							)}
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
										onClick={() => void handleConnect("ble")}>
										<Bluetooth className="h-4 w-4" />
										{connecting ? "Connecting…" : "Connect Bluetooth"}
									</Button>
								)}
								{printerSupportsUsb && (
									<Button
										variant={bleAvailable && printerSupportsBle ? "outline" : "default"}
										size="md"
										data-testid="settings-connect-usb-btn"
										disabled={connecting || !usbAvailable}
										title={!usbAvailable ? "USB printing isn't supported in this browser" : undefined}
										onClick={() => void handleConnect("usb")}>
										<Usb className="h-4 w-4" />
										Connect USB
									</Button>
								)}
							</>
						)}
					</div>
				</section>

				<footer className="flex flex-wrap items-center justify-center gap-x-4 gap-y-1 pb-2 text-xs text-neutral-600">
					<a
						href="https://github.com/wasdennnoch/phomymo"
						target="_blank"
						rel="noreferrer"
						className="inline-flex items-center gap-1.5 underline-offset-2 hover:text-neutral-900 hover:underline">
						<GitHubIcon className="h-3.5 w-3.5" />
						GitHub Repository
					</a>
					<span aria-hidden="true" className="text-neutral-400">
						·
					</span>
					<a
						href="/THIRD_PARTY_LICENSES.txt"
						target="_blank"
						rel="noreferrer"
						className="inline-flex items-center gap-1.5 underline-offset-2 hover:text-neutral-900 hover:underline">
						<Scale className="h-3.5 w-3.5" aria-hidden="true" />
						Third-Party Font Licenses
					</a>
				</footer>
			</div>
		</div>
	);
}
