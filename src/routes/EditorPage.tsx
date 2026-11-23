import { useEffect, useState } from 'react';
import { X } from 'lucide-react';
import { LabelCanvas } from '@/components/canvas/LabelCanvas';
import { ElementInspector } from '@/components/inspector/ElementInspector';
import {
  DesktopToolbar,
  MobileBottomBar,
  useImageUploadInput,
} from '@/components/toolbar/EditorToolbars';
import { useDesignStore } from '@/stores/useDesignStore';
import { useEditorStore } from '@/stores/useEditorStore';

function useIsDesktop(): boolean {
  const [isDesktop, setIsDesktop] = useState(() =>
    typeof window !== 'undefined' && typeof window.matchMedia === 'function'
      ? window.matchMedia('(min-width: 768px)').matches
      : true
  );

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    const mq = window.matchMedia('(min-width: 768px)');
    const onChange = (e: MediaQueryListEvent) => setIsDesktop(e.matches);
    setIsDesktop(mq.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  return isDesktop;
}

export function EditorPage() {
  const isDesktop = useIsDesktop();
  const { inputRef, openPicker, onFileChange } = useImageUploadInput();

  const selectedIds = useEditorStore((s) => s.selectedIds);
  const editingTextId = useEditorStore((s) => s.editingTextId);
  const mobileInspectorOpen = useEditorStore((s) => s.mobileInspectorOpen);
  const setMobileInspectorOpen = useEditorStore((s) => s.setMobileInspectorOpen);

  // Global keyboard shortcuts for desktop editing
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isInput =
        target?.tagName === 'INPUT' ||
        target?.tagName === 'TEXTAREA' ||
        target?.isContentEditable;

      if (isInput || editingTextId) return;

      const mod = e.ctrlKey || e.metaKey;

      if (mod && e.key.toLowerCase() === 'z' && !e.shiftKey) {
        e.preventDefault();
        useDesignStore.temporal.getState().undo();
        return;
      }
      if (mod && (e.key.toLowerCase() === 'y' || (e.key.toLowerCase() === 'z' && e.shiftKey))) {
        e.preventDefault();
        useDesignStore.temporal.getState().redo();
        return;
      }

      const currentSelected = useEditorStore.getState().selectedIds;
      if (currentSelected.length === 0) return;

      if (e.key === 'Delete' || e.key === 'Backspace') {
        e.preventDefault();
        useDesignStore.getState().deleteElements(currentSelected);
        useEditorStore.getState().clearSelection();
        return;
      }

      if (mod && e.key.toLowerCase() === 'd') {
        e.preventDefault();
        const clones = useDesignStore.getState().duplicateElements(currentSelected);
        useEditorStore.getState().select(clones);
        return;
      }

      if (e.key === 'Escape') {
        e.preventDefault();
        useEditorStore.getState().clearSelection();
        return;
      }

      const nudgeStep = e.shiftKey ? 8 : 1;
      const arrowDelta: Record<string, [number, number]> = {
        ArrowLeft: [-nudgeStep, 0],
        ArrowRight: [nudgeStep, 0],
        ArrowUp: [0, -nudgeStep],
        ArrowDown: [0, nudgeStep],
      };
      const delta = arrowDelta[e.key];
      if (delta) {
        e.preventDefault();
        const elements = useDesignStore.getState().elements;
        const patches: Record<string, { x: number; y: number }> = {};
        for (const id of currentSelected) {
          const el = elements.find((item) => item.id === id);
          if (el) {
            patches[id] = { x: el.x + delta[0], y: el.y + delta[1] };
          }
        }
        useDesignStore.getState().updateElements(patches);
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [editingTextId]);

  return (
    <div className="flex flex-1 flex-col min-w-0 min-h-0">
      <input
        ref={inputRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={onFileChange}
      />

      <DesktopToolbar onOpenImagePicker={openPicker} />

      <div className="flex flex-1 flex-col md:flex-row min-h-0 overflow-hidden">
        <LabelCanvas />

        {/* Desktop Properties Sidebar */}
        {isDesktop && (
          <aside
            aria-label="Element properties"
            className="flex w-72 shrink-0 flex-col border-l border-neutral-200 bg-white overflow-y-auto p-3.5"
          >
            <div className="text-xs font-semibold uppercase tracking-wider text-neutral-400 mb-3">
              Properties
            </div>
            <ElementInspector />
          </aside>
        )}

        {/* Mobile Docked Split-View Inspector — keeps the live label visible & centered above */}
        {!isDesktop && mobileInspectorOpen && selectedIds.length > 0 && (
          <section
            aria-label="Element properties"
            data-testid="mobile-properties-drawer"
            className="flex h-[46dvh] shrink-0 flex-col border-t border-neutral-200 bg-white shadow-[0_-4px_16px_rgba(0,0,0,0.08)]"
          >
            <div className="flex items-center justify-between px-4 py-2 border-b border-neutral-200 shrink-0">
              <span className="text-xs font-semibold text-neutral-900">Element Properties</span>
              <button
                type="button"
                aria-label="Close properties"
                onClick={() => setMobileInspectorOpen(false)}
                className="rounded-md p-1 text-neutral-500 hover:bg-neutral-100 hover:text-neutral-900 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto px-4 py-3">
              <ElementInspector />
            </div>
          </section>
        )}
      </div>

      <MobileBottomBar onOpenImagePicker={openPicker} />
    </div>
  );
}
