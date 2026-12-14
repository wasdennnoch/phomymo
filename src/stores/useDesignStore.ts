import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { temporal } from 'zundo';
import * as v from 'valibot';
import {
  AVAILABLE_FONTS,
  ELEMENT_MIN_SIZES,
  LABEL_LIMITS,
  LabelSizeSchema,
  PX_PER_MM,
  type BarcodeElement,
  type ImageElement,
  type LabelElement,
  type LabelSize,
  type QrElement,
  type ShapeElement,
  type ShapeType,
  type TextElement,
} from '@/core/schemas/label';
import { getDefaultPrinter } from '@/core/printers/registry';
import type { LabelPreset } from '@/core/printers/types';
import {
  calculateAutoWidthMm,
  clampElementToBounds,
  getNextElementPosition,
  getNextElementX,
  type NewElementPlacement,
} from '@/core/geometry/snapping';
import {
  calculateAutoTextWidth,
  getTextMeasureContext,
} from '@/core/rendering/textMetrics';

function createId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `el_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`;
}

export function presetToLabelSize(preset: LabelPreset): LabelSize {
  return {
    mode: preset.autoWidth ? 'continuous' : 'preset',
    presetId: preset.id,
    widthMm: preset.widthMm,
    heightMm: preset.heightMm,
    shape: preset.shape,
    continuous: preset.continuous,
    autoWidth: preset.autoWidth,
  };
}

export function getDefaultLabelSize(): LabelSize {
  const def = getDefaultPrinter().definition;
  const preset = def.presets.find((p) => p.id === def.defaultPresetId) ?? def.presets[0];
  return presetToLabelSize(preset);
}

function syncAutoWidth(elements: LabelElement[], labelSize: LabelSize): LabelSize {
  if (!labelSize.autoWidth) return labelSize;
  const nextWidthMm = calculateAutoWidthMm(elements);
  if (nextWidthMm === labelSize.widthMm) return labelSize;
  return { ...labelSize, widthMm: nextWidthMm };
}

export interface DesignState {
  elements: LabelElement[];
  labelSize: LabelSize;
  currentDesignName: string;
  constrainToBounds: boolean;
  newElementPlacement: NewElementPlacement;

  addText: (overrides?: Partial<Omit<TextElement, 'id' | 'type'>>) => string;
  addShape: (shapeType?: ShapeType, overrides?: Partial<Omit<ShapeElement, 'id' | 'type' | 'shapeType'>>) => string;
  addBarcode: (overrides?: Partial<Omit<BarcodeElement, 'id' | 'type'>>) => string;
  addQr: (overrides?: Partial<Omit<QrElement, 'id' | 'type'>>) => string;
  addImage: (imageData: string, naturalWidth: number, naturalHeight: number) => string;

  updateElement: (id: string, patch: Partial<LabelElement>) => void;
  updateElements: (patches: Record<string, Partial<LabelElement>>) => void;
  deleteElements: (ids: string[]) => void;
  duplicateElements: (ids: string[]) => string[];
  reorderElement: (id: string, direction: 'forward' | 'backward' | 'front' | 'back') => void;

  setLabelPreset: (preset: LabelPreset) => void;
  setCustomLabelSize: (widthMm: number, heightMm: number, continuous?: boolean) => void;
  setConstrainToBounds: (enabled: boolean) => void;
  setNewElementPlacement: (placement: NewElementPlacement) => void;
  loadDesign: (name: string, labelSize: LabelSize, elements: LabelElement[]) => void;
  clearDesign: () => void;
  setDesignName: (name: string) => void;
}

function maybeSyncTextAutoWidth(
  el: LabelElement,
  patch?: Partial<LabelElement>
): LabelElement {
  if (el.type !== 'text') return el;

  // Manually changing width disables autoWidth unless autoWidth was explicitly re-enabled.
  if (patch && 'width' in patch && !('autoWidth' in patch)) {
    return { ...el, autoWidth: false };
  }

  if (!el.autoWidth) return el;

  const shouldMeasure =
    !patch ||
    'text' in patch ||
    'fontSize' in patch ||
    'fontFamily' in patch ||
    'fontWeight' in patch ||
    'fontStyle' in patch ||
    'autoScale' in patch ||
    'autoWidth' in patch ||
    'height' in patch;

  if (!shouldMeasure) return el;

  const ctx = getTextMeasureContext();
  if (!ctx) return el;

  const fittedWidth = calculateAutoTextWidth(ctx, el, el.height, ELEMENT_MIN_SIZES.text.width);
  return { ...el, width: fittedWidth };
}

