import { beforeEach, describe, expect, it } from "vitest";
import { PX_PER_MM } from "@/core/schemas/label";
import { getDefaultPrinter } from "@/core/printers/registry";
import { useDesignStore, getDefaultLabelSize } from "../useDesignStore";

const p12PrinterDefinition = getDefaultPrinter().definition;

describe("useDesignStore", () => {
	beforeEach(() => {
		localStorage.clear();
		useDesignStore.setState({
			elements: [],
			labelSize: getDefaultLabelSize(),
			currentDesignName: "Untitled Label",
			newElementPlacement: "auto",
			persistCurrentDesign: true,
			labelBackgroundColor: "#ffffff",
		});
		useDesignStore.temporal.getState().clear();
	});

	it("defaults to P12 Continuous 12mm auto-width mode", () => {
		const { labelSize } = useDesignStore.getState();
		expect(labelSize.mode).toBe("continuous");
		expect(labelSize.autoWidth).toBe(true);
		expect(labelSize.heightMm).toBe(12);
	});

	it("adds text with autoScale ON, full label height (96px), y=0, and rightmost placement", () => {
		const store = useDesignStore.getState();
		const id1 = store.addText({ text: "First" });
		const id2 = store.addText({ text: "Second" });

		const [first, second] = useDesignStore.getState().elements;
		expect(first.id).toBe(id1);
		expect(first.type).toBe("text");
		if (first.type === "text") {
			expect(first.autoScale).toBe(true);
			expect(first.y).toBe(0);
			expect(first.height).toBe(12 * PX_PER_MM); // 96px
			expect(first.x).toBe(0);
		}

		expect(second.id).toBe(id2);
		expect(second.x).toBe(first.x + first.width);
	});

	it("grows and shrinks continuous label width automatically as elements change", () => {
		const store = useDesignStore.getState();
		const id1 = store.addText({ width: 150 }); // 150px -> 19mm
		expect(useDesignStore.getState().labelSize.widthMm).toBe(Math.ceil(150 / PX_PER_MM));

		store.updateElement(id1, { width: 480 }); // 480px -> 60mm
		expect(useDesignStore.getState().labelSize.widthMm).toBe(60);

		store.deleteElements([id1]); // empty -> default 40mm
		expect(useDesignStore.getState().labelSize.widthMm).toBe(40);
	});

	it("supports fixed presets without auto-resizing label width", () => {
		const preset40 = p12PrinterDefinition.presets.find(p => p.id === "40x12")!;
		useDesignStore.getState().setLabelPreset(preset40);
		useDesignStore.getState().addText({ width: 500 });

		const { labelSize } = useDesignStore.getState();
		expect(labelSize.autoWidth).toBe(false);
		expect(labelSize.widthMm).toBe(40);
	});

	it("supports undo and redo via Zundo temporal middleware", () => {
		const id = useDesignStore.getState().addText({ text: "Hello" });
		expect(useDesignStore.getState().elements).toHaveLength(1);

		useDesignStore.getState().updateElement(id, { text: "Updated" });
		const updated = useDesignStore.getState().elements[0];
		expect(updated.type === "text" && updated.text).toBe("Updated");

		useDesignStore.temporal.getState().undo();
		const undone = useDesignStore.getState().elements[0];
		expect(undone.type === "text" && undone.text).toBe("Hello");

		useDesignStore.temporal.getState().undo();
		expect(useDesignStore.getState().elements).toHaveLength(0);

		useDesignStore.temporal.getState().redo();
		expect(useDesignStore.getState().elements).toHaveLength(1);
	});

	it("reorders layers cleanly", () => {
		const a = useDesignStore.getState().addShape("polygon", { sides: 4 });
		const b = useDesignStore.getState().addShape("ellipse");
		const c = useDesignStore.getState().addShape("polygon", { sides: 3, cornerRadius: 0 });

		useDesignStore.getState().reorderElement(a, "forward");
		expect(useDesignStore.getState().elements.map(e => e.id)).toEqual([b, a, c]);

		useDesignStore.getState().reorderElement(c, "back");
		expect(useDesignStore.getState().elements.map(e => e.id)).toEqual([c, b, a]);
	});

	it("defaults QR code URL to https://example.com, full height, strictly square, and clamps to bounds", () => {
		const qrId = useDesignStore.getState().addQr();
		const qr = useDesignStore.getState().elements[0];
		expect(qr.type === "qr" && qr.qrData).toBe("https://example.com");
		expect(qr.y).toBe(0);
		expect(qr.width).toBe(96);
		expect(qr.height).toBe(96);

		// Attempting to resize only width keeps QR strictly square
		useDesignStore.getState().updateElement(qrId, { width: 64 });
		const resizedQr = useDesignStore.getState().elements[0];
		expect(resizedQr.width).toBe(64);
		expect(resizedQr.height).toBe(64);

		// Attempt to move past left and bottom edges -> clamped to bounds
		useDesignStore.getState().updateElement(qrId, { x: -30, y: 50 });
		const clamped = useDesignStore.getState().elements[0];
		expect(clamped.x).toBe(0);
		expect(clamped.y).toBe(96 - clamped.height);
	});

	it("defaults 4-sided polygon shape to outlined no-fill with cornerRadius 8 and enforces locked image aspect ratio", () => {
		const shapeId = useDesignStore.getState().addShape("polygon", { sides: 4 });
		const shape = useDesignStore.getState().elements.find(e => e.id === shapeId)!;
		expect(shape.type).toBe("shape");
		if (shape.type === "shape") {
			expect(shape.shapeType).toBe("polygon");
			expect(shape.sides).toBe(4);
			expect(shape.fill).toBe("none");
			expect(shape.stroke).toBe("black");
			expect(shape.cornerRadius).toBe(8);
		}

		const imgId = useDesignStore.getState().addImage("data:image/png;base64,AA==", 200, 100);
		const img = useDesignStore.getState().elements.find(e => e.id === imgId)!;
		expect(img.width).toBe(192); // 96 * (200/100)
		expect(img.height).toBe(96);

		// Locked by default: changing height scales width proportionally
		useDesignStore.getState().updateElement(imgId, { height: 50 });
		const locked = useDesignStore.getState().elements.find(e => e.id === imgId)!;
		expect(locked.height).toBe(50);
		expect(locked.width).toBe(100);

		// Unlocking allows independent stretching
		useDesignStore.getState().updateElement(imgId, { lockAspectRatio: false });
		useDesignStore.getState().updateElement(imgId, { width: 160 });
		const unlocked = useDesignStore.getState().elements.find(e => e.id === imgId)!;
		expect(unlocked.width).toBe(160);
		expect(unlocked.height).toBe(50);
	});

	it("caps default element height at 16mm (128px) and stacks vertically in auto mode on tall labels", () => {
		useDesignStore.getState().setLabelPreset({
			id: "102x152",
			label: '102 × 152 mm (4×6")',
			widthMm: 102,
			heightMm: 152,
			shape: "rect",
			continuous: false,
			autoWidth: false,
		});

		const textId = useDesignStore.getState().addText({ width: 200 });
		const qrId = useDesignStore.getState().addQr();
		const elements = useDesignStore.getState().elements;
		const text = elements.find(e => e.id === textId)!;
		const qr = elements.find(e => e.id === qrId)!;

		expect(text.height).toBe(16 * PX_PER_MM);
		expect(text.y).toBe(0);
		expect(text.x).toBe(Math.round((102 * PX_PER_MM - 200) / 2));

		expect(qr.width).toBe(16 * PX_PER_MM);
		expect(qr.height).toBe(16 * PX_PER_MM);
		expect(qr.y).toBe(16 * PX_PER_MM);
		expect(qr.x).toBe(Math.round((102 * PX_PER_MM - 16 * PX_PER_MM) / 2));

		// Switching placement to 'center' places the next element centered on the label
		useDesignStore.getState().setNewElementPlacement("center");
		const centeredId = useDesignStore.getState().addQr();
		const centered = useDesignStore.getState().elements.find(e => e.id === centeredId)!;
		expect(centered.x).toBe(Math.round((102 * PX_PER_MM - 16 * PX_PER_MM) / 2));
		expect(centered.y).toBe(Math.round((152 * PX_PER_MM - 16 * PX_PER_MM) / 2));

		// Explicit 'right' mode places next element to the right even on tall labels
		useDesignStore.getState().setNewElementPlacement("right");
		const rightId = useDesignStore.getState().addShape("polygon", { sides: 5 });
		const rightEl = useDesignStore.getState().elements.find(e => e.id === rightId)!;
		expect(rightEl.x).toBe(Math.round((102 * PX_PER_MM - 200) / 2) + 200);
		expect(rightEl.type === "shape" && rightEl.shapeType === "polygon" && rightEl.sides === 5).toBe(true);
	});

	it("persists current design elements and name to localStorage and restores on rehydrate", async () => {
		useDesignStore.getState().setDesignName("Workshop Bin");
		useDesignStore.getState().addText({ text: "M4 Bolts", width: 200 });
		useDesignStore.getState().addQr({ qrData: "https://example.org" });

		// Simulate a fresh page load by resetting in-memory state (without touching localStorage) and rehydrating
		const snapshot = localStorage.getItem("phomymo-label-size-v2");
		expect(snapshot).not.toBeNull();
		useDesignStore.setState({
			elements: [],
			currentDesignName: "Untitled Label",
			labelSize: getDefaultLabelSize(),
		});
		localStorage.setItem("phomymo-label-size-v2", snapshot!);

		await useDesignStore.persist.rehydrate();
		expect(useDesignStore.getState().currentDesignName).toBe("Workshop Bin");
		expect(useDesignStore.getState().elements).toHaveLength(2);
		expect(useDesignStore.getState().elements[0].type).toBe("text");

		// Invalid persisted image URL is safely rejected without breaking labelSize restore
		useDesignStore.setState({ elements: [], labelSize: getDefaultLabelSize() });
		localStorage.setItem(
			"phomymo-label-size-v2",
			JSON.stringify({
				state: {
					elements: [
						{
							id: "bad-img",
							type: "image",
							x: 0,
							y: 0,
							width: 40,
							height: 40,
							imageData: "https://tracker.example/evil.png",
							naturalWidth: 1,
							naturalHeight: 1,
						},
					],
					labelSize: { mode: "custom", widthMm: 50, heightMm: 25, continuous: false, autoWidth: false },
				},
				version: 0,
			}),
		);
		await useDesignStore.persist.rehydrate();
		expect(useDesignStore.getState().elements).toEqual([]);
		expect(useDesignStore.getState().labelSize.widthMm).toBe(50);
	});

	it("clears persisted draft and skips restoring elements when persistCurrentDesign is disabled", async () => {
		const readStoredState = () =>
			(
				JSON.parse(localStorage.getItem("phomymo-label-size-v2")!) as {
					state: {
						persistCurrentDesign?: boolean;
						elements?: unknown[];
						currentDesignName?: string;
					};
				}
			).state;

		useDesignStore.getState().setDesignName("Draft");
		useDesignStore.getState().addText({ text: "Temp", width: 120 });
		expect(readStoredState().elements).toHaveLength(1);

		useDesignStore.getState().setPersistCurrentDesign(false);
		const stored = readStoredState();
		expect(stored.persistCurrentDesign).toBe(false);
		expect(stored.elements).toBeUndefined();
		expect(stored.currentDesignName).toBeUndefined();

		// Even if localStorage still contains elements alongside persistCurrentDesign: false, rehydrate ignores them
		useDesignStore.setState({
			elements: [],
			currentDesignName: "Untitled Label",
			labelSize: getDefaultLabelSize(),
			persistCurrentDesign: true,
		});
		localStorage.setItem(
			"phomymo-label-size-v2",
			JSON.stringify({
				state: {
					persistCurrentDesign: false,
					currentDesignName: "Stale",
					elements: [{ id: "1", type: "text", x: 0, y: 0, width: 100, height: 40, text: "Stale" }],
					labelSize: { mode: "custom", widthMm: 60, heightMm: 20, continuous: false, autoWidth: false },
				},
				version: 0,
			}),
		);
		await useDesignStore.persist.rehydrate();
		expect(useDesignStore.getState().persistCurrentDesign).toBe(false);
		expect(useDesignStore.getState().elements).toEqual([]);
		expect(useDesignStore.getState().currentDesignName).toBe("Untitled Label");
		expect(useDesignStore.getState().labelSize.widthMm).toBe(60);
	});

	it("defaults labelBackgroundColor to white, validates hex values, and persists valid colors", async () => {
		expect(useDesignStore.getState().labelBackgroundColor).toBe("#ffffff");
		useDesignStore.getState().setLabelBackgroundColor("#FDBA74");
		expect(useDesignStore.getState().labelBackgroundColor).toBe("#fdba74");

		useDesignStore.getState().setLabelBackgroundColor("not-a-color");
		expect(useDesignStore.getState().labelBackgroundColor).toBe("#fdba74");

		const snapshot = localStorage.getItem("phomymo-label-size-v2");
		useDesignStore.setState({ labelBackgroundColor: "#ffffff" });
		localStorage.setItem("phomymo-label-size-v2", snapshot!);
		await useDesignStore.persist.rehydrate();
		expect(useDesignStore.getState().labelBackgroundColor).toBe("#fdba74");
	});
});
