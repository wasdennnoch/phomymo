import { useRef } from 'react';
import {
  Barcode,
  Circle,
  Copy,
  ImagePlus,
  Minus,
  Pencil,
  QrCode,
  Redo2,
  SlidersHorizontal,
  Square,
  Trash2,
  Triangle,
  Type,
  Undo2,
  X,
} from 'lucide-react';
import { toast } from 'sonner';
import { useStore } from 'zustand';
import { useDesignStore } from '@/stores/useDesignStore';
import { useEditorStore } from '@/stores/useEditorStore';
import { Button } from '@/components/ui/button';
import { AppMenu } from '@/components/ui/menu';

export function useImageUploadInput() {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const addImage = useDesignStore((s) => s.addImage);
  const select = useEditorStore((s) => s.select);

  const openPicker = () => inputRef.current?.click();

  const onFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = reader.result;
      if (typeof dataUrl !== 'string') return;
      const img = new Image();
      img.onload = () => {
        const id = addImage(dataUrl, img.naturalWidth, img.naturalHeight);
        select([id]);
      };
      img.onerror = () => toast.error('Could not load image file');
      img.src = dataUrl;
    };
    reader.readAsDataURL(file);
  };

  return { inputRef, openPicker, onFileChange };
}

export function DesktopToolbar({ onOpenImagePicker }: { onOpenImagePicker: () => void }) {
  const addText = useDesignStore((s) => s.addText);
  const addShape = useDesignStore((s) => s.addShape);
  const addBarcode = useDesignStore((s) => s.addBarcode);
  const addQr = useDesignStore((s) => s.addQr);
  const deleteElements = useDesignStore((s) => s.deleteElements);
  const duplicateElements = useDesignStore((s) => s.duplicateElements);
  const clearDesign = useDesignStore((s) => s.clearDesign);
  const elementsCount = useDesignStore((s) => s.elements.length);

  const selectedIds = useEditorStore((s) => s.selectedIds);
  const select = useEditorStore((s) => s.select);
  const clearSelection = useEditorStore((s) => s.clearSelection);
  const setEditingTextId = useEditorStore((s) => s.setEditingTextId);

  const canUndo = useStore(useDesignStore.temporal, (s) => s.pastStates.length > 0);
  const canRedo = useStore(useDesignStore.temporal, (s) => s.futureStates.length > 0);

  const shapeMenuItems = [
    {
      id: 'rect',
      label: 'Rectangle',
      icon: <Square className="h-3.5 w-3.5" />,
      onSelect: () => select([addShape('rectangle')]),
    },
    {
      id: 'ellipse',
      label: 'Ellipse',
      icon: <Circle className="h-3.5 w-3.5" />,
      onSelect: () => select([addShape('ellipse')]),
    },
    {
      id: 'triangle',
      label: 'Triangle',
      icon: <Triangle className="h-3.5 w-3.5" />,
      onSelect: () => select([addShape('triangle')]),
    },
    {
      id: 'line',
      label: 'Line',
      icon: <Minus className="h-3.5 w-3.5" />,
      onSelect: () => select([addShape('line')]),
    },
  ];

  return (
    <div
      data-testid="desktop-toolbar"
      className="hidden md:flex items-center gap-1.5 border-b border-neutral-200 bg-white px-3 py-1.5 shrink-0 overflow-x-auto"
    >
      <Button
        variant="outline"
        size="sm"
        data-testid="add-text-btn"
        onClick={() => {
          const id = addText();
          select([id]);
          setEditingTextId(id);
        }}
      >
        <Type className="h-3.5 w-3.5" /> Text
      </Button>

      <AppMenu
        ariaLabel="Add shape"
        items={shapeMenuItems}
        triggerClassName="inline-flex h-8 items-center gap-1.5 rounded-md border border-neutral-300 bg-white px-2.5 text-xs font-medium text-neutral-800 hover:bg-neutral-50"
        trigger={
          <>
            <Square className="h-3.5 w-3.5" /> Shape
          </>
        }
      />

      <Button
        variant="outline"
        size="sm"
        data-testid="add-barcode-btn"
        onClick={() => select([addBarcode()])}
      >
        <Barcode className="h-3.5 w-3.5" /> Barcode
      </Button>

      <Button
        variant="outline"
        size="sm"
        data-testid="add-qr-btn"
        onClick={() => select([addQr()])}
      >
        <QrCode className="h-3.5 w-3.5" /> QR
      </Button>

      <Button
        variant="outline"
        size="sm"
        data-testid="add-image-btn"
        onClick={onOpenImagePicker}
      >
        <ImagePlus className="h-3.5 w-3.5" /> Image
      </Button>

      <div className="h-5 w-px bg-neutral-200 mx-1" />

      <Button
        variant="ghost"
        size="icon"
        aria-label="Undo"
        title="Undo (Ctrl+Z)"
        disabled={!canUndo}
        onClick={() => useDesignStore.temporal.getState().undo()}
      >
        <Undo2 className="h-4 w-4" />
      </Button>
      <Button
        variant="ghost"
        size="icon"
        aria-label="Redo"
        title="Redo (Ctrl+Shift+Z)"
        disabled={!canRedo}
        onClick={() => useDesignStore.temporal.getState().redo()}
      >
        <Redo2 className="h-4 w-4" />
      </Button>

      {selectedIds.length > 0 && (
        <>
          <div className="h-5 w-px bg-neutral-200 mx-1" />
          <Button
            variant="ghost"
            size="sm"
            onClick={() => select(duplicateElements(selectedIds))}
          >
            <Copy className="h-3.5 w-3.5" /> Duplicate
          </Button>
          <Button
            variant="ghost"
            size="sm"
            className="text-red-600 hover:bg-red-50 hover:text-red-700"
            onClick={() => {
              deleteElements(selectedIds);
              clearSelection();
            }}
          >
            <Trash2 className="h-3.5 w-3.5" /> Delete
          </Button>
        </>
      )}

      {elementsCount > 0 && (
        <div className="ml-auto">
          <Button
            variant="ghost"
            size="sm"
            className="text-neutral-500"
            onClick={() => {
              clearDesign();
              clearSelection();
            }}
          >
            Clear
          </Button>
        </div>
      )}
    </div>
  );
}