function enforceAspectRatio(
  prev: LabelElement,
  next: LabelElement,
  patch?: Partial<LabelElement>
): LabelElement {
  if (next.type === 'qr') {
    const wChanged = patch ? 'width' in patch && next.width !== prev.width : false;
    const hChanged = patch ? 'height' in patch && next.height !== prev.height : false;
    const side = hChanged && !wChanged ? next.height : wChanged && !hChanged ? next.width : Math.min(next.width, next.height);
    const clampedSide = Math.max(ELEMENT_MIN_SIZES.qr.width, Math.round(side));
    return { ...next, width: clampedSide, height: clampedSide };
  }

  if (next.type === 'image' && next.lockAspectRatio) {
    const ar = next.naturalWidth / Math.max(1, next.naturalHeight);
    const wChanged = patch ? 'width' in patch && next.width !== prev.width : false;
    const hChanged = patch ? 'height' in patch && next.height !== prev.height : false;
    const lockJustEnabled = patch ? 'lockAspectRatio' in patch && next.lockAspectRatio : false;

    if (hChanged && !wChanged) {
      const width = Math.max(ELEMENT_MIN_SIZES.image.width, Math.round(next.height * ar));
      return { ...next, width };
    }
    if (wChanged || lockJustEnabled || Math.abs(next.width / Math.max(1, next.height) - ar) > 0.02) {
      const height = Math.max(ELEMENT_MIN_SIZES.image.height, Math.round(next.width / ar));
      return { ...next, height };
    }
  }

  return next;
}

function maybeClampElement(
  el: LabelElement,
  labelSize: LabelSize,
  constrainToBounds: boolean
): LabelElement {
  if (!constrainToBounds) return el;
  const minSize = ELEMENT_MIN_SIZES[el.type];
  const labelWidth = labelSize.widthMm * PX_PER_MM;
  const labelHeight = labelSize.heightMm * PX_PER_MM;

  let clamped = clampElementToBounds({
    x: el.x,
    y: el.y,
    width: el.width,
    height: el.height,
    rotation: el.rotation,
    labelWidth,
    labelHeight,
    autoWidth: labelSize.autoWidth,
    minWidth: minSize.width,
    minHeight: minSize.height,
  });

  // Preserve strict aspect ratio even if clamping hits a label edge.
  if (el.type === 'qr') {
    const side = Math.max(minSize.width, Math.min(clamped.width, clamped.height));
    clamped = {
      ...clamped,
      width: side,
      height: side,
      y: Math.max(0, Math.min(Math.max(0, labelHeight - side), clamped.y)),
    };
  } else if (el.type === 'image' && el.lockAspectRatio) {
    const ar = el.naturalWidth / Math.max(1, el.naturalHeight);
    const maxW = labelSize.autoWidth ? LABEL_LIMITS.maxWidthMm * PX_PER_MM : labelWidth;
    let w = clamped.width;
    let h = Math.round(w / ar);
    if (h > labelHeight) {
      h = labelHeight;
      w = Math.round(h * ar);
    }
    if (w > maxW) {
      w = maxW;
      h = Math.round(w / ar);
    }
    w = Math.max(minSize.width, w);
    h = Math.max(minSize.height, h);
    clamped = {
      x: Math.max(0, Math.min(Math.max(0, maxW - w), clamped.x)),
      y: Math.max(0, Math.min(Math.max(0, labelHeight - h), clamped.y)),
      width: w,
      height: h,
    };
  }

  return { ...el, ...clamped } as LabelElement;
}

// Full label height on 12-15mm tape, capped at 16mm (128px) on taller die-cut/shipping labels.
const MAX_DEFAULT_ELEMENT_HEIGHT_PX = 16 * PX_PER_MM;

