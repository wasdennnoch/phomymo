import { useState } from "react";
import { Link, useNavigate, useRouterState } from "@tanstack/react-router";
import {
	AlertTriangle,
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
} from "lucide-react";
import { toast } from "sonner";
import { getPrinterAlertLevel } from "@/core/printers/bleNotifications";
import type { TransportKind } from "@/core/printers/types";
import { usePrinterControls } from "@/hooks/usePrinterControls";
import { useDesignStore } from "@/stores/useDesignStore";
import { useEditorStore } from "@/stores/useEditorStore";
import { usePrinterStore } from "@/stores/usePrinterStore";
import { Button } from "@/components/ui/button";
import { AppPopover } from "@/components/ui/popover";
import { AppSelect } from "@/components/ui/select";
import { SaveDesignDialog } from "@/components/dialogs/SaveDesignDialog";

export function AppHeader() {
	const pathname = useRouterState({ select: s => s.location.pathname });
	const navigate = useNavigate();
	const isEditor = pathname === "/";
	const [saveOpen, setSaveOpen] = useState(false);

	const elements = useDesignStore(s => s.elements);

	const ditherPreview = useEditorStore(s => s.ditherPreview);
	const setDitherPreview = useEditorStore(s => s.setDitherPreview);

	const settings = usePrinterStore(s => s.settings);
	const connected = usePrinterStore(s => s.connected);
	const connecting = usePrinterStore(s => s.connecting);
	const printing = usePrinterStore(s => s.printing);
	const printProgress = usePrinterStore(s => s.printProgress);
	const waitingForSheet = usePrinterStore(s => s.waitingForSheet);
	const deviceName = usePrinterStore(s => s.deviceName);
	const transportKind = usePrinterStore(s => s.transportKind);
	const printerInfo = usePrinterStore(s => s.printerInfo);
	const connect = usePrinterStore(s => s.connect);
	const disconnect = usePrinterStore(s => s.disconnect);
	const refreshPrinterInfo = usePrinterStore(s => s.refreshPrinterInfo);
	const printLabel = usePrinterStore(s => s.printLabel);
	const cancelSheetWait = usePrinterStore(s => s.cancelSheetWait);

	const {
		activeDef,
		printerOptions,
		currentSizeValue,
		sizeOptions,
		bleAvailable,
		usbAvailable,
		printerSupportsBle,
		printerSupportsUsb,
		handlePrinterChange,
		handleSizeChange,
		notifyConnected,
		handleConnect,
	} = usePrinterControls({
		showCustomDimensions: true,
		onSelectCustomSize: () => {
			if (pathname !== "/settings") {
				void navigate({ to: "/settings" });
			}
		},
	});

	const handlePrint = async () => {
		if (elements.length === 0) {
			toast.error("Add an element to the label before printing");
			return;
		}
		try {
			if (!usePrinterStore.getState().connected) {
				const prevPrinterId = usePrinterStore.getState().settings.printerId;
				const preferredTransport: TransportKind = !bleAvailable && usbAvailable && printerSupportsUsb ? "usb" : "ble";
				const ok = await connect({ transport: preferredTransport });
				if (!ok) return;
				notifyConnected(prevPrinterId);
			}
			await printLabel(elements, useDesignStore.getState().labelSize);
			toast.success("Label printed");
		} catch (err) {
			const message = err instanceof Error ? err.message : "Printing failed";
			toast.error(message, { id: message });
		}
	};

	const printerAlert = connected ? getPrinterAlertLevel(printerInfo) : { level: "none" as const, summary: null };
	const connectionTriggerStyle = !connected
		? "border-neutral-300 bg-white text-neutral-700 hover:bg-neutral-50"
		: printerAlert.level === "error"
			? "border-red-300 bg-red-50 text-red-800 hover:bg-red-100"
			: printerAlert.level === "warning"
				? "border-amber-300 bg-amber-50 text-amber-800 hover:bg-amber-100"
				: "border-emerald-300 bg-emerald-50 text-emerald-800 hover:bg-emerald-100";

	return (
		<header className="flex h-12 shrink-0 items-center justify-between gap-2 border-b border-neutral-200 bg-white px-2.5 sm:px-4">
			{/* Brand, Navigation & Desktop quick selectors */}
			<div className="flex min-w-0 items-center gap-1">
				<Link
					to="/"
					aria-label="Phomymo Editor"
					className="flex shrink-0 items-center gap-1.5 rounded-md px-1.5 py-1 text-sm font-semibold text-neutral-900 hover:bg-neutral-100">
					<Tag className="h-4 w-4" />
					<span className="hidden sm:inline">Phomymo</span>
				</Link>

				<nav className="ml-0.5 flex shrink-0 items-center gap-0.5" aria-label="Primary">
					<Link
						to="/designs"
						aria-label="Designs"
						className={`inline-flex items-center gap-1 rounded-md px-2 py-1.5 text-xs font-medium transition-colors ${
							pathname === "/designs"
								? "bg-neutral-900 text-white"
								: "text-neutral-600 hover:bg-neutral-100 hover:text-neutral-900"
						}`}>
						<FolderOpen className="h-3.5 w-3.5" />
						<span className="hidden md:inline">Designs</span>
					</Link>
					<Link
						to="/settings"
						aria-label="Settings"
						className={`inline-flex items-center gap-1 rounded-md px-2 py-1.5 text-xs font-medium transition-colors ${
							pathname === "/settings"
								? "bg-neutral-900 text-white"
								: "text-neutral-600 hover:bg-neutral-100 hover:text-neutral-900"
						}`}>
						<Settings className="h-3.5 w-3.5" />
						<span className="hidden md:inline">Settings</span>
					</Link>
				</nav>

				{pathname !== "/settings" && (
					<div className="hidden min-w-0 items-center gap-1.5 lg:flex">
						<div className="mx-1 h-5 w-px shrink-0 bg-neutral-200" />
						<AppSelect
							id="header-printer-select"
							ariaLabel="Header printer model"
							value={settings.printerId}
							options={printerOptions}
							onValueChange={handlePrinterChange}
							className="w-44 xl:w-52"
						/>
						<AppSelect
							id="header-label-size-select"
							ariaLabel="Header label size"
							value={currentSizeValue}
							options={sizeOptions}
							onValueChange={handleSizeChange}
							className="w-40 xl:w-44"
						/>
					</div>
				)}
			</div>

			{/* Right actions: Preview, Save, Connection status, Print */}
			<div className="flex shrink-0 items-center gap-1.5">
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
							className="px-2">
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
							className="px-2 sm:px-2.5">
							<Save className="h-3.5 w-3.5" />
							<span className="hidden sm:inline">Save</span>
						</Button>
					</>
				)}

				<AppPopover
					ariaLabel={
						connecting
							? "Connecting…"
							: connected
								? `${deviceName || "Connected"} – Printer connection status`
								: "Connect – Printer connection status"
					}
					triggerTitle={printerAlert.summary ?? undefined}
					triggerClassName={`inline-flex h-8 items-center gap-1.5 rounded-md border px-2 text-xs font-medium transition-colors ${connectionTriggerStyle}`}
					trigger={
						<>
							{connected ? (
								printerAlert.level !== "none" ? (
									<AlertTriangle
										data-testid="printer-alert-icon"
										className={`h-3.5 w-3.5 ${printerAlert.level === "error" ? "text-red-600" : "text-amber-600"}`}
									/>
								) : transportKind === "usb" ? (
									<Usb className="h-3.5 w-3.5 text-emerald-600" />
								) : (
									<BluetoothConnected className="h-3.5 w-3.5 text-emerald-600" />
								)
							) : (
								<Bluetooth className="h-3.5 w-3.5" />
							)}
							<span className="hidden max-w-24 truncate sm:inline">
								{connecting ? "Connecting…" : connected ? deviceName || "Connected" : "Connect"}
							</span>
							{connected && printerInfo.battery !== null && (
								<span
									className={`hidden items-center gap-0.5 text-xs md:inline-flex ${
										printerInfo.battery < 0 || printerInfo.battery <= 10 ? "text-red-600" : "text-emerald-700"
									}`}>
									<Battery className="h-3 w-3" />
									{printerInfo.battery < 0 ? "Low" : `${printerInfo.battery}%`}
									{printerInfo.charging ? " ⚡" : ""}
								</span>
							)}
						</>
					}>
					<div className="space-y-3">
						<div className="flex items-center justify-between gap-2">
							<div className="truncate text-xs font-semibold text-neutral-900">{activeDef.name}</div>
							<span
								className={`inline-flex shrink-0 items-center rounded-full px-2 py-0.5 text-xs font-semibold ${
									connected ? "bg-emerald-100 text-emerald-800" : "bg-neutral-100 text-neutral-600"
								}`}>
								{connected ? (transportKind === "usb" ? "USB" : "BLE") : "Disconnected"}
							</span>
						</div>

						{!bleAvailable && !usbAvailable && (
							<p className="rounded-md border border-amber-200 bg-amber-50 p-2 text-xs text-amber-800">
								Bluetooth and USB printing are unavailable in this browser. Use Chrome, Edge, or Chromium over HTTPS (or
								localhost).
							</p>
						)}
						{!bleAvailable && usbAvailable && (
							<p className="rounded-md border border-amber-200 bg-amber-50 p-2 text-xs text-amber-800">
								Bluetooth isn't available in this browser, but USB printing is available.
							</p>
						)}
						{bleAvailable && !usbAvailable && printerSupportsUsb && (
							<p className="rounded-md border border-amber-200 bg-amber-50 p-2 text-xs text-amber-800">
								USB isn't available in this browser, but Bluetooth printing is available.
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
										<span
											className={`font-medium ${
												printerInfo.battery < 0 || printerInfo.battery <= 10 ? "text-red-600" : "text-neutral-900"
											}`}>
											{printerInfo.battery < 0 ? "Low" : `${printerInfo.battery}%`}
											{printerInfo.charging ? " (Charging)" : ""}
										</span>
									</div>
								)}
								{printerInfo.noPrintWhileCharging && printerInfo.charging && (
									<div className="flex justify-between">
										<span>Charging</span>
										<span className="font-medium text-amber-700">Unplug charger to print</span>
									</div>
								)}
								{printerInfo.cover === "open" && (
									<div className="flex justify-between">
										<span>Cover</span>
										<span className="font-medium text-red-600">Open</span>
									</div>
								)}
								{printerInfo.overheat === true && (
									<div className="flex justify-between">
										<span>Temperature</span>
										<span className="font-medium text-red-600">Overheated</span>
									</div>
								)}
								{printerInfo.ribbonError === true && (
									<div className="flex justify-between">
										<span>Ribbon</span>
										<span className="font-medium text-red-600">Ribbon error</span>
									</div>
								)}
								{printerInfo.consumableError === true && (
									<div className="flex justify-between">
										<span>Consumable</span>
										<span className="font-medium text-red-600">Check or replace roll</span>
									</div>
								)}
								{printerInfo.remainingLabels !== null && printerInfo.remainingLabels !== undefined && (
									<div className="flex justify-between">
										<span>Labels left</span>
										<span
											className={`font-medium ${
												printerInfo.remainingLabels === 0
													? "text-red-600"
													: printerInfo.remainingLabels <= 5
														? "text-amber-700"
														: "text-neutral-900"
											}`}>
											{printerInfo.remainingLabels}
										</span>
									</div>
								)}
								{printerInfo.paper && (
									<div className="flex justify-between">
										<span>Paper</span>
										<span className={`font-medium ${printerInfo.paper === "ok" ? "text-emerald-700" : "text-red-600"}`}>
											{printerInfo.paper === "ok" ? "Loaded" : "Out of paper"}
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
									<Button variant="outline" size="sm" className="flex-1" onClick={() => void refreshPrinterInfo()}>
										<RefreshCw className="h-3.5 w-3.5" /> Refresh
									</Button>
									<Button variant="destructive" size="sm" className="flex-1" onClick={() => void disconnect()}>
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
										onClick={() => void handleConnect("ble", false)}>
										<Bluetooth className="h-3.5 w-3.5" />
										{connecting ? "Connecting…" : "Connect Phomemo (BLE)"}
									</Button>
								)}
								{printerSupportsUsb && (
									<Button
										variant={bleAvailable && printerSupportsBle ? "outline" : "default"}
										size="sm"
										data-testid="connect-usb-btn"
										className="w-full"
										disabled={connecting || !usbAvailable}
										title={!usbAvailable ? "USB printing isn't supported in this browser" : undefined}
										onClick={() => void handleConnect("usb", false)}>
										<Usb className="h-3.5 w-3.5" />
										Connect via USB
									</Button>
								)}
								{printerSupportsBle && bleAvailable && (
									<Button
										variant="ghost"
										size="sm"
										className="w-full text-xs text-neutral-500"
										disabled={connecting}
										onClick={() => void handleConnect("ble", true)}>
										Show all Bluetooth devices…
									</Button>
								)}
							</div>
						)}
					</div>
				</AppPopover>

				{waitingForSheet && (
					<div
						data-testid="sheet-feed-prompt"
						className="flex items-center gap-1.5 rounded-md border border-amber-300 bg-amber-50 px-2 py-1 text-xs text-amber-900">
						<span>
							Insert sheet {waitingForSheet.nextCopy}/{waitingForSheet.totalCopies}
						</span>
						<button
							type="button"
							onClick={cancelSheetWait}
							className="cursor-pointer rounded bg-amber-200/80 px-1.5 py-0.5 text-xs font-medium hover:bg-amber-300">
							Cancel
						</button>
					</div>
				)}

				<Button
					variant="default"
					size="sm"
					data-testid="print-btn"
					disabled={printing || connecting}
					onClick={() => void handlePrint()}>
					<Printer className="h-3.5 w-3.5" />
					<span>
						{connecting
							? "Pairing…"
							: waitingForSheet
								? `Sheet ${waitingForSheet.nextCopy}/${waitingForSheet.totalCopies}`
								: printing
									? `${printProgress}%`
									: "Print"}
					</span>
				</Button>
			</div>

			<SaveDesignDialog open={saveOpen} onOpenChange={setSaveOpen} />
		</header>
	);
}
