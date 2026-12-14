import { Copy, Trash2 } from 'lucide-react';
import type { LabelElement } from '@/core/schemas/label';
import { useDesignStore } from '@/stores/useDesignStore';
import { useEditorStore } from '@/stores/useEditorStore';
import { Button } from '@/components/ui/button';
import {
  BarcodeSection,
  GeometrySection,
  ImageSection,
  QrSection,
  ShapeSection,
  TextSection,
} from './InspectorSections';

export function ElementInspector() {
  const elements = useDesignStore((s) => s.elements);
  const labelSize = useDesignStore((s) => s.labelSize);
  const updateElement = useDesignStore((s) => s.updateElement);
  const deleteElements = useDesignStore((s) => s.deleteElements);
  const duplicateElements = useDesignStore((s) => s.duplicateElements);
  const reorderElement = useDesignStore((s) => s.reorderElement);

  const selectedIds = useEditorStore((s) => s.selectedIds);
  const select = useEditorStore((s) => s.select);
  const clearSelection = useEditorStore((s) => s.clearSelection);

  const selected =
    selectedIds.length === 1 ? elements.find((e) => e.id === selectedIds[0]) ?? null : null;

  if (selectedIds.length > 1) {
    return (
      <div className="space-y-4">
        <p className="text-xs font-medium text-neutral-700">
          {selectedIds.length} elements selected
        </p>
        <div className="flex gap-2">
          <Button
            variant="outline"
            className="flex-1"
            onClick={() => {
              const clones = duplicateElements(selectedIds);
              select(clones);
            }}
          >
            <Copy className="h-3.5 w-3.5" /> Duplicate
          </Button>
          <Button
            variant="destructive"
            className="flex-1"
            onClick={() => {
              deleteElements(selectedIds);
              clearSelection();
            }}
          >
            <Trash2 className="h-3.5 w-3.5" /> Delete
          </Button>
        </div>
      </div>
    );
  }

  if (!selected) {
    return (
      <div className="space-y-3 text-xs text-neutral-500">
        <div className="rounded-lg border border-neutral-200 bg-neutral-50 p-3 space-y-1">
          <div className="font-semibold text-neutral-800">Label Info</div>
          <div>
            Size:{' '}
            <span className="font-medium text-neutral-900">
              {labelSize.widthMm} × {labelSize.heightMm} mm
            </span>
          </div>
          <div>
            Mode:{' '}
            <span className="font-medium text-neutral-900">
              {labelSize.autoWidth
                ? 'Continuous (Auto-fit)'
                : labelSize.continuous
                  ? 'Fixed Tape'
                  : 'Die-Cut'}
            </span>
          </div>
          <div>
            Elements: <span className="font-medium text-neutral-900">{elements.length}</span>
          </div>
        </div>
        <p className="leading-relaxed">
          Select an element on the canvas to edit its properties, or use the toolbar to add text, shapes, images, barcodes, or QR codes.
        </p>
        <p className="leading-relaxed text-[11px] text-neutral-400">
          Tip: Drag empty space to pan, scroll or pinch with two fingers to zoom, and double-click text to edit inline.
        </p>
      </div>
    );
  }

  const update = (patch: Partial<LabelElement>) => updateElement(selected.id, patch);

  return (
    <div key={selected.id} className="space-y-4 text-xs" data-testid="element-inspector">
      {selected.type === 'text' && <TextSection element={selected} update={update} />}
      {selected.type === 'shape' && <ShapeSection element={selected} update={update} />}
      {selected.type === 'barcode' && <BarcodeSection element={selected} update={update} />}
      {selected.type === 'qr' && <QrSection element={selected} update={update} />}
      {selected.type === 'image' && <ImageSection element={selected} update={update} />}

      <GeometrySection
        element={selected}
        update={update}
        onReorder={(direction) => reorderElement(selected.id, direction)}
        onDuplicate={() => {
          const clones = duplicateElements([selected.id]);
          select(clones);
        }}
        onDelete={() => {
          deleteElements([selected.id]);
          clearSelection();
        }}
      />
    </div>
  );
}
