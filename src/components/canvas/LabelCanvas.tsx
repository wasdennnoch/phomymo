import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Konva from "konva";
import { Ellipse, Group, Image as KonvaImage, Layer, Line, Rect, Stage, Transformer } from "react-konva";
import { ELEMENT_MIN_SIZES, LABEL_LIMITS, PX_PER_MM, type LabelElement, type TextElement } from "@/core/schemas/label";
import {
	clampElementToBounds,
	detectMoveSnap,
	detectResizeSnap,
	getSelectionBounds,
	type Bounds,
	type ResizeHandle,
} from "@/core/geometry/snapping";
import { classifyWheelGesture } from "@/core/geometry/wheel";
import { getPrinterDriver } from "@/core/printers/registry";
import { renderDitherPreviewCanvas } from "@/core/rendering/rasterizer";
import { useFontsLoadedVersion } from "@/hooks/useFontsLoaded";
import { useDesignStore } from "@/stores/useDesignStore";
import { clampZoom, useEditorStore } from "@/stores/useEditorStore";
import { usePrinterStore } from "@/stores/usePrinterStore";
import { ElementNode, type ElementGeometryOverride } from "./ElementNode";
import { InlineTextEditor } from "./InlineTextEditor";
import { ZoomControls } from "./ZoomControls";

Konva.hitOnDragEnabled = true;

const CORNER_ANCHORS = ["top-left", "top-right", "bottom-left", "bottom-right"];
const ALL_ANCHORS = [
	"top-left",
	"top-center",
	"top-right",
	"middle-right",
	"bottom-right",
	"bottom-center",
	"bottom-left",
	"middle-left",
];
const ROTATION_SNAPS = [0, 45, 90, 135, 180, 225, 270, 315];

interface GroupDragState {
	leadId: string;
	startBounds: Bounds;
	startPositions: Map<string, { x: number; y: number; cx: number; cy: number }>;
	remainingEndIds: Set<string>;
}

const ANCHOR_TO_HANDLE: Partial<Record<string, ResizeHandle>> = {
	"top-left": "nw",
	"top-center": "n",
	"top-right": "ne",
	"middle-right": "e",
	"bottom-right": "se",
	"bottom-center": "s",
	"bottom-left": "sw",
	"middle-left": "w",
};

interface PinchState {
	startDist: number;
	startZoom: number;
	startWorldX: number;
	startWorldY: number;
}

interface PanState {
	startClientX: number;
	startClientY: number;
	startPanX: number;
	startPanY: number;
	moved: boolean;
	deselectOnClick: boolean;
}

function getTouchDistance(t1: Touch, t2: Touch): number {
	return Math.hypot(t2.clientX - t1.clientX, t2.clientY - t1.clientY);
}

function getTouchMidpoint(t1: Touch, t2: Touch, rect: DOMRect): { x: number; y: number } {
	return {
		x: (t1.clientX + t2.clientX) / 2 - rect.left,
		y: (t1.clientY + t2.clientY) / 2 - rect.top,
	};
}

