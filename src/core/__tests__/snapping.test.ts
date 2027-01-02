import { describe, expect, it } from "vitest";
import type { LabelElement } from "../schemas/label";
import {
	calculateAutoWidthMm,
	clampElementToBounds,
	detectMoveSnap,
	detectResizeSnap,
	getElementBounds,
	getNextElementX,
	getSelectionBounds,
} from "../geometry/snapping";

function makeRect(id: string, x: number, y: number, width: number, height: number): LabelElement {
	return {
		id,
		type: "shape",
		shapeType: "polygon",
		x,
		y,
		width,
		height,
		rotation: 0,
		fill: "black",
		stroke: "none",
		strokeWidth: 2,
		cornerRadius: 0,
		sides: 4,
		points: 5,
	};
}

describe("geometry and snapping", () => {
	it("places new elements at the right edge of the rightmost item", () => {
		expect(getNextElementX([])).toBe(0);
		const items = [makeRect("a", 10, 0, 80, 96), makeRect("b", 120, 10, 50, 40)];
		expect(getNextElementX(items)).toBe(170);
	});

	it("computes continuous auto-width in mm clamped to limits", () => {
		expect(calculateAutoWidthMm([])).toBe(40);
		expect(calculateAutoWidthMm([makeRect("a", 0, 0, 40, 96)])).toBe(10); // min 10mm
		expect(calculateAutoWidthMm([makeRect("a", 0, 0, 480, 96)])).toBe(60); // 480px / 8 = 60mm
		expect(calculateAutoWidthMm([makeRect("a", 0, 0, 5000, 96)])).toBe(500); // max 500mm
	});

	it("snaps element edges to label boundaries and adjacent elements during move", () => {
		const neighbor = makeRect("other", 100, 0, 50, 96);
		const snapped = detectMoveSnap({
			x: 153,
			y: 3,
			width: 40,
			height: 60,
			excludeIds: ["moving"],
			elements: [neighbor],
			labelWidth: 320,
			labelHeight: 96,
			autoWidth: false,
		});

		expect(snapped.x).toBe(150); // aligned flush to neighbor.right
		expect(snapped.y).toBe(0); // aligned to label top
		expect(snapped.guides).toHaveLength(2);
	});

	it("snaps resizing handles to label edges and adjacent items", () => {
		const neighbor = makeRect("other", 200, 0, 40, 96);
		const res = detectResizeSnap({
			x: 50,
			y: 10,
			width: 147, // right = 197, within 6px of neighbor.left = 200
			height: 83, // bottom = 93, within 6px of labelHeight = 96
			handle: "se",
			excludeIds: ["resizing"],
			elements: [neighbor],
			labelWidth: 320,
			labelHeight: 96,
			autoWidth: false,
			minWidth: 20,
			minHeight: 16,
		});

		expect(res.width).toBe(150);
		expect(res.height).toBe(86);
		expect(res.guides).toContainEqual({ type: "vertical", position: 200 });
		expect(res.guides).toContainEqual({ type: "horizontal", position: 96 });
	});

	it("preserves aspect ratio when one or both axes snap during corner resize", () => {
		const xOnly = detectResizeSnap({
			x: 50,
			y: 10,
			width: 147, // right = 197, snaps to 200 -> width 150
			height: 75,
			handle: "se",
			excludeIds: ["resizing"],
			elements: [makeRect("other", 200, 0, 40, 96)],
			labelWidth: 320,
			labelHeight: 200,
			autoWidth: false,
			minWidth: 20,
			minHeight: 16,
			lockAspectRatio: true,
			aspectRatio: 2,
		});
		expect(xOnly.width).toBe(150);
		expect(xOnly.height).toBe(75);
		expect(xOnly.guides).toEqual([{ type: "vertical", position: 200 }]);

		const both = detectResizeSnap({
			x: 50,
			y: 10,
			width: 147, // right = 197 -> snaps to 200 (width 150)
			height: 83, // bottom = 93 -> snaps to 96 (height 86), dropped to keep AR=2
			handle: "se",
			excludeIds: ["resizing"],
			elements: [makeRect("other", 200, 0, 40, 96)],
			labelWidth: 320,
			labelHeight: 96,
			autoWidth: false,
			minWidth: 20,
			minHeight: 16,
			lockAspectRatio: true,
			aspectRatio: 2,
		});
		expect(both.width).toBe(150);
		expect(both.height).toBe(75);
		expect(both.guides).toEqual([{ type: "vertical", position: 200 }]);
	});

	it("omits dynamic label right/center snap in continuous auto-width mode", () => {
		const res = detectResizeSnap({
			x: 0,
			y: 0,
			width: 317, // right = 317, within 6px of labelWidth = 320
			height: 96,
			handle: "e",
			excludeIds: ["resizing"],
			elements: [],
			labelWidth: 320,
			labelHeight: 96,
			autoWidth: true,
			minWidth: 20,
			minHeight: 16,
		});

		expect(res.width).toBe(317);
		expect(res.guides).toHaveLength(0);
	});

	it("computes rotated AABB accurately", () => {
		const b = getElementBounds({ x: 0, y: 0, width: 100, height: 20, rotation: 90 });
		expect(b.width).toBeCloseTo(20, 5);
		expect(b.height).toBeCloseTo(100, 5);
		expect(b.centerX).toBeCloseTo(50, 5);
		expect(b.centerY).toBeCloseTo(10, 5);
	});

	it("clamps unrotated elements inside label bounds while allowing rightward continuous expansion and rotated corners", () => {
		// Unrotated in continuous mode: left/top/bottom clamped, right unrestricted
		const cont = clampElementToBounds({
			x: -20,
			y: 50,
			width: 100,
			height: 60,
			rotation: 0,
			labelWidth: 320,
			labelHeight: 96,
			autoWidth: true,
		});
		expect(cont.x).toBe(0);
		expect(cont.y).toBe(36);

		const contRight = clampElementToBounds({
			x: 500,
			y: 0,
			width: 100,
			height: 96,
			rotation: 0,
			labelWidth: 320,
			labelHeight: 96,
			autoWidth: true,
		});
		expect(contRight.x).toBe(500);

		// Unrotated in fixed mode: right clamped to labelWidth
		const fixed = clampElementToBounds({
			x: 280,
			y: -10,
			width: 100,
			height: 40,
			rotation: 0,
			labelWidth: 320,
			labelHeight: 96,
			autoWidth: false,
		});
		expect(fixed.x).toBe(220);
		expect(fixed.y).toBe(0);

		// Rotated element: center clamped inside label, allowing corners to extend past top/bottom
		const rotated = clampElementToBounds({
			x: 50,
			y: -10,
			width: 100,
			height: 96,
			rotation: 15,
			labelWidth: 320,
			labelHeight: 96,
			autoWidth: false,
		});
		expect(rotated.y).toBe(-10); // centerY = 38 is inside [0, 96], so corner poke-out is preserved
	});

	it("computes union bounding box for a multi-element selection", () => {
		expect(getSelectionBounds([])).toBeNull();
		const bounds = getSelectionBounds([makeRect("a", 10, 20, 40, 30), makeRect("b", 60, 10, 50, 70)]);
		expect(bounds).toEqual({
			left: 10,
			top: 10,
			right: 110,
			bottom: 80,
			centerX: 60,
			centerY: 45,
			width: 100,
			height: 70,
		});
	});
});