export const useDesignStore = create<DesignState>()(
  persist(
    temporal(
      (set, get) => ({
        elements: [],
        labelSize: getDefaultLabelSize(),
        currentDesignName: 'Untitled Label',
        constrainToBounds: true,
        newElementPlacement: 'auto',

        addText: (overrides) => {
          const { elements, labelSize, constrainToBounds, newElementPlacement } = get();
          const labelHeightPx = labelSize.heightMm * PX_PER_MM;
          const labelWidthPx = labelSize.widthMm * PX_PER_MM;
          const defaultHeight = Math.min(labelHeightPx, MAX_DEFAULT_ELEMENT_HEIGHT_PX);
          const fallbackWidth = labelSize.autoWidth ? 150 : Math.min(150, labelWidthPx);
          const id = createId();

          const baseEl: TextElement = {
            id,
            type: 'text',
            x: 0,
            y: 0,
            width: fallbackWidth,
            height: defaultHeight,
            rotation: 0,
            text: 'Text',
            fontSize: 24,
            fontFamily: AVAILABLE_FONTS[0].value,
            fontWeight: 'normal',
            fontStyle: 'normal',
            textDecoration: 'none',
            align: 'left',
            verticalAlign: 'middle',
            color: 'black',
            background: 'transparent',
            noWrap: false,
            clipOverflow: false,
            autoScale: true,
            autoWidth: overrides?.width !== undefined ? false : true,
            ...overrides,
          };

          const sized = overrides?.width !== undefined ? baseEl : maybeSyncTextAutoWidth(baseEl);
          const pos = getNextElementPosition({
            elements,
            width: sized.width,
            height: sized.height,
            labelSize,
            placement: newElementPlacement,
          });
          const positioned: LabelElement = {
            ...sized,
            x: overrides?.x ?? pos.x,
            y: overrides?.y ?? pos.y,
          };
          const el = maybeClampElement(positioned, labelSize, constrainToBounds);

          const nextElements = [...elements, el];
          set({
            elements: nextElements,
            labelSize: syncAutoWidth(nextElements, labelSize),
          });
          return id;
        },

        addShape: (shapeType = 'rectangle', overrides) => {
          const { elements, labelSize, constrainToBounds, newElementPlacement } = get();
          const labelHeightPx = labelSize.heightMm * PX_PER_MM;
          const labelWidthPx = labelSize.widthMm * PX_PER_MM;
          const isLine = shapeType === 'line';
          const defaultHeight = Math.min(labelHeightPx, MAX_DEFAULT_ELEMENT_HEIGHT_PX);
          const height = overrides?.height ?? (isLine ? 16 : defaultHeight);
          const width =
            overrides?.width ??
            (isLine
              ? labelSize.autoWidth
                ? 120
                : Math.min(120, labelWidthPx)
              : Math.min(defaultHeight, labelSize.autoWidth ? defaultHeight : labelWidthPx));
          const pos = getNextElementPosition({
            elements,
            width,
            height,
            labelSize,
            placement: newElementPlacement,
          });
          const id = createId();

          const baseEl: ShapeElement = {
            id,
            type: 'shape',
            shapeType,
            x: pos.x,
            y: pos.y,
            width,
            height,
            rotation: 0,
            fill: 'none',
            stroke: 'black',
            strokeWidth: 3,
            cornerRadius: shapeType === 'rectangle' ? 8 : 0,
            ...overrides,
          };
          const el = maybeClampElement(baseEl, labelSize, constrainToBounds);

          const nextElements = [...elements, el];
          set({
            elements: nextElements,
            labelSize: syncAutoWidth(nextElements, labelSize),
          });
          return id;
        },

        addBarcode: (overrides) => {
          const { elements, labelSize, constrainToBounds, newElementPlacement } = get();
          const labelHeightPx = labelSize.heightMm * PX_PER_MM;
          const labelWidthPx = labelSize.widthMm * PX_PER_MM;
          const height = overrides?.height ?? Math.min(labelHeightPx, MAX_DEFAULT_ELEMENT_HEIGHT_PX);
          const width =
            overrides?.width ??
            (labelSize.autoWidth
              ? 240
              : Math.max(ELEMENT_MIN_SIZES.barcode.width, Math.min(240, labelWidthPx)));
          const pos = getNextElementPosition({
            elements,
            width,
            height,
            labelSize,
            placement: newElementPlacement,
          });
          const id = createId();

          const baseEl: BarcodeElement = {
            id,
            type: 'barcode',
            x: pos.x,
            y: pos.y,
            width,
            height,
            rotation: 0,
            barcodeData: '12345678',
            barcodeFormat: 'CODE128',
            showText: true,
            ...overrides,
          };
          const el = maybeClampElement(baseEl, labelSize, constrainToBounds);

          const nextElements = [...elements, el];
          set({
            elements: nextElements,
            labelSize: syncAutoWidth(nextElements, labelSize),
          });
          return id;
        },

        addQr: (overrides) => {
          const { elements, labelSize, constrainToBounds, newElementPlacement } = get();
          const labelHeightPx = labelSize.heightMm * PX_PER_MM;
          const labelWidthPx = labelSize.widthMm * PX_PER_MM;
          const maxSide = labelSize.autoWidth
            ? MAX_DEFAULT_ELEMENT_HEIGHT_PX
            : Math.min(MAX_DEFAULT_ELEMENT_HEIGHT_PX, labelWidthPx);
          const side = Math.max(ELEMENT_MIN_SIZES.qr.width, Math.min(labelHeightPx, maxSide));
          const width = overrides?.width ?? side;
          const height = overrides?.height ?? side;
          const pos = getNextElementPosition({
            elements,
            width,
            height,
            labelSize,
            placement: newElementPlacement,
          });
          const id = createId();

          const baseEl: QrElement = {
            id,
            type: 'qr',
            x: pos.x,
            y: pos.y,
            width,
            height,
            rotation: 0,
            qrData: 'https://example.com',
            errorCorrection: 'M',
            ...overrides,
          };
          const el = maybeClampElement(baseEl, labelSize, constrainToBounds);

          const nextElements = [...elements, el];
          set({
            elements: nextElements,
            labelSize: syncAutoWidth(nextElements, labelSize),
          });
          return id;
        },

        addImage: (imageData, naturalWidth, naturalHeight) => {
          const { elements, labelSize, constrainToBounds, newElementPlacement } = get();
          const labelHeightPx = labelSize.heightMm * PX_PER_MM;
          const ar = naturalWidth / Math.max(1, naturalHeight);
          const height = Math.min(labelHeightPx, MAX_DEFAULT_ELEMENT_HEIGHT_PX, naturalHeight);
          const width = Math.max(20, Math.round(height * ar));
          const pos = getNextElementPosition({
            elements,
            width,
            height,
            labelSize,
            placement: newElementPlacement,
          });
          const id = createId();

          const baseEl: ImageElement = {
            id,
            type: 'image',
            x: pos.x,
            y: pos.y,
            width,
            height,
            rotation: 0,
            imageData,
            naturalWidth,
            naturalHeight,
            lockAspectRatio: true,
            dither: 'floyd-steinberg',
            brightness: 0,
            contrast: 0,
          };
          const el = maybeClampElement(baseEl, labelSize, constrainToBounds);

          const nextElements = [...elements, el];
          set({
            elements: nextElements,
            labelSize: syncAutoWidth(nextElements, labelSize),
          });
          return id;
        },

        updateElement: (id, patch) => {
          const { elements, labelSize, constrainToBounds } = get();
          let changed = false;
          const nextElements = elements.map((el) => {
            if (el.id !== id) return el;
            changed = true;
            const withAutoW = maybeSyncTextAutoWidth({ ...el, ...patch } as LabelElement, patch);
            const merged = enforceAspectRatio(el, withAutoW, patch);
            const hasGeomChange =
              merged.x !== el.x ||
              merged.y !== el.y ||
              merged.width !== el.width ||
              merged.height !== el.height;
            return hasGeomChange ? maybeClampElement(merged, labelSize, constrainToBounds) : merged;
          });
          if (!changed) return;
          set({
            elements: nextElements,
            labelSize: syncAutoWidth(nextElements, labelSize),
          });
        },

        updateElements: (patches) => {
          const { elements, labelSize, constrainToBounds } = get();
          const nextElements = elements.map((el) => {
            const patch = patches[el.id];
            if (!patch) return el;
            const withAutoW = maybeSyncTextAutoWidth({ ...el, ...patch } as LabelElement, patch);
            const merged = enforceAspectRatio(el, withAutoW, patch);
            const hasGeomChange =
              merged.x !== el.x ||
              merged.y !== el.y ||
              merged.width !== el.width ||
              merged.height !== el.height;
            return hasGeomChange ? maybeClampElement(merged, labelSize, constrainToBounds) : merged;
          });
          set({
            elements: nextElements,
            labelSize: syncAutoWidth(nextElements, labelSize),
          });
        },

        deleteElements: (ids) => {
          if (ids.length === 0) return;
          const idSet = new Set(ids);
          const { elements, labelSize } = get();
          const nextElements = elements.filter((el) => !idSet.has(el.id));
          set({
            elements: nextElements,
            labelSize: syncAutoWidth(nextElements, labelSize),
          });
        },

        duplicateElements: (ids) => {
          if (ids.length === 0) return [];
          const { elements, labelSize } = get();
          const idSet = new Set(ids);
          const clones: LabelElement[] = [];
          const newIds: string[] = [];

          let nextX = getNextElementX(elements);
          for (const el of elements) {
            if (!idSet.has(el.id)) continue;
            const id = createId();
            newIds.push(id);
            clones.push({
              ...el,
              id,
              x: nextX,
            });
            nextX += Math.round(el.width);
          }

          const nextElements = [...elements, ...clones];
          set({
            elements: nextElements,
            labelSize: syncAutoWidth(nextElements, labelSize),
          });
          return newIds;
        },

        reorderElement: (id, direction) => {
          const { elements } = get();
          const index = elements.findIndex((el) => el.id === id);
          if (index === -1) return;

          const next = [...elements];
          const [item] = next.splice(index, 1);

          if (direction === 'forward') {
            next.splice(Math.min(next.length, index + 1), 0, item);
          } else if (direction === 'backward') {
            next.splice(Math.max(0, index - 1), 0, item);
          } else if (direction === 'front') {
            next.push(item);
          } else {
            next.unshift(item);
          }

          set({ elements: next });
        },

        setLabelPreset: (preset) => {
          const { elements } = get();
          const base = presetToLabelSize(preset);
          set({ labelSize: syncAutoWidth(elements, base) });
        },

        setCustomLabelSize: (widthMm, heightMm, continuous = false) => {
          const clampedW = Math.max(LABEL_LIMITS.minWidthMm, Math.min(LABEL_LIMITS.maxWidthMm, Math.round(widthMm)));
          const clampedH = Math.max(LABEL_LIMITS.minHeightMm, Math.min(LABEL_LIMITS.maxHeightMm, Math.round(heightMm)));
          set({
            labelSize: {
              mode: 'custom',
              widthMm: clampedW,
              heightMm: clampedH,
              shape: 'rect',
              continuous,
              autoWidth: false,
            },
          });
        },

        setConstrainToBounds: (constrainToBounds) => set({ constrainToBounds }),

        setNewElementPlacement: (newElementPlacement) => set({ newElementPlacement }),

        loadDesign: (name, labelSize, elements) => {
          set({
            currentDesignName: name,
            elements,
            labelSize: syncAutoWidth(elements, labelSize),
          });
        },

        clearDesign: () => {
          const { labelSize } = get();
          set({
            elements: [],
            currentDesignName: 'Untitled Label',
            labelSize: syncAutoWidth([], labelSize),
          });
        },

        setDesignName: (name) => set({ currentDesignName: name }),
      }),
      {
        limit: 50,
        partialize: (state) => ({
          elements: state.elements,
          labelSize: state.labelSize,
        }),
      }
    ),
    {
      name: 'phomymo-label-size-v2',
      partialize: (state) => ({
        labelSize: state.labelSize,
        constrainToBounds: state.constrainToBounds,
        newElementPlacement: state.newElementPlacement,
      }),
      merge: (persisted, current) => {
        const raw = persisted as
          | { labelSize?: unknown; constrainToBounds?: unknown; newElementPlacement?: unknown }
          | undefined;
        const parsed = v.safeParse(LabelSizeSchema, raw?.labelSize);
        const constrainToBounds =
          typeof raw?.constrainToBounds === 'boolean'
            ? raw.constrainToBounds
            : current.constrainToBounds;
        const validPlacements: NewElementPlacement[] = ['auto', 'right', 'below', 'center'];
        const newElementPlacement = validPlacements.includes(
          raw?.newElementPlacement as NewElementPlacement
        )
          ? (raw?.newElementPlacement as NewElementPlacement)
          : current.newElementPlacement;
        if (!parsed.success) return { ...current, constrainToBounds, newElementPlacement };
        return {
          ...current,
          constrainToBounds,
          newElementPlacement,
          labelSize: syncAutoWidth(current.elements, parsed.output),
        };
      },
    }
  )
);
