import { create } from "zustand";
import type { AlignmentGuide } from "@/core/geometry/snapping";

export const ZOOM_MIN = 0.25;
export const ZOOM_MAX = 5;

export function clampZoom(zoom: number): number {
	return Math.max(ZOOM_MIN, Math.min(ZOOM_MAX, Math.round(zoom * 100) / 100));
}

export interface EditorState {
	selectedIds: string[];
	zoom: number;
	panOffset: { x: number; y: number };
	ditherPreview: boolean;
	alignmentGuides: AlignmentGuide[];
	editingTextId: string | null;
	mobileInspectorOpen: boolean;

	select: (ids: string[]) => void;
	toggleSelect: (id: string) => void;
	clearSelection: () => void;
	setPanOffset: (offset: { x: number; y: number }) => void;
	setViewport: (zoom: number, panOffset: { x: number; y: number }) => void;
	setDitherPreview: (enabled: boolean) => void;
	setAlignmentGuides: (guides: AlignmentGuide[]) => void;
	setEditingTextId: (id: string | null) => void;
	setMobileInspectorOpen: (open: boolean) => void;
}

export const useEditorStore = create<EditorState>(set => ({
	selectedIds: [],
	zoom: 1,
	panOffset: { x: 0, y: 0 },
	ditherPreview: false,
	alignmentGuides: [],
	editingTextId: null,
	mobileInspectorOpen: false,

	select: ids =>
		set(state => ({
			selectedIds: ids,
			editingTextId: state.editingTextId && ids.includes(state.editingTextId) ? state.editingTextId : null,
		})),
	toggleSelect: id =>
		set(state => ({
			selectedIds: state.selectedIds.includes(id)
				? state.selectedIds.filter(item => item !== id)
				: [...state.selectedIds, id],
		})),
	clearSelection: () => set({ selectedIds: [], editingTextId: null, mobileInspectorOpen: false }),

	setPanOffset: panOffset => set({ panOffset }),
	setViewport: (zoom, panOffset) => set({ zoom: clampZoom(zoom), panOffset }),

	setDitherPreview: ditherPreview => set({ ditherPreview }),
	setAlignmentGuides: alignmentGuides => set({ alignmentGuides }),
	setEditingTextId: editingTextId => set({ editingTextId }),
	setMobileInspectorOpen: mobileInspectorOpen => set({ mobileInspectorOpen }),
}));