export function LabelCanvas() {
	const containerRef = useRef<HTMLDivElement | null>(null);
	const stageRef = useRef<Konva.Stage | null>(null);
	const transformerRef = useRef<Konva.Transformer | null>(null);
	const nodeMapRef = useRef<Map<string, Konva.Group>>(new Map());

	const [stageSize, setStageSize] = useState({ width: 0, height: 0 });
	const [spacePressed, setSpacePressed] = useState(false);
	const [isTouchDevice] = useState(
		() => typeof window !== "undefined" && ("ontouchstart" in window || navigator.maxTouchPoints > 0),
	);
	const [liveOverrides, setLiveOverrides] = useState<Partial<Record<string, ElementGeometryOverride>>>({});
	const liveOverridesRef = useRef<Partial<Record<string, ElementGeometryOverride>>>({});

	const pinchRef = useRef<PinchState | null>(null);
	const blockSingleTouchRef = useRef(false);
	const panRef = useRef<PanState | null>(null);
	const dragOriginRef = useRef<Map<string, { x: number; y: number }>>(new Map());
	const groupDragRef = useRef<GroupDragState | null>(null);

	const elements = useDesignStore(s => s.elements);
	const labelSize = useDesignStore(s => s.labelSize);
	const constrainToBounds = useDesignStore(s => s.constrainToBounds);
	const labelBackgroundColor = useDesignStore(s => s.labelBackgroundColor);
	const updateElement = useDesignStore(s => s.updateElement);
	const updateElements = useDesignStore(s => s.updateElements);
	const remeasureAutoWidthText = useDesignStore(s => s.remeasureAutoWidthText);
	const fontsVersion = useFontsLoadedVersion();

	const selectedIds = useEditorStore(s => s.selectedIds);
	const zoom = useEditorStore(s => s.zoom);
	const panOffset = useEditorStore(s => s.panOffset);
	const ditherPreview = useEditorStore(s => s.ditherPreview);
	const alignmentGuides = useEditorStore(s => s.alignmentGuides);
	const editingTextId = useEditorStore(s => s.editingTextId);
	const select = useEditorStore(s => s.select);
	const toggleSelect = useEditorStore(s => s.toggleSelect);
	const clearSelection = useEditorStore(s => s.clearSelection);
	const setViewport = useEditorStore(s => s.setViewport);
	const setPanOffset = useEditorStore(s => s.setPanOffset);
	const setAlignmentGuides = useEditorStore(s => s.setAlignmentGuides);
	const setEditingTextId = useEditorStore(s => s.setEditingTextId);

	const labelWidth = labelSize.widthMm * PX_PER_MM;
	const labelHeight = labelSize.heightMm * PX_PER_MM;

	// Keep label left edge stationary on screen when Continuous auto-width grows/shrinks.
	const prevLabelWidthRef = useRef(labelWidth);
	useEffect(() => {
		const prev = prevLabelWidthRef.current;
		prevLabelWidthRef.current = labelWidth;
		if (prev !== labelWidth && labelSize.autoWidth) {
			const currentZoom = useEditorStore.getState().zoom;
			const currentPan = useEditorStore.getState().panOffset;
			const deltaX = ((labelWidth - prev) * currentZoom) / 2;
			setPanOffset({ x: currentPan.x + deltaX, y: currentPan.y });
		}
	}, [labelWidth, labelSize.autoWidth, setPanOffset]);

	// Measure viewport container dynamically
	useEffect(() => {
		const container = containerRef.current;
		if (!container) return;

		const update = () => {
			const rect = container.getBoundingClientRect();
			if (rect.width > 0 && rect.height > 0) {
				setStageSize({ width: Math.round(rect.width), height: Math.round(rect.height) });
			}
		};
		update();
		const observer = new ResizeObserver(update);
		observer.observe(container);
		return () => observer.disconnect();
	}, []);

	// Auto-fit zoom on initial viewport measurement and whenever the label size/preset changes
	// (ignoring live autoWidth growth/shrink while editing continuous tape).
	const lastFittedKeyRef = useRef<string | null>(null);
	const fitToViewport = useCallback(() => {
		const padX = stageSize.width < 640 ? 40 : 96;
		const padY = stageSize.height < 500 ? 64 : 112;
		const availW = Math.max(120, stageSize.width - padX);
		const availH = Math.max(80, stageSize.height - padY);
		const fitZoom = clampZoom(Math.min(availW / labelWidth, availH / labelHeight, 2.5));
		setViewport(fitZoom, { x: 0, y: 0 });
	}, [stageSize.width, stageSize.height, labelWidth, labelHeight, setViewport]);

	const labelFitKey = `${labelSize.mode}:${labelSize.presetId ?? ""}:${labelSize.heightMm}:${labelSize.shape}:${labelSize.autoWidth ? "auto" : labelSize.widthMm}`;

	useEffect(() => {
		if (stageSize.width <= 0 || stageSize.height <= 0) return;
		if (lastFittedKeyRef.current !== labelFitKey) {
			lastFittedKeyRef.current = labelFitKey;
			fitToViewport();
		}
	}, [stageSize.width, stageSize.height, labelFitKey, fitToViewport]);

	// Track Spacebar for desktop hand-pan mode
	useEffect(() => {
		const onKeyDown = (e: KeyboardEvent) => {
			const tag = (e.target as HTMLElement | null)?.tagName;
			if (e.code === "Space" && tag !== "INPUT" && tag !== "TEXTAREA" && !editingTextId) {
				e.preventDefault();
				setSpacePressed(true);
			}
		};
		const onKeyUp = (e: KeyboardEvent) => {
			if (e.code === "Space") setSpacePressed(false);
		};
		window.addEventListener("keydown", onKeyDown);
		window.addEventListener("keyup", onKeyUp);
		return () => {
			window.removeEventListener("keydown", onKeyDown);
			window.removeEventListener("keyup", onKeyUp);
		};
	}, [editingTextId]);

	const registerNode = useCallback((id: string, node: Konva.Group | null) => {
		if (node) {
			nodeMapRef.current.set(id, node);
		} else {
			nodeMapRef.current.delete(id);
		}
	}, []);

	// Clear stale editingTextId if the text element is deleted, undone, or replaced.
	useEffect(() => {
		if (!editingTextId) return;
		const exists = elements.some(el => el.id === editingTextId && el.type === "text");
		if (!exists) {
			setEditingTextId(null);
		}
	}, [editingTextId, elements, setEditingTextId]);

	// Sync Konva Transformer attached nodes with selection
	useEffect(() => {
		const tr = transformerRef.current;
		if (!tr) return;
		if (editingTextId) {
			tr.nodes([]);
			tr.getLayer()?.batchDraw();
			return;
		}
		const nodes = selectedIds.map(id => nodeMapRef.current.get(id)).filter((n): n is Konva.Group => Boolean(n));
		tr.nodes(nodes);
		tr.getLayer()?.batchDraw();
	}, [selectedIds, elements, editingTextId]);

	const stageX = (stageSize.width - labelWidth * zoom) / 2 + panOffset.x;
	const stageY = (stageSize.height - labelHeight * zoom) / 2 + panOffset.y;

	const zoomAtStagePoint = useCallback(
		(pointX: number, pointY: number, nextZoomRaw: number) => {
			const nextZoom = clampZoom(nextZoomRaw);
			const state = useEditorStore.getState();
			const curStageX = (stageSize.width - labelWidth * state.zoom) / 2 + state.panOffset.x;
			const curStageY = (stageSize.height - labelHeight * state.zoom) / 2 + state.panOffset.y;

			const worldX = (pointX - curStageX) / state.zoom;
			const worldY = (pointY - curStageY) / state.zoom;

			const nextStageX = pointX - worldX * nextZoom;
			const nextStageY = pointY - worldY * nextZoom;

			const nextPanX = nextStageX - (stageSize.width - labelWidth * nextZoom) / 2;
			const nextPanY = nextStageY - (stageSize.height - labelHeight * nextZoom) / 2;
			setViewport(nextZoom, { x: nextPanX, y: nextPanY });
		},
		[stageSize.width, stageSize.height, labelWidth, labelHeight, setViewport],
	);

	const handleZoomStep = useCallback(
		(direction: "in" | "out") => {
			const currentZoom = useEditorStore.getState().zoom;
			const factor = direction === "in" ? 1.25 : 1 / 1.25;
			zoomAtStagePoint(stageSize.width / 2, stageSize.height / 2, currentZoom * factor);
		},
		[stageSize.width, stageSize.height, zoomAtStagePoint],
	);

	const touchpadSessionUntilRef = useRef(0);

	const handleWheel = useCallback(
		(e: Konva.KonvaEventObject<WheelEvent>) => {
			e.evt.preventDefault();
			const container = containerRef.current;
			if (!container) return;

			const now = performance.now();
			const gesture = classifyWheelGesture(e.evt, now < touchpadSessionUntilRef.current);

			if (gesture.kind === "pan") {
				touchpadSessionUntilRef.current = now + 300;
				const curPan = useEditorStore.getState().panOffset;
				setPanOffset({ x: curPan.x + gesture.dx, y: curPan.y + gesture.dy });
				return;
			}

			const rect = container.getBoundingClientRect();
			const mx = e.evt.clientX - rect.left;
			const my = e.evt.clientY - rect.top;
			const currentZoom = useEditorStore.getState().zoom;
			zoomAtStagePoint(mx, my, currentZoom * gesture.factor);
		},
		[setPanOffset, zoomAtStagePoint],
	);

	// Cancel any active Konva element drag when a 2nd finger lands for pinch-zoom.
	const cancelActiveElementDrags = useCallback(() => {
		for (const [id, node] of nodeMapRef.current.entries()) {
			if (node.isDragging()) {
				node.stopDrag();
				const origin = dragOriginRef.current.get(id);
				if (origin) {
					node.x(origin.x);
					node.y(origin.y);
				}
			}
		}
		groupDragRef.current = null;
		setAlignmentGuides([]);
		liveOverridesRef.current = {};
		setLiveOverrides({});
	}, [setAlignmentGuides]);

	const isBackgroundTarget = (target: Konva.Node | null): boolean => {
		if (!target) return true;
		const stage = stageRef.current;
		if (target === stage) return true;
		const name = target.name();
		return name === "canvas-bg" || name === "label-paper";
	};

	// Mouse pan (middle button, Space + drag, or empty background drag)
	const handleStageMouseDown = useCallback(
		(e: Konva.KonvaEventObject<MouseEvent>) => {
			const isMiddle = e.evt.button === 1;
			const isLeft = e.evt.button === 0;
			const bg = isBackgroundTarget(e.target);

			if (isMiddle || (isLeft && (spacePressed || bg))) {
				if (isMiddle) e.evt.preventDefault();
				const curPan = useEditorStore.getState().panOffset;
				panRef.current = {
					startClientX: e.evt.clientX,
					startClientY: e.evt.clientY,
					startPanX: curPan.x,
					startPanY: curPan.y,
					moved: false,
					deselectOnClick: isLeft && bg && !spacePressed,
				};
			}
		},
		[spacePressed],
	);

	const handleStageMouseMove = useCallback(
		(e: Konva.KonvaEventObject<MouseEvent>) => {
			const pan = panRef.current;
			if (!pan) return;
			const dx = e.evt.clientX - pan.startClientX;
			const dy = e.evt.clientY - pan.startClientY;
			if (Math.hypot(dx, dy) > 3) {
				pan.moved = true;
			}
			setPanOffset({ x: pan.startPanX + dx, y: pan.startPanY + dy });
		},
		[setPanOffset],
	);

	const handleStageMouseUp = useCallback(() => {
		const pan = panRef.current;
		if (!pan) return;
		panRef.current = null;
		if (!pan.moved && pan.deselectOnClick) {
			clearSelection();
		}
	}, [clearSelection]);

	// Native Konva multi-touch: simultaneous 2-finger pinch-zoom + pan, 1-finger background pan
	const handleStageTouchStart = useCallback(
		(e: Konva.KonvaEventObject<TouchEvent>) => {
			const touches = e.evt.touches;
			const container = containerRef.current;
			if (!container) return;

			if (touches.length >= 2) {
				e.evt.preventDefault();
				cancelActiveElementDrags();
				panRef.current = null;
				blockSingleTouchRef.current = true;

				const rect = container.getBoundingClientRect();
				const mid = getTouchMidpoint(touches[0], touches[1], rect);
				const state = useEditorStore.getState();
				const curStageX = (stageSize.width - labelWidth * state.zoom) / 2 + state.panOffset.x;
				const curStageY = (stageSize.height - labelHeight * state.zoom) / 2 + state.panOffset.y;

				pinchRef.current = {
					startDist: Math.max(1, getTouchDistance(touches[0], touches[1])),
					startZoom: state.zoom,
					startWorldX: (mid.x - curStageX) / state.zoom,
					startWorldY: (mid.y - curStageY) / state.zoom,
				};
				return;
			}

			if (touches.length === 1 && !blockSingleTouchRef.current && isBackgroundTarget(e.target)) {
				const curPan = useEditorStore.getState().panOffset;
				panRef.current = {
					startClientX: touches[0].clientX,
					startClientY: touches[0].clientY,
					startPanX: curPan.x,
					startPanY: curPan.y,
					moved: false,
					deselectOnClick: true,
				};
			}
		},
		[cancelActiveElementDrags, stageSize.width, stageSize.height, labelWidth, labelHeight],
	);

	const handleStageTouchMove = useCallback(
		(e: Konva.KonvaEventObject<TouchEvent>) => {
			const touches = e.evt.touches;
			const container = containerRef.current;
			if (!container) return;

			if (touches.length >= 2 && pinchRef.current) {
				e.evt.preventDefault();
				const pinch = pinchRef.current;
				const rect = container.getBoundingClientRect();
				const dist = getTouchDistance(touches[0], touches[1]);
				const mid = getTouchMidpoint(touches[0], touches[1], rect);

				const nextZoom = clampZoom(pinch.startZoom * (dist / pinch.startDist));
				const nextStageX = mid.x - pinch.startWorldX * nextZoom;
				const nextStageY = mid.y - pinch.startWorldY * nextZoom;
				const nextPanX = nextStageX - (stageSize.width - labelWidth * nextZoom) / 2;
				const nextPanY = nextStageY - (stageSize.height - labelHeight * nextZoom) / 2;

				setViewport(nextZoom, { x: nextPanX, y: nextPanY });
				return;
			}

			if (touches.length === 1 && panRef.current && !blockSingleTouchRef.current) {
				e.evt.preventDefault();
				const pan = panRef.current;
				const dx = touches[0].clientX - pan.startClientX;
				const dy = touches[0].clientY - pan.startClientY;
				if (Math.hypot(dx, dy) > 5) {
					pan.moved = true;
				}
				setPanOffset({ x: pan.startPanX + dx, y: pan.startPanY + dy });
			}
		},
		[stageSize.width, stageSize.height, labelWidth, labelHeight, setViewport, setPanOffset],
	);

	const handleStageTouchEnd = useCallback(
		(e: Konva.KonvaEventObject<TouchEvent>) => {
			const remaining = e.evt.touches.length;
			if (remaining < 2) {
				pinchRef.current = null;
			}
			if (remaining === 0) {
				blockSingleTouchRef.current = false;
				const pan = panRef.current;
				panRef.current = null;
				if (pan && !pan.moved && pan.deselectOnClick) {
					clearSelection();
				}
			}
		},
		[clearSelection],
	);

	// Element interaction handlers (drag + resize with live edge snapping)
	const handleElementSelect = useCallback(
		(el: LabelElement, e: Konva.KonvaEventObject<MouseEvent | TouchEvent>) => {
			if (spacePressed || blockSingleTouchRef.current) return;
			if ("touches" in e.evt && e.evt.touches.length >= 2) return;
			if ("button" in e.evt && e.evt.button === 1) return;

			e.cancelBubble = true;
			const shift = "shiftKey" in e.evt && e.evt.shiftKey;
			if (shift) {
				toggleSelect(el.id);
			} else if (!selectedIds.includes(el.id)) {
				select([el.id]);
			}
			if (editingTextId && editingTextId !== el.id) {
				setEditingTextId(null);
			}
		},
		[spacePressed, selectedIds, toggleSelect, select, editingTextId, setEditingTextId],
	);

	const handleElementDragStart = useCallback(
		(el: LabelElement, e: Konva.KonvaEventObject<DragEvent>) => {
			if (blockSingleTouchRef.current || pinchRef.current) {
				e.target.stopDrag();
				return;
			}
			dragOriginRef.current.set(el.id, { x: e.target.x(), y: e.target.y() });

			if (selectedIds.length > 1 && selectedIds.includes(el.id) && !groupDragRef.current) {
				const selectedEls = elements.filter(item => selectedIds.includes(item.id));
				const startBounds = getSelectionBounds(selectedEls);
				if (startBounds) {
					const startPositions = new Map<string, { x: number; y: number; cx: number; cy: number }>();
					for (const item of selectedEls) {
						const node = nodeMapRef.current.get(item.id);
						startPositions.set(item.id, {
							x: item.x,
							y: item.y,
							cx: node ? node.x() : item.x + item.width / 2,
							cy: node ? node.y() : item.y + item.height / 2,
						});
					}
					groupDragRef.current = {
						leadId: el.id,
						startBounds,
						startPositions,
						remainingEndIds: new Set(startPositions.keys()),
					};
				}
			}
		},
		[elements, selectedIds],
	);

	const handleElementDragMove = useCallback(
		(el: LabelElement, e: Konva.KonvaEventObject<DragEvent>) => {
			if (blockSingleTouchRef.current || pinchRef.current) {
				e.target.stopDrag();
				return;
			}

			const groupDrag = groupDragRef.current;
			if (groupDrag && selectedIds.length > 1) {
				if (el.id !== groupDrag.leadId) return;
				const leadStart = groupDrag.startPositions.get(el.id);
				if (!leadStart) return;

				const rawDx = e.target.x() - leadStart.cx;
				const rawDy = e.target.y() - leadStart.cy;
				const { startBounds } = groupDrag;

				const snapped = detectMoveSnap({
					x: startBounds.left + rawDx,
					y: startBounds.top + rawDy,
					width: startBounds.width,
					height: startBounds.height,
					excludeIds: selectedIds,
					elements,
					labelWidth,
					labelHeight,
					autoWidth: labelSize.autoWidth,
				});

				let finalLeft = snapped.x;
				let finalTop = snapped.y;
				if (constrainToBounds) {
					const clamped = clampElementToBounds({
						x: finalLeft,
						y: finalTop,
						width: startBounds.width,
						height: startBounds.height,
						labelWidth,
						labelHeight,
						autoWidth: labelSize.autoWidth,
					});
					finalLeft = clamped.x;
					finalTop = clamped.y;
				}

				const dx = finalLeft - startBounds.left;
				const dy = finalTop - startBounds.top;

				for (const [id, startPos] of groupDrag.startPositions.entries()) {
					const node = nodeMapRef.current.get(id);
					if (node) {
						node.x(startPos.cx + dx);
						node.y(startPos.cy + dy);
					}
				}
				setAlignmentGuides(snapped.guides);
				return;
			}

			const node = e.target;
			const candX = node.x() - el.width / 2;
			const candY = node.y() - el.height / 2;

			const snapped = detectMoveSnap({
				x: candX,
				y: candY,
				width: el.width,
				height: el.height,
				excludeIds: [el.id],
				elements,
				labelWidth,
				labelHeight,
				autoWidth: labelSize.autoWidth,
			});

			let finalX = snapped.x;
			let finalY = snapped.y;
			if (constrainToBounds) {
				const clamped = clampElementToBounds({
					x: finalX,
					y: finalY,
					width: el.width,
					height: el.height,
					rotation: el.rotation,
					labelWidth,
					labelHeight,
					autoWidth: labelSize.autoWidth,
				});
				finalX = clamped.x;
				finalY = clamped.y;
			}

			node.x(finalX + el.width / 2);
			node.y(finalY + el.height / 2);
			setAlignmentGuides(snapped.guides);
		},
		[elements, selectedIds, labelWidth, labelHeight, labelSize.autoWidth, constrainToBounds, setAlignmentGuides],
	);

	const handleElementDragEnd = useCallback(
		(el: LabelElement, e: Konva.KonvaEventObject<DragEvent>) => {
			setAlignmentGuides([]);
			if (blockSingleTouchRef.current) return;

			const groupDrag = groupDragRef.current;
			if (groupDrag && selectedIds.length > 1) {
				groupDrag.remainingEndIds.delete(el.id);
				dragOriginRef.current.delete(el.id);

				if (el.id === groupDrag.leadId) {
					const leadStart = groupDrag.startPositions.get(el.id);
					if (leadStart) {
						const dx = Math.round(e.target.x() - leadStart.cx);
						const dy = Math.round(e.target.y() - leadStart.cy);
						if (dx !== 0 || dy !== 0) {
							const patches: Partial<Record<string, Partial<LabelElement>>> = {};
							for (const [id, startPos] of groupDrag.startPositions.entries()) {
								patches[id] = { x: startPos.x + dx, y: startPos.y + dy };
							}
							updateElements(patches);
						}
					}
				}

				if (groupDrag.remainingEndIds.size === 0) {
					groupDragRef.current = null;
				}
				return;
			}

			const node = e.target;
			const nextX = Math.round(node.x() - el.width / 2);
			const nextY = Math.round(node.y() - el.height / 2);
			dragOriginRef.current.delete(el.id);
			if (nextX !== el.x || nextY !== el.y) {
				updateElement(el.id, { x: nextX, y: nextY });
			}
		},
		[selectedIds.length, setAlignmentGuides, updateElement, updateElements],
	);

	const handleElementTransform = useCallback(
		(el: LabelElement, e: Konva.KonvaEventObject<Event>) => {
			if (selectedIds.length > 1) {
				return;
			}
			const node = e.target as unknown as Konva.Group;
			const tr = transformerRef.current;
			const activeAnchor = tr?.getActiveAnchor() ?? "";

			const base = liveOverridesRef.current[el.id] ?? {
				x: el.x,
				y: el.y,
				width: el.width,
				height: el.height,
				rotation: el.rotation,
			};

			// Let Konva Transformer handle rotation natively (rotationSnaps handles cardinal snapping)
			// without triggering React re-renders that fight the Transformer's live rotation state.
			if (activeAnchor.startsWith("rotater")) {
				setAlignmentGuides([]);
				return;
			}

			const scaleX = node.scaleX();
			const scaleY = node.scaleY();
			const minSize = ELEMENT_MIN_SIZES[el.type];
			const rawWidth = Math.max(minSize.width, base.width * Math.abs(scaleX));
			const rawHeight = Math.max(minSize.height, base.height * Math.abs(scaleY));

			const isAxisAligned = Math.abs(((node.rotation() % 360) + 360) % 360) < 0.5;
			const handle = ANCHOR_TO_HANDLE[activeAnchor];

			let nextX = node.x() - (base.width / 2) * scaleX;
			let nextY = node.y() - (base.height / 2) * scaleY;
			let nextW = rawWidth;
			let nextH = rawHeight;

			const isCorner = Boolean(
				handle && (handle.includes("w") || handle.includes("e")) && (handle.includes("n") || handle.includes("s")),
			);
			const shiftKey = Boolean((e.evt as { shiftKey?: boolean } | undefined)?.shiftKey);
			const lockAR = el.type === "qr" || (el.type === "image" && el.lockAspectRatio) || (shiftKey && isCorner);
			const lockedAspectRatio =
				el.type === "qr"
					? 1
					: el.type === "image" && el.lockAspectRatio
						? el.naturalWidth / Math.max(1, el.naturalHeight)
						: shiftKey && isCorner
							? el.width / Math.max(1, el.height)
							: undefined;

			if (isAxisAligned && handle) {
				const snapped = detectResizeSnap({
					x: nextX,
					y: nextY,
					width: nextW,
					height: nextH,
					handle,
					excludeIds: [el.id],
					elements,
					labelWidth,
					labelHeight,
					autoWidth: labelSize.autoWidth,
					minWidth: minSize.width,
					minHeight: minSize.height,
					lockAspectRatio: lockAR,
					aspectRatio: lockedAspectRatio,
				});

				nextX = snapped.x;
				nextY = snapped.y;
				nextW = snapped.width;
				nextH = snapped.height;
				setAlignmentGuides(snapped.guides);
			} else {
				setAlignmentGuides([]);
			}

			if (constrainToBounds && isAxisAligned) {
				const maxRight = labelSize.autoWidth ? LABEL_LIMITS.maxWidthMm * PX_PER_MM : labelWidth;
				let left = nextX;
				let right = nextX + nextW;
				let top = nextY;
				let bottom = nextY + nextH;

				if (left < 0) {
					left = 0;
					right = Math.max(minSize.width, right);
				}
				if (right > maxRight) {
					right = maxRight;
					left = Math.min(left, Math.max(0, right - minSize.width));
				}
				if (top < 0) {
					top = 0;
					bottom = Math.max(minSize.height, bottom);
				}
				if (bottom > labelHeight) {
					bottom = labelHeight;
					top = Math.min(top, Math.max(0, bottom - minSize.height));
				}

				nextX = left;
				nextY = top;
				nextW = Math.max(minSize.width, right - left);
				nextH = Math.max(minSize.height, bottom - top);
			}

			// Re-enforce aspect ratio even if clamping hit a label boundary, anchoring opposite corner.
			if (lockAR && lockedAspectRatio && handle) {
				const fitW = Math.min(nextW, nextH * lockedAspectRatio);
				const fitH = fitW / lockedAspectRatio;
				if (handle.includes("w")) nextX = nextX + nextW - fitW;
				if (handle.includes("n")) nextY = nextY + nextH - fitH;
				nextW = Math.max(minSize.width, fitW);
				nextH = Math.max(minSize.height, fitH);
			}

			// Reset scale to 1 immediately so text auto-fit and shapes redraw crisply with zero stretch.
			node.scaleX(1);
			node.scaleY(1);
			node.width(nextW);
			node.height(nextH);
			node.offsetX(nextW / 2);
			node.offsetY(nextH / 2);
			node.x(nextX + nextW / 2);
			node.y(nextY + nextH / 2);

			const nextOverride: ElementGeometryOverride = {
				x: nextX,
				y: nextY,
				width: nextW,
				height: nextH,
				rotation: Math.round(node.rotation()),
			};
			liveOverridesRef.current = { ...liveOverridesRef.current, [el.id]: nextOverride };
			setLiveOverrides(liveOverridesRef.current);
		},
		[elements, selectedIds.length, labelWidth, labelHeight, labelSize.autoWidth, constrainToBounds, setAlignmentGuides],
	);

	const handleGroupTransform = useCallback(
		(e: Konva.KonvaEventObject<Event>) => {
			if (selectedIds.length <= 1) return;
			const tr = transformerRef.current;
			if (!tr) return;

			// Konva fires Transformer's 'transform' inside its per-node loop after updating all nodes.
			const attached = tr.nodes();
			if (attached.length === 0 || e.target !== attached[0]) return;

			const activeAnchor = tr.getActiveAnchor() ?? "";
			if (activeAnchor.startsWith("rotater")) {
				setAlignmentGuides([]);
				return;
			}
			const handle = ANCHOR_TO_HANDLE[activeAnchor];
			const isAxisAligned = Math.abs(((tr.rotation() % 360) + 360) % 360) < 0.5;
			if (!isAxisAligned || !handle) {
				setAlignmentGuides([]);
				return;
			}

			const items: {
				id: string;
				node: Konva.Group;
				x: number;
				y: number;
				width: number;
				height: number;
				rotation: number;
			}[] = [];
			for (const id of selectedIds) {
				const el = elements.find(item => item.id === id);
				const node = nodeMapRef.current.get(id);
				if (!el || !node) continue;
				const w = el.width * Math.abs(node.scaleX());
				const h = el.height * Math.abs(node.scaleY());
				items.push({
					id,
					node,
					x: node.x() - w / 2,
					y: node.y() - h / 2,
					width: w,
					height: h,
					rotation: node.rotation(),
				});
			}

			const rawBounds = getSelectionBounds(items);
			if (!rawBounds || rawBounds.width <= 0 || rawBounds.height <= 0) {
				setAlignmentGuides([]);
				return;
			}

			const isCorner = (handle.includes("w") || handle.includes("e")) && (handle.includes("n") || handle.includes("s"));
			const shiftKey = Boolean((e.evt as { shiftKey?: boolean } | undefined)?.shiftKey);

			const snapped = detectResizeSnap({
				x: rawBounds.left,
				y: rawBounds.top,
				width: rawBounds.width,
				height: rawBounds.height,
				handle,
				excludeIds: selectedIds,
				elements,
				labelWidth,
				labelHeight,
				autoWidth: labelSize.autoWidth,
				minWidth: 20,
				minHeight: 16,
				lockAspectRatio: shiftKey && isCorner,
				aspectRatio: rawBounds.width / rawBounds.height,
			});

			const rx = snapped.width / rawBounds.width;
			const ry = snapped.height / rawBounds.height;
			const changed =
				Math.abs(snapped.x - rawBounds.left) > 0.01 ||
				Math.abs(snapped.y - rawBounds.top) > 0.01 ||
				Math.abs(rx - 1) > 0.0001 ||
				Math.abs(ry - 1) > 0.0001;

			if (changed) {
				for (const item of items) {
					item.node.scaleX(item.node.scaleX() * rx);
					item.node.scaleY(item.node.scaleY() * ry);
					item.node.x(snapped.x + (item.node.x() - rawBounds.left) * rx);
					item.node.y(snapped.y + (item.node.y() - rawBounds.top) * ry);
				}
			}
			setAlignmentGuides(snapped.guides);
		},
		[elements, selectedIds, labelWidth, labelHeight, labelSize.autoWidth, setAlignmentGuides],
	);

	const handleGroupTransformEnd = useCallback(() => {
		if (selectedIds.length <= 1) return;
		groupDragRef.current = null;
		setAlignmentGuides([]);
		liveOverridesRef.current = {};
		setLiveOverrides({});

		const patches: Partial<Record<string, Partial<LabelElement>>> = {};
		for (const id of selectedIds) {
			const el = elements.find(item => item.id === id);
			const node = nodeMapRef.current.get(id);
			if (!el || !node) continue;

			const scaleX = node.scaleX();
			const scaleY = node.scaleY();
			const minSize = ELEMENT_MIN_SIZES[el.type];
			const nextW = Math.max(minSize.width, Math.round(el.width * Math.abs(scaleX)));
			const nextH = Math.max(minSize.height, Math.round(el.height * Math.abs(scaleY)));
			const nextX = Math.round(node.x() - nextW / 2);
			const nextY = Math.round(node.y() - nextH / 2);
			const nextRot = ((Math.round(node.rotation()) % 360) + 360) % 360;

			node.scaleX(1);
			node.scaleY(1);
			node.width(nextW);
			node.height(nextH);
			node.offsetX(nextW / 2);
			node.offsetY(nextH / 2);
			node.x(nextX + nextW / 2);
			node.y(nextY + nextH / 2);

			const patch: Partial<LabelElement> = {
				x: nextX,
				y: nextY,
				height: nextH,
				rotation: nextRot,
			};
			if (!(el.type === "text" && el.autoWidth && Math.abs(nextW - el.width) <= 1)) {
				patch.width = nextW;
			}
			patches[id] = patch;
		}

		if (Object.keys(patches).length > 0) {
			updateElements(patches);
		}
	}, [elements, selectedIds, setAlignmentGuides, updateElements]);

	const handleElementTransformEnd = useCallback(
		(el: LabelElement, e: Konva.KonvaEventObject<Event>) => {
			if (selectedIds.length > 1) return;
			const node = e.target as unknown as Konva.Group;
			const override = liveOverridesRef.current[el.id];
			setAlignmentGuides([]);
			if (el.id in liveOverridesRef.current) {
				const { [el.id]: _removed, ...rest } = liveOverridesRef.current;
				liveOverridesRef.current = rest;
				setLiveOverrides(rest);
			}

			const finalW = Math.max(ELEMENT_MIN_SIZES[el.type].width, Math.round(override?.width ?? el.width));
			const finalH = Math.max(ELEMENT_MIN_SIZES[el.type].height, Math.round(override?.height ?? el.height));
			const finalX = Math.round(override?.x ?? node.x() - finalW / 2);
			const finalY = Math.round(override?.y ?? node.y() - finalH / 2);
			const finalRot = ((Math.round(override?.rotation ?? node.rotation()) % 360) + 360) % 360;

			node.scaleX(1);
			node.scaleY(1);

			const patch: Partial<LabelElement> = {
				x: finalX,
				y: finalY,
				height: finalH,
				rotation: finalRot,
			};
			// Preserve text autoWidth when only height/position/rotation changed (not horizontal width)
			if (!(el.type === "text" && el.autoWidth && Math.abs(finalW - el.width) <= 1)) {
				patch.width = finalW;
			}

			updateElement(el.id, patch);
		},
		[selectedIds.length, setAlignmentGuides, updateElement],
	);

	const printerId = usePrinterStore(s => s.settings.printerId);
	const activeDpi = getPrinterDriver(printerId).definition.dpi;

	// Redraw Konva and re-measure auto-width text once bundled web fonts finish loading.
	useEffect(() => {
		if (fontsVersion === 0) return;
		remeasureAutoWidthText();
		stageRef.current?.batchDraw();
	}, [fontsVersion, remeasureAutoWidthText]);

	const ditherPreviewCanvas = useMemo(() => {
		if (!ditherPreview || fontsVersion < 0) return null;
		return renderDitherPreviewCanvas(
			elements,
			labelWidth,
			labelHeight,
			labelSize.shape,
			activeDpi,
			labelBackgroundColor,
		);
	}, [
		ditherPreview,
		elements,
		labelWidth,
		labelHeight,
		labelSize.shape,
		activeDpi,
		labelBackgroundColor,
		fontsVersion,
	]);

	const editingTextElement = useMemo(
		() =>
			editingTextId
				? (elements.find((e): e is TextElement => e.id === editingTextId && e.type === "text") ?? null)
				: null,
		[editingTextId, elements],
	);

	const singleSelected = selectedIds.length === 1 ? elements.find(e => e.id === selectedIds[0]) : null;
	const keepRatio =
		singleSelected?.type === "qr" || (singleSelected?.type === "image" && singleSelected.lockAspectRatio);

	return (
		<div
			ref={containerRef}
			data-testid="canvas-viewport"
			className={`relative flex-1 touch-none overflow-hidden overscroll-none bg-neutral-200/80 select-none ${
				spacePressed ? "cursor-grab active:cursor-grabbing" : "cursor-default"
			}`}>
			{stageSize.width > 0 && stageSize.height > 0 && (
				<Stage
					ref={stageRef}
					width={stageSize.width}
					height={stageSize.height}
					x={stageX}
					y={stageY}
					scaleX={zoom}
					scaleY={zoom}
					onWheel={handleWheel}
					onMouseDown={handleStageMouseDown}
					onMouseMove={handleStageMouseMove}
					onMouseUp={handleStageMouseUp}
					onMouseLeave={handleStageMouseUp}
					onTouchStart={handleStageTouchStart}
					onTouchMove={handleStageTouchMove}
					onTouchEnd={handleStageTouchEnd}
					onTouchCancel={handleStageTouchEnd}>
					<Layer>
						{/* Full-screen invisible hit rect for panning/deselecting on empty canvas */}
						<Rect
							name="canvas-bg"
							x={-stageX / zoom - 2000}
							y={-stageY / zoom - 2000}
							width={stageSize.width / zoom + 4000}
							height={stageSize.height / zoom + 4000}
							fill="transparent"
						/>

						{/* Label paper surface */}
						{labelSize.shape === "round" ? (
							<Ellipse
								name="label-paper"
								x={labelWidth / 2}
								y={labelHeight / 2}
								radiusX={labelWidth / 2}
								radiusY={labelHeight / 2}
								fill={labelBackgroundColor}
								shadowColor="rgba(0,0,0,0.18)"
								shadowBlur={14 / zoom}
								shadowOffsetY={3 / zoom}
							/>
						) : (
							<Rect
								name="label-paper"
								x={0}
								y={0}
								width={labelWidth}
								height={labelHeight}
								fill={labelBackgroundColor}
								cornerRadius={labelSize.continuous ? 2 : 6}
								shadowColor="rgba(0,0,0,0.18)"
								shadowBlur={14 / zoom}
								shadowOffsetY={3 / zoom}
							/>
						)}

						{/* Label elements */}
						<Group
							opacity={ditherPreview ? 0 : 1}
							clipFunc={
								labelSize.shape === "round"
									? ctx => {
											ctx.ellipse(labelWidth / 2, labelHeight / 2, labelWidth / 2, labelHeight / 2, 0, 0, Math.PI * 2);
										}
									: undefined
							}>
							{elements.map(el => (
								<ElementNode
									key={el.id}
									element={el}
									override={liveOverrides[el.id]}
									draggable={!spacePressed && editingTextId !== el.id}
									hidden={editingTextId === el.id}
									labelBackgroundColor={labelBackgroundColor}
									onSelect={e => handleElementSelect(el, e)}
									onDoubleActivate={() => {
										if (el.type === "text") {
											select([el.id]);
											setEditingTextId(el.id);
										}
									}}
									onDragStart={e => handleElementDragStart(el, e)}
									onDragMove={e => handleElementDragMove(el, e)}
									onDragEnd={e => handleElementDragEnd(el, e)}
									onTransform={e => handleElementTransform(el, e)}
									onTransformEnd={e => handleElementTransformEnd(el, e)}
									registerNode={registerNode}
								/>
							))}
						</Group>

						{/* 1-bit Thermal Print Preview Overlay */}
						{ditherPreview && ditherPreviewCanvas && (
							<KonvaImage
								image={ditherPreviewCanvas}
								x={0}
								y={0}
								width={labelWidth}
								height={labelHeight}
								listening={false}
								imageSmoothingEnabled={false}
							/>
						)}

						{/* Subtle label border outline */}
						{labelSize.shape === "round" ? (
							<Ellipse
								x={labelWidth / 2}
								y={labelHeight / 2}
								radiusX={labelWidth / 2}
								radiusY={labelHeight / 2}
								stroke="#9ca3af"
								strokeWidth={1 / zoom}
								listening={false}
							/>
						) : (
							<Rect
								x={0}
								y={0}
								width={labelWidth}
								height={labelHeight}
								stroke="#9ca3af"
								strokeWidth={1 / zoom}
								dash={labelSize.continuous ? [4 / zoom, 3 / zoom] : undefined}
								listening={false}
							/>
						)}

						{/* Snap alignment guides */}
						{alignmentGuides.map((guide, i) =>
							guide.type === "vertical" ? (
								<Line
									key={`v-${i}-${guide.position}`}
									points={[guide.position, -24, guide.position, labelHeight + 24]}
									stroke="#ec4899"
									strokeWidth={1 / zoom}
									dash={[4 / zoom, 3 / zoom]}
									listening={false}
								/>
							) : (
								<Line
									key={`h-${i}-${guide.position}`}
									points={[-24, guide.position, labelWidth + 24, guide.position]}
									stroke="#ec4899"
									strokeWidth={1 / zoom}
									dash={[4 / zoom, 3 / zoom]}
									listening={false}
								/>
							),
						)}

						{/* Selection & resize Transformer */}
						<Transformer
							ref={transformerRef}
							enabledAnchors={keepRatio ? CORNER_ANCHORS : ALL_ANCHORS}
							keepRatio={keepRatio}
							flipEnabled={false}
							ignoreStroke={true}
							rotationSnaps={ROTATION_SNAPS}
							rotationSnapTolerance={4}
							borderStroke="#2563eb"
							borderStrokeWidth={1.5}
							anchorStroke="#2563eb"
							anchorFill="#ffffff"
							anchorSize={isTouchDevice ? 16 : 10}
							anchorCornerRadius={2}
							rotateAnchorOffset={26}
							onTransform={handleGroupTransform}
							onTransformEnd={handleGroupTransformEnd}
						/>
					</Layer>
				</Stage>
			)}

			{/* Dimension badge (top-left of viewport) */}
			<div
				data-testid="label-dimensions-badge"
				className="pointer-events-none absolute top-3 left-3 z-10 rounded-md border border-neutral-200/80 bg-white/90 px-2 py-1 text-xs font-medium text-neutral-600 tabular-nums shadow-xs backdrop-blur-xs">
				{labelSize.widthMm} × {labelSize.heightMm} mm
				{labelSize.autoWidth ? " · Auto" : ""}
				{ditherPreview ? " · 1-bit Preview" : ""}
			</div>

			{editingTextElement && (
				<InlineTextEditor
					element={editingTextElement}
					stageX={stageX}
					stageY={stageY}
					zoom={zoom}
					onChange={text => updateElement(editingTextElement.id, { text })}
					onClose={() => setEditingTextId(null)}
				/>
			)}

			<ZoomControls onZoomStep={handleZoomStep} onFit={fitToViewport} />
		</div>
	);
}