export function MobileBottomBar({ onOpenImagePicker }: { onOpenImagePicker: () => void }) {
  const elements = useDesignStore((s) => s.elements);
  const addText = useDesignStore((s) => s.addText);
  const addShape = useDesignStore((s) => s.addShape);
  const addBarcode = useDesignStore((s) => s.addBarcode);
  const addQr = useDesignStore((s) => s.addQr);
  const deleteElements = useDesignStore((s) => s.deleteElements);
  const duplicateElements = useDesignStore((s) => s.duplicateElements);

  const selectedIds = useEditorStore((s) => s.selectedIds);
  const select = useEditorStore((s) => s.select);
  const clearSelection = useEditorStore((s) => s.clearSelection);
  const setEditingTextId = useEditorStore((s) => s.setEditingTextId);
  const setMobileInspectorOpen = useEditorStore((s) => s.setMobileInspectorOpen);

  const canUndo = useStore(useDesignStore.temporal, (s) => s.pastStates.length > 0);
  const canRedo = useStore(useDesignStore.temporal, (s) => s.futureStates.length > 0);
  const selectedSingle =
    selectedIds.length === 1 ? elements.find((e) => e.id === selectedIds[0]) : null;

  return (
    <div
      data-testid="mobile-bottom-bar"
      className="md:hidden shrink-0 border-t border-neutral-200 bg-white px-2 pt-1.5 pb-[max(0.5rem,env(safe-area-inset-bottom))]"
    >
      {selectedIds.length > 0 ? (
        <div className="flex items-center justify-around gap-1">
          <button
            type="button"
            onClick={() => setMobileInspectorOpen(true)}
            data-testid="mobile-props-btn"
            className="flex flex-col items-center gap-0.5 rounded-lg px-2.5 py-1.5 text-[11px] font-medium text-neutral-900 bg-neutral-100 active:bg-neutral-200"
          >
            <SlidersHorizontal className="h-4 w-4" />
            <span>Style</span>
          </button>

          {selectedSingle?.type === 'text' && (
            <button
              type="button"
              onClick={() => setEditingTextId(selectedSingle.id)}
              className="flex flex-col items-center gap-0.5 rounded-lg px-2.5 py-1.5 text-[11px] font-medium text-neutral-700 active:bg-neutral-100"
            >
              <Pencil className="h-4 w-4" />
              <span>Edit</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => select(duplicateElements(selectedIds))}
            className="flex flex-col items-center gap-0.5 rounded-lg px-2.5 py-1.5 text-[11px] font-medium text-neutral-700 active:bg-neutral-100"
          >
            <Copy className="h-4 w-4" />
            <span>Copy</span>
          </button>

          <button
            type="button"
            onClick={() => {
              deleteElements(selectedIds);
              clearSelection();
            }}
            className="flex flex-col items-center gap-0.5 rounded-lg px-2.5 py-1.5 text-[11px] font-medium text-red-600 active:bg-red-50"
          >
            <Trash2 className="h-4 w-4" />
            <span>Delete</span>
          </button>

          <button
            type="button"
            onClick={clearSelection}
            aria-label="Done editing selection"
            className="flex flex-col items-center gap-0.5 rounded-lg px-2.5 py-1.5 text-[11px] font-medium text-neutral-500 active:bg-neutral-100"
          >
            <X className="h-4 w-4" />
            <span>Done</span>
          </button>
        </div>
      ) : (
        <div className="flex items-center justify-around gap-0.5">
          <button
            type="button"
            data-testid="mobile-add-text-btn"
            onClick={() => {
              const id = addText();
              select([id]);
              setEditingTextId(id);
            }}
            className="flex flex-col items-center gap-0.5 rounded-lg px-1.5 py-1.5 text-[10px] font-medium text-neutral-800 active:bg-neutral-100"
          >
            <Type className="h-4 w-4" />
            <span>Text</span>
          </button>

          <button
            type="button"
            onClick={() => select([addShape('rectangle')])}
            className="flex flex-col items-center gap-0.5 rounded-lg px-1.5 py-1.5 text-[10px] font-medium text-neutral-800 active:bg-neutral-100"
          >
            <Square className="h-4 w-4" />
            <span>Shape</span>
          </button>

          <button
            type="button"
            onClick={() => select([addBarcode()])}
            className="flex flex-col items-center gap-0.5 rounded-lg px-1.5 py-1.5 text-[10px] font-medium text-neutral-800 active:bg-neutral-100"
          >
            <Barcode className="h-4 w-4" />
            <span>Barcode</span>
          </button>

          <button
            type="button"
            onClick={() => select([addQr()])}
            className="flex flex-col items-center gap-0.5 rounded-lg px-1.5 py-1.5 text-[10px] font-medium text-neutral-800 active:bg-neutral-100"
          >
            <QrCode className="h-4 w-4" />
            <span>QR</span>
          </button>

          <button
            type="button"
            onClick={onOpenImagePicker}
            className="flex flex-col items-center gap-0.5 rounded-lg px-1.5 py-1.5 text-[10px] font-medium text-neutral-800 active:bg-neutral-100"
          >
            <ImagePlus className="h-4 w-4" />
            <span>Image</span>
          </button>

          <button
            type="button"
            data-testid="mobile-undo-btn"
            disabled={!canUndo}
            onClick={() => useDesignStore.temporal.getState().undo()}
            className="flex flex-col items-center gap-0.5 rounded-lg px-1.5 py-1.5 text-[10px] font-medium text-neutral-600 disabled:opacity-35 active:bg-neutral-100"
          >
            <Undo2 className="h-4 w-4" />
            <span>Undo</span>
          </button>

          <button
            type="button"
            data-testid="mobile-redo-btn"
            disabled={!canRedo}
            onClick={() => useDesignStore.temporal.getState().redo()}
            className="flex flex-col items-center gap-0.5 rounded-lg px-1.5 py-1.5 text-[10px] font-medium text-neutral-600 disabled:opacity-35 active:bg-neutral-100"
          >
            <Redo2 className="h-4 w-4" />
            <span>Redo</span>
          </button>
        </div>
      )}
    </div>
  );
}
