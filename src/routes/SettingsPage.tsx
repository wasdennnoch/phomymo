import { useState } from "react";
import { Bluetooth, FileCheck2, FlaskConical, Printer, Scale, SlidersHorizontal, Target, Usb } from "lucide-react";
import { toast } from "sonner";
import type { NewElementPlacement } from "@/core/geometry/snapping";
import type { AntiCreaseLevel, MediaTrackingMode, TsplAfterPrintMode, TsplPrintMethod } from "@/core/schemas/label";
import { getPrinterDriver } from "@/core/printers/registry";
import { usePrinterControls } from "@/hooks/usePrinterControls";
import { useDesignStore } from "@/stores/useDesignStore";
import { usePrinterStore } from "@/stores/usePrinterStore";
import { LicensesDialog } from "@/components/dialogs/LicensesDialog";
import { Button } from "@/components/ui/button";
import { Label, NumericInput } from "@/components/ui/input";
import { AppSelect } from "@/components/ui/select";
import { AppSlider } from "@/components/ui/slider";
import { AppSwitch } from "@/components/ui/switch";

const MARGIN_PRESETS_MM = [0, 2, 4, 6, 10] as const;

const LABEL_BG_PRESETS = [
	{ color: "#ffffff", label: "White" },
	{ color: "#fff8e7", label: "Cream" },
	{ color: "#fef08a", label: "Yellow" },
	{ color: "#fdba74", label: "Orange" },
	{ color: "#fbcfe8", label: "Pink" },
	{ color: "#bbf7d0", label: "Mint" },
	{ color: "#bae6fd", label: "Sky" },
] as const;

const MEDIA_TRACKING_LABELS: Record<Exclude<MediaTrackingMode, "auto">, string> = {
	gap: "Gap / Die-Cut",
	"black-mark": "Black Mark",
	continuous: "Continuous Roll",
	transparent: "Transparent",
};

const TSPL_PRINT_METHOD_OPTIONS: { value: TsplPrintMethod; label: string }[] = [
	{ value: "default", label: "Printer default" },
	{ value: "thermal", label: "Direct Thermal (No Ribbon)" },
	{ value: "transfer", label: "Thermal Transfer (Ribbon)" },
];

const TSPL_AFTER_PRINT_OPTIONS: { value: TsplAfterPrintMode; label: string }[] = [
	{ value: "default", label: "Printer default" },
	{ value: "none", label: "None (Tear Off Disabled)" },
	{ value: "tear", label: "Tear Off" },
	{ value: "peel", label: "Peel Off" },
	{ value: "cut", label: "Auto Cutter" },
];

const ANTI_CREASE_OPTIONS: { value: AntiCreaseLevel; label: string }[] = [
	{ value: "off", label: "Off" },
	{ value: "low", label: "Low" },
	{ value: "high", label: "High" },
];

