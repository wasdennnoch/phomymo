import { beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { RouterProvider, createMemoryHistory } from "@tanstack/react-router";
import { toast } from "sonner";
import { usePrinterAlerts } from "@/hooks/usePrinterAlerts";
import { useDesignStore, getDefaultLabelSize } from "@/stores/useDesignStore";
import { useEditorStore } from "@/stores/useEditorStore";
import { DEFAULT_PRINT_SETTINGS, usePrinterStore } from "@/stores/usePrinterStore";
import { createAppRouter } from "@/router";
import { ElementInspector } from "../inspector/ElementInspector";
import { DesktopToolbar, MobileBottomBar } from "../toolbar/EditorToolbars";
import { SettingsPage } from "@/routes/SettingsPage";

describe("React UI components (jsdom)", () => {
	beforeEach(() => {
		localStorage.clear();
		useDesignStore.setState({
			elements: [],
			labelSize: getDefaultLabelSize(),
			currentDesignName: "Untitled Label",
			persistCurrentDesign: true,
		});
		useDesignStore.temporal.getState().clear();
		useEditorStore.setState({
			selectedIds: [],
			zoom: 1,
			panOffset: { x: 0, y: 0 },
			ditherPreview: false,
			alignmentGuides: [],
			editingTextId: null,
			mobileInspectorOpen: false,
		});
		usePrinterStore.setState({
			settings: { ...DEFAULT_PRINT_SETTINGS },
			connected: false,
			connecting: false,
			printing: false,
			printProgress: 0,
			deviceName: "",
		});
	});

	it("adds text via DesktopToolbar and displays text properties with Auto-fit ON by default", async () => {
		const user = userEvent.setup();
		render(
			<div>
				<DesktopToolbar onOpenImagePicker={() => {}} />
				<ElementInspector />
			</div>,
		);

		expect(screen.getByText(/Select an element on the canvas/i)).toBeInTheDocument();

		await user.click(screen.getByTestId("add-text-btn"));

		// Adding text immediately enters inline editing mode
		const createdId = useDesignStore.getState().elements[0].id;
		expect(useEditorStore.getState().editingTextId).toBe(createdId);

		const textarea = screen.getByLabelText<HTMLTextAreaElement>("Text");
		expect(textarea.value).toBe("Text");

		// Auto-fit & auto-width switches should both be checked by default
		const autoFit = screen.getByRole("switch", { name: /auto-fit text to box/i });
		expect(autoFit).toHaveAttribute("aria-checked", "true");
		const autoWidth = screen.getByRole("switch", { name: /auto-fit width to content/i });
		expect(autoWidth).toHaveAttribute("aria-checked", "true");
		expect(screen.getByLabelText("Font Size")).toBeDisabled();

		// Turning Auto-fit off enables manual font size input
		await user.click(autoFit);
		expect(autoFit).toHaveAttribute("aria-checked", "false");
		expect(screen.getByLabelText("Font Size")).not.toBeDisabled();

		// Updating text updates the Zustand store
		await user.clear(textarea);
		await user.type(textarea, "SPICES");
		const el = useDesignStore.getState().elements[0];
		expect(el.type === "text" && el.text).toBe("SPICES");
	});

	it("shows P12 1-3 density scale, density test, label size, mm margins, and updates store", () => {
		render(<SettingsPage />);

		expect(screen.getByTestId("density-value")).toHaveTextContent("2 / 3");
		expect(screen.getByTestId("density-value")).toHaveTextContent("Normal");
		expect(screen.getByTestId("density-test-btn")).toBeInTheDocument();
		expect(screen.getByRole("switch", { name: /feed after print/i })).toHaveAttribute("aria-checked", "true");

		const leadInput = screen.getByLabelText<HTMLInputElement>(/gap before print/i);
		fireEvent.change(leadInput, { target: { value: "3" } });
		expect(usePrinterStore.getState().settings.leadMarginMm).toBe(3);

		const trailInput = screen.getByLabelText<HTMLInputElement>(/gap after print/i);
		fireEvent.change(trailInput, { target: { value: "6" } });
		expect(usePrinterStore.getState().settings.trailMarginMm).toBe(6);

		const copiesInput = screen.getByLabelText<HTMLInputElement>("Copies");
		fireEvent.change(copiesInput, { target: { value: "3" } });
		expect(usePrinterStore.getState().settings.copies).toBe(3);
	});

	it("exposes both Undo and Redo in MobileBottomBar", async () => {
		const user = userEvent.setup();
		render(<MobileBottomBar onOpenImagePicker={() => {}} />);

		const undoBtn = screen.getByTestId("mobile-undo-btn");
		const redoBtn = screen.getByTestId("mobile-redo-btn");
		expect(undoBtn).toBeDisabled();
		expect(redoBtn).toBeDisabled();

		act(() => {
			useDesignStore.getState().addShape("polygon", { sides: 4 });
		});
		expect(useDesignStore.getState().elements).toHaveLength(1);
		expect(undoBtn).not.toBeDisabled();

		await user.click(undoBtn);
		expect(useDesignStore.getState().elements).toHaveLength(0);
		expect(redoBtn).not.toBeDisabled();

		await user.click(redoBtn);
		expect(useDesignStore.getState().elements).toHaveLength(1);
	});

	it("switches printer profiles in Settings, updates density scale and label presets, and toggles auto-detect", async () => {
		const user = userEvent.setup();
		render(<SettingsPage />);

		// Auto-detect switch is ON by default and persists to store
		const autoDetectSwitch = screen.getByRole("switch", { name: /auto-detect printer on connect/i });
		expect(autoDetectSwitch).toHaveAttribute("aria-checked", "true");
		await user.click(autoDetectSwitch);
		expect(usePrinterStore.getState().settings.autoDetectPrinter).toBe(false);

		// Switch printer from P12 to M110 -> 1-3 density, 40x30 default label, no lead-margin input, media sensor visible
		expect(screen.queryByRole("combobox", { name: /media sensor/i })).not.toBeInTheDocument();
		act(() => {
			usePrinterStore.getState().selectPrinter("m110");
		});

		expect(screen.getByTestId("density-value")).toHaveTextContent("2 / 3");
		expect(screen.queryByLabelText(/gap before print/i)).not.toBeInTheDocument();
		expect(screen.getByRole("combobox", { name: /media sensor/i })).toBeInTheDocument();
		expect(useDesignStore.getState().labelSize.autoWidth).toBe(false);
		expect(useDesignStore.getState().labelSize.presetId).toBe("40x30");

		// Switch to M02 (supports feed/trail gap, no lead margin)
		act(() => {
			usePrinterStore.getState().selectPrinter("m02");
		});
		expect(screen.queryByLabelText(/gap before print/i)).not.toBeInTheDocument();
		expect(screen.getByLabelText(/gap after print/i)).toBeInTheDocument();
	});

	it("allows clearing, backspacing, and typing multi-digit custom label sizes without snapping back", async () => {
		const user = userEvent.setup();
		act(() => {
			useDesignStore.getState().setCustomLabelSize(40, 12);
		});

		render(<SettingsPage />);
		const widthInput = screen.getByLabelText<HTMLInputElement>(/custom width/i);
		expect(widthInput.value).toBe("40");

		// Clearing and typing a single digit below min (10) must NOT snap back to 40
		await user.clear(widthInput);
		expect(widthInput.value).toBe("");
		await user.type(widthInput, "2");
		expect(widthInput.value).toBe("2");
		expect(useDesignStore.getState().labelSize.widthMm).toBe(40);

		// Completing the number commits immediately
		await user.type(widthInput, "5");
		expect(widthInput.value).toBe("25");
		expect(useDesignStore.getState().labelSize.widthMm).toBe(25);

		// Blurring an out-of-range value clamps to min (10)
		await user.clear(widthInput);
		await user.type(widthInput, "5");
		await user.tab();
		expect(widthInput.value).toBe("10");
		expect(useDesignStore.getState().labelSize.widthMm).toBe(10);
	});

	it("allows clearing and typing multi-digit numbers in ElementInspector without snapping back", async () => {
		const user = userEvent.setup();
		act(() => {
			const id = useDesignStore.getState().addText({ autoScale: false, autoWidth: false, fontSize: 32, width: 120 });
			useEditorStore.getState().select([id]);
		});

		render(<ElementInspector />);

		const fontInput = screen.getByLabelText<HTMLInputElement>("Font Size");
		expect(fontInput.value).toBe("32");

		await user.clear(fontInput);
		expect(fontInput.value).toBe("");
		await user.type(fontInput, "4");
		expect(fontInput.value).toBe("4");
		// Still below min (6), so store remains 32 until finished or blurred
		const firstEl = useDesignStore.getState().elements[0];
		expect(firstEl.type === "text" && firstEl.fontSize).toBe(32);

		await user.type(fontInput, "8");
		expect(fontInput.value).toBe("48");
		const updatedEl = useDesignStore.getState().elements[0];
		expect(updatedEl.type === "text" && updatedEl.fontSize).toBe(48);

		const widthInput = screen.getByLabelText<HTMLInputElement>("Width");
		await user.clear(widthInput);
		expect(widthInput.value).toBe("");
		await user.type(widthInput, "180");
		expect(widthInput.value).toBe("180");
		expect(useDesignStore.getState().elements[0].width).toBe(180);
	});

	it("surfaces ribbon error, charging state, low battery, and charging interlock in Settings", () => {
		usePrinterStore.setState({
			connected: true,
			deviceName: "P831-1234",
			transportKind: "ble",
			printerInfo: {
				battery: 5,
				paper: "ok",
				firmware: "1.0.0",
				serial: "Q31612345678901",
				cover: "closed",
				overheat: false,
				ribbonError: true,
				charging: true,
				noPrintWhileCharging: true,
			},
		});

		render(<SettingsPage />);
		expect(screen.getByText("5% (Charging)")).toBeInTheDocument();
		expect(screen.getByText(/ribbon error detected/i)).toBeInTheDocument();
		expect(screen.getByText(/unplug the charger before printing/i)).toBeInTheDocument();
	});

	it("shows print speed and calibration controls only on supported printers", () => {
		usePrinterStore.getState().selectPrinter("p12");
		const { rerender } = render(<SettingsPage />);
		expect(screen.queryByRole("combobox", { name: "Print speed" })).not.toBeInTheDocument();
		expect(screen.queryByTestId("calibrate-label-btn")).not.toBeInTheDocument();
		expect(screen.queryByTestId("self-test-btn")).not.toBeInTheDocument();

		act(() => {
			usePrinterStore.getState().selectPrinter("pm241");
		});
		rerender(<SettingsPage />);
		expect(screen.getByRole("combobox", { name: "Print speed" })).toBeInTheDocument();
		expect(screen.getByLabelText(/feed offset/i)).toBeInTheDocument();
		expect(screen.getByTestId("calibrate-label-btn")).toBeInTheDocument();
		expect(screen.getByTestId("self-test-btn")).toBeInTheDocument();
	});

	it("toggles mirror print setting from Settings", async () => {
		const user = userEvent.setup();
		render(<SettingsPage />);

		const mirrorSwitch = screen.getByRole("switch", { name: "Mirror print" });
		expect(mirrorSwitch).toHaveAttribute("aria-checked", "false");

		await user.click(mirrorSwitch);
		expect(usePrinterStore.getState().settings.mirrorPrint).toBe(true);
	});

	it("conditionally shows laminated cutter, TSPL post-print, A4 anti-crease, and auto power-off controls", () => {
		usePrinterStore.getState().selectPrinter("p12");
		const { rerender } = render(<SettingsPage />);
		expect(screen.queryByRole("switch", { name: "Auto-cut" })).not.toBeInTheDocument();
		expect(screen.queryByRole("combobox", { name: "Print method" })).not.toBeInTheDocument();
		expect(screen.queryByRole("combobox", { name: "Anti-crease" })).not.toBeInTheDocument();

		act(() => {
			usePrinterStore.getState().selectPrinter("d480bt");
		});
		rerender(<SettingsPage />);
		expect(screen.getByRole("switch", { name: "Auto-cut" })).toBeInTheDocument();
		expect(screen.getByRole("switch", { name: "Half-cut" })).toBeInTheDocument();
		expect(screen.getByRole("switch", { name: "Chain print" })).toBeInTheDocument();

		act(() => {
			usePrinterStore.getState().selectPrinter("t200");
		});
		rerender(<SettingsPage />);
		expect(screen.getByRole("combobox", { name: "Print method" })).toBeInTheDocument();
		expect(screen.getByRole("combobox", { name: "After print" })).toBeInTheDocument();

		act(() => {
			usePrinterStore.getState().selectPrinter("tp81");
			usePrinterStore.setState({
				connected: true,
				deviceName: "TP81-1234",
				transportKind: "ble",
				printerInfo: {
					battery: 80,
					paper: "ok",
					firmware: "1.0.0",
					serial: "Q26212345678901",
					cover: "closed",
					overheat: false,
					autoPowerOffMinutes: 30,
				},
			});
		});
		rerender(<SettingsPage />);
		expect(screen.getByRole("combobox", { name: "Anti-crease" })).toBeInTheDocument();
		expect(screen.getByRole("switch", { name: "Paper sensor" })).toBeInTheDocument();
		expect(screen.getByRole("combobox", { name: "Auto power-off" })).toBeInTheDocument();
	});

	it("renders RFID remaining label count, roll ID, and consumable error in Settings", () => {
		usePrinterStore.setState({
			connected: true,
			deviceName: "M110-1234",
			transportKind: "ble",
			printerInfo: {
				battery: 90,
				paper: "ok",
				firmware: "1.0.0",
				serial: "Q75912345678901",
				cover: "closed",
				overheat: false,
				remainingLabels: 42,
				consumableId: "00123",
				consumableError: true,
			},
		});

		render(<SettingsPage />);
		expect(screen.getByText("42")).toBeInTheDocument();
		expect(screen.getByText("00123")).toBeInTheDocument();
		expect(screen.getByText(/consumable error detected/i)).toBeInTheDocument();
	});

	it("fires live toasts once per hardware fault transition and suppresses paper-out during sheet wait", () => {
		const errorSpy = vi.spyOn(toast, "error").mockImplementation(() => "id");
		const warnSpy = vi.spyOn(toast, "warning").mockImplementation(() => "id");

		function AlertHarness() {
			usePrinterAlerts();
			return null;
		}

		try {
			render(<AlertHarness />);
			const baseInfo = {
				battery: 80,
				paper: "ok" as const,
				firmware: "1.0.0",
				serial: "Q037",
				cover: "closed" as const,
				overheat: false,
			};

			// Transitioning into overheat & ribbon error while connected fires error toasts
			act(() => {
				usePrinterStore.setState({
					connected: true,
					printerInfo: { ...baseInfo, overheat: true, ribbonError: true },
				});
			});
			expect(errorSpy).toHaveBeenCalledWith("Print head is overheated", { id: "Print head is overheated" });
			expect(errorSpy).toHaveBeenCalledWith("Ribbon error detected", { id: "Ribbon error detected" });

			// Unrelated status update must not re-fire existing faults
			errorSpy.mockClear();
			act(() => {
				usePrinterStore.setState({
					printerInfo: { ...baseInfo, overheat: true, ribbonError: true, battery: 75 },
				});
			});
			expect(errorSpy).not.toHaveBeenCalled();

			// Low battery fires a warning toast
			act(() => {
				usePrinterStore.setState({
					printerInfo: { ...baseInfo, battery: 5 },
				});
			});
			expect(warnSpy).toHaveBeenCalledWith("Printer battery low (5%)", { id: "printer-low-battery" });

			// Paper-out while waitingForSheet is suppressed
			errorSpy.mockClear();
			act(() => {
				usePrinterStore.setState({
					waitingForSheet: { nextCopy: 2, totalCopies: 2 },
					printerInfo: { ...baseInfo, paper: "out" },
				});
			});
			expect(errorSpy).not.toHaveBeenCalled();
		} finally {
			errorSpy.mockRestore();
			warnSpy.mockRestore();
		}
	});

	it("opens the Open-Source Licenses dialog from Settings with Phomymo and third-party licenses", async () => {
		const user = userEvent.setup();
		render(<SettingsPage />);

		await user.click(screen.getByRole("button", { name: /open-source licenses/i }));
		expect(screen.getByRole("dialog")).toBeInTheDocument();
		expect(screen.getByText(/MIT License/i)).toBeInTheDocument();
		expect(screen.getByText(/SIL OPEN FONT LICENSE/i)).toBeInTheDocument();
	});

	it("groups Barcode/QR/Image into a mobile overflow menu and exposes Clear on mobile and desktop", async () => {
		const user = userEvent.setup();
		const openImagePicker = vi.fn();
		render(
			<div>
				<DesktopToolbar onOpenImagePicker={openImagePicker} />
				<MobileBottomBar onOpenImagePicker={openImagePicker} />
			</div>,
		);

		expect(screen.getByTestId("desktop-clear-btn")).toBeDisabled();
		expect(screen.getByTestId("mobile-clear-btn")).toBeDisabled();

		// Open mobile overflow menu -> Barcode, QR Code, Image are inside
		fireEvent.click(screen.getByRole("button", { name: /more insert options/i }));
		expect(screen.getByRole("menuitem", { name: "Barcode" })).toBeInTheDocument();
		expect(screen.getByRole("menuitem", { name: "QR Code" })).toBeInTheDocument();
		expect(screen.getByRole("menuitem", { name: "Image" })).toBeInTheDocument();

		fireEvent.click(screen.getByRole("menuitem", { name: "QR Code" }));
		expect(useDesignStore.getState().elements).toHaveLength(1);

		// Deselect so mobile default bar is shown, then Clear via mobile button
		act(() => {
			useEditorStore.getState().clearSelection();
		});
		expect(screen.getByTestId("mobile-clear-btn")).toBeEnabled();
		await user.click(screen.getByTestId("mobile-clear-btn"));
		expect(useDesignStore.getState().elements).toHaveLength(0);
	});

	it("toggles persisting the current design across reloads from Settings", async () => {
		const user = userEvent.setup();
		render(<SettingsPage />);

		const persistSwitch = screen.getByRole("switch", { name: /keep current design across reloads/i });
		expect(persistSwitch).toHaveAttribute("aria-checked", "true");

		await user.click(persistSwitch);
		expect(useDesignStore.getState().persistCurrentDesign).toBe(false);
	});

	it("renders styled 404 page with a link back to the editor for unknown routes", async () => {
		const router = createAppRouter();
		router.update({ history: createMemoryHistory({ initialEntries: ["/does-not-exist"] }) });
		await router.load();

		render(<RouterProvider router={router} />);
		expect(screen.getByRole("heading", { name: /page not found/i })).toBeInTheDocument();
		expect(screen.getByRole("link", { name: /back to editor/i })).toHaveAttribute("href", "/");
	});
});