const AUTO_POWER_OFF_PRESETS = [0, 5, 10, 15, 30, 60, 120] as const;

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
	const [licensesOpen, setLicensesOpen] = useState(false);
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
	const setAutoPowerOff = usePrinterStore(s => s.setAutoPowerOff);

	const labelSize = useDesignStore(s => s.labelSize);
	const setCustomLabelSize = useDesignStore(s => s.setCustomLabelSize);
	const constrainToBounds = useDesignStore(s => s.constrainToBounds);
	const setConstrainToBounds = useDesignStore(s => s.setConstrainToBounds);
	const newElementPlacement = useDesignStore(s => s.newElementPlacement);
	const setNewElementPlacement = useDesignStore(s => s.setNewElementPlacement);
	const persistCurrentDesign = useDesignStore(s => s.persistCurrentDesign);
	const setPersistCurrentDesign = useDesignStore(s => s.setPersistCurrentDesign);
	const labelBackgroundColor = useDesignStore(s => s.labelBackgroundColor);
	const setLabelBackgroundColor = useDesignStore(s => s.setLabelBackgroundColor);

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
			const message = err instanceof Error ? err.message : "Density test failed";
			toast.error(message, { id: message });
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

	const handleAutoPowerOffChange = async (value: string) => {
		const minutes = Number(value);
		if (Number.isNaN(minutes)) return;
		try {
			await setAutoPowerOff(minutes);
			toast.success(minutes === 0 ? "Auto power-off disabled" : `Auto power-off set to ${minutes} min`);
		} catch (err) {
			toast.error(err instanceof Error ? err.message : "Failed to update auto power-off");
		}
	};

	const reportedAutoOff = printerInfo.autoPowerOffMinutes;
	const autoPowerOffValues =
		reportedAutoOff !== null &&
		reportedAutoOff !== undefined &&
		!AUTO_POWER_OFF_PRESETS.includes(reportedAutoOff as (typeof AUTO_POWER_OFF_PRESETS)[number])
			? [...AUTO_POWER_OFF_PRESETS, reportedAutoOff].sort((a, b) => a - b)
			: [...AUTO_POWER_OFF_PRESETS];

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

						{activeDef.tape?.supportsCutterModes && (
							<div className="space-y-2.5 border-t border-neutral-100 pt-3">
								<div className="flex items-center justify-between gap-3">
									<div>
										<Label htmlFor="settings-auto-cut">Auto-cut</Label>
										<p className="text-[11px] text-neutral-500">Automatically cuts the tape after each label.</p>
									</div>
									<AppSwitch
										id="settings-auto-cut"
										ariaLabel="Auto-cut"
										checked={settings.autoCut}
										onCheckedChange={autoCut => updateSettings({ autoCut })}
									/>
								</div>
								<div className="flex items-center justify-between gap-3">
									<div>
										<Label htmlFor="settings-half-cut">Half-cut</Label>
										<p className="text-[11px] text-neutral-500">Scores the label face without cutting the backing.</p>
									</div>
									<AppSwitch
										id="settings-half-cut"
										ariaLabel="Half-cut"
										checked={settings.halfCut}
										onCheckedChange={halfCut => updateSettings({ halfCut })}
									/>
								</div>
								<div className="flex items-center justify-between gap-3">
									<div>
										<Label htmlFor="settings-chain-print">Chain print</Label>
										<p className="text-[11px] text-neutral-500">
											Keeps the last label inside the cutter to reduce tape waste between prints.
										</p>
									</div>
									<AppSwitch
										id="settings-chain-print"
										ariaLabel="Chain print"
										checked={settings.chainPrint}
										onCheckedChange={chainPrint => updateSettings({ chainPrint })}
									/>
								</div>
							</div>
						)}

						{activeDef.tspl?.supportsPostPrintModes && (
							<div className="grid grid-cols-1 gap-3 border-t border-neutral-100 pt-3 sm:grid-cols-2">
								<div className="space-y-1">
									<Label htmlFor="settings-tspl-method">Print Method</Label>
									<AppSelect
										id="settings-tspl-method"
										ariaLabel="Print method"
										value={settings.tsplPrintMethod}
										options={TSPL_PRINT_METHOD_OPTIONS}
										onValueChange={val => updateSettings({ tsplPrintMethod: val as TsplPrintMethod })}
									/>
								</div>
								<div className="space-y-1">
									<Label htmlFor="settings-tspl-after-print">After Print</Label>
									<AppSelect
										id="settings-tspl-after-print"
										ariaLabel="After print"
										value={settings.tsplAfterPrint}
										options={TSPL_AFTER_PRINT_OPTIONS}
										onValueChange={val => updateSettings({ tsplAfterPrint: val as TsplAfterPrintMode })}
									/>
								</div>
							</div>
						)}

						{activeDef.pocket &&
							(activeDef.pocket.supportsAntiCrease === true || activeDef.pocket.supportsSensorToggle === true) && (
								<div className="space-y-3 border-t border-neutral-100 pt-3">
									{activeDef.pocket.supportsAntiCrease && (
										<div className="max-w-52 space-y-1">
											<Label htmlFor="settings-anti-crease">Anti-Crease</Label>
											<AppSelect
												id="settings-anti-crease"
												ariaLabel="Anti-crease"
												value={settings.antiCrease}
												options={ANTI_CREASE_OPTIONS}
												onValueChange={val => updateSettings({ antiCrease: val as AntiCreaseLevel })}
											/>
										</div>
									)}
									{activeDef.pocket.supportsSensorToggle && (
										<div className="flex items-center justify-between gap-3">
											<div>
												<Label htmlFor="settings-paper-sensor">Paper sensor</Label>
												<p className="text-[11px] text-neutral-500">
													Turn off when feeding non-standard or pre-cut sheets that trigger false out-of-paper alerts.
												</p>
											</div>
											<AppSwitch
												id="settings-paper-sensor"
												ariaLabel="Paper sensor"
												checked={settings.paperSensorEnabled}
												onCheckedChange={paperSensorEnabled => updateSettings({ paperSensorEnabled })}
											/>
										</div>
									)}
								</div>
							)}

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

					<div className="flex items-center justify-between gap-3 border-t border-neutral-100 pt-3">
						<div>
							<Label htmlFor="settings-persist-design">Keep current design across reloads</Label>
							<p className="text-[11px] text-neutral-500">
								Automatically saves your active label in this browser and restores it when you reopen the page.
							</p>
						</div>
						<AppSwitch
							id="settings-persist-design"
							ariaLabel="Keep current design across reloads"
							checked={persistCurrentDesign}
							onCheckedChange={setPersistCurrentDesign}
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

					<div className="space-y-2 border-t border-neutral-100 pt-3">
						<Label htmlFor="settings-label-bg">Label background color</Label>
						<div className="flex flex-wrap items-center gap-1.5">
							{LABEL_BG_PRESETS.map(preset => {
								const selected = labelBackgroundColor.toLowerCase() === preset.color;
								return (
									<button
										key={preset.color}
										type="button"
										aria-label={`Set label background to ${preset.label}`}
										title={`${preset.label} (${preset.color})`}
										onClick={() => setLabelBackgroundColor(preset.color)}
										className={`h-7 w-7 cursor-pointer rounded-md border transition-transform hover:scale-105 ${
											selected ? "border-neutral-900 ring-2 ring-neutral-900/20" : "border-neutral-300"
										}`}
										style={{ backgroundColor: preset.color }}
									/>
								);
							})}
							<label className="ml-1 inline-flex cursor-pointer items-center gap-1.5 rounded-md border border-neutral-300 bg-neutral-50 px-2 py-1 text-[11px] font-medium text-neutral-700 hover:bg-neutral-100">
								<input
									id="settings-label-bg"
									type="color"
									aria-label="Custom label background color"
									value={labelBackgroundColor}
									onChange={e => setLabelBackgroundColor(e.target.value)}
									className="h-4 w-5 cursor-pointer border-0 bg-transparent p-0"
								/>
								<span className="font-mono uppercase">{labelBackgroundColor}</span>
							</label>
						</div>
						<p className="text-[11px] text-neutral-500">
							Matches colored thermal label stock on screen. Printed output is always black and white.
						</p>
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
							{printerInfo.remainingLabels !== null && printerInfo.remainingLabels !== undefined && (
								<div>
									<div className="text-neutral-400">Labels Left</div>
									<div
										className={`font-medium ${
											printerInfo.remainingLabels === 0
												? "text-red-600"
												: printerInfo.remainingLabels <= 5
													? "text-amber-700"
													: "text-neutral-900"
										}`}>
										{printerInfo.remainingLabels}
									</div>
								</div>
							)}
							{printerInfo.consumableId && (
								<div>
									<div className="text-neutral-400">Roll ID</div>
									<div className="font-medium text-neutral-900">{printerInfo.consumableId}</div>
								</div>
							)}
							{printerInfo.cover === "open" && <div className="col-span-2 font-medium text-red-600">Cover is open</div>}
							{printerInfo.overheat === true && (
								<div className="col-span-2 font-medium text-red-600">Print head overheated</div>
							)}
							{printerInfo.ribbonError === true && (
								<div className="col-span-2 font-medium text-red-600">Ribbon error detected</div>
							)}
							{printerInfo.consumableError === true && (
								<div className="col-span-2 font-medium text-red-600">
									Consumable error detected: check or replace label roll
								</div>
							)}
							{printerInfo.noPrintWhileCharging && printerInfo.charging && (
								<div className="col-span-2 font-medium text-amber-700">Unplug the charger before printing</div>
							)}
						</div>
					)}

					{connected && activeDef.queryMode !== "tspl" && (
						<div className="max-w-56 space-y-1 border-t border-neutral-100 pt-3">
							<Label htmlFor="settings-auto-power-off">Auto Power-Off</Label>
							<AppSelect
								id="settings-auto-power-off"
								ariaLabel="Auto power-off"
								value={reportedAutoOff !== null && reportedAutoOff !== undefined ? String(reportedAutoOff) : "unknown"}
								options={[
									...(reportedAutoOff === null || reportedAutoOff === undefined
										? [{ value: "unknown", label: "Not reported" }]
										: []),
									...autoPowerOffValues.map(mins => ({
										value: String(mins),
										label: mins === 0 ? "Off (Never)" : `${mins} min`,
									})),
								]}
								onValueChange={val => {
									if (val !== "unknown") void handleAutoPowerOffChange(val);
								}}
							/>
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

				<footer className="space-y-4 text-center text-xs text-neutral-600">
					<div className="flex flex-wrap items-center justify-center gap-x-4 gap-y-1">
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
						<button
							type="button"
							onClick={() => setLicensesOpen(true)}
							className="inline-flex cursor-pointer items-center gap-1.5 underline-offset-2 hover:text-neutral-900 hover:underline">
							<Scale className="h-3.5 w-3.5" aria-hidden="true" />
							Open-Source Licenses
						</button>
					</div>
					<p className="text-xs text-neutral-500">Phomymo is not affiliated with Phomemo.</p>
				</footer>
			</div>

			<LicensesDialog open={licensesOpen} onOpenChange={setLicensesOpen} />
		</div>
	);
}
