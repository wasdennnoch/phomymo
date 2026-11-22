import { useRef } from 'react';
import { useNavigate } from '@tanstack/react-router';
import { FolderOpen, Trash2, Upload } from 'lucide-react';
import { toast } from 'sonner';
import { useDesignStore } from '@/stores/useDesignStore';
import { useEditorStore } from '@/stores/useEditorStore';
import { useLibraryStore } from '@/stores/useLibraryStore';
import { Button } from '@/components/ui/button';

export function DesignsPage() {
  const navigate = useNavigate();
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const designs = useLibraryStore((s) => s.designs);
  const deleteDesign = useLibraryStore((s) => s.deleteDesign);
  const importDesignJson = useLibraryStore((s) => s.importDesignJson);

  const loadDesign = useDesignStore((s) => s.loadDesign);
  const clearSelection = useEditorStore((s) => s.clearSelection);

  const handleLoad = (design: (typeof designs)[number]) => {
    loadDesign(design.name, design.labelSize, design.elements);
    clearSelection();
    toast.success(`Loaded "${design.name}"`);
    void navigate({ to: '/' });
  };

  const handleImportFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    const reader = new FileReader();
    reader.onload = () => {
      const text = typeof reader.result === 'string' ? reader.result : '';
      const result = importDesignJson(text);
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      loadDesign(result.design.name, result.design.labelSize, result.design.elements);
      clearSelection();
      toast.success(`Imported "${result.design.name}"`);
      void navigate({ to: '/' });
    };
    reader.readAsText(file);
  };

  return (
    <div className="flex-1 overflow-y-auto p-4 sm:p-6">
      <div className="mx-auto max-w-3xl space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-lg font-semibold text-neutral-900">Saved Designs</h1>
            <p className="text-xs text-neutral-500">
              Stored locally in your browser. Works 100% offline.
            </p>
          </div>
          <div>
            <input
              ref={fileInputRef}
              type="file"
              accept="application/json,.json"
              className="hidden"
              onChange={handleImportFile}
            />
            <Button variant="outline" size="md" onClick={() => fileInputRef.current?.click()}>
              <Upload className="h-4 w-4" /> Import JSON
            </Button>
          </div>
        </div>

        {designs.length === 0 ? (
          <div className="rounded-xl border border-dashed border-neutral-300 bg-white p-10 text-center space-y-2">
            <FolderOpen className="h-8 w-8 text-neutral-300 mx-auto" />
            <div className="text-sm font-medium text-neutral-700">No saved labels yet</div>
            <p className="text-xs text-neutral-500">
              Design a label in the editor and click <strong>Save</strong> to store it here.
            </p>
          </div>
        ) : (
          <div className="grid gap-3 sm:grid-cols-2">
            {designs.map((design) => (
              <div
                key={design.id}
                data-testid="saved-design-card"
                className="flex flex-col justify-between gap-3 rounded-xl border border-neutral-200 bg-white p-4 shadow-2xs"
              >
                <div className="space-y-1">
                  <div className="font-semibold text-sm text-neutral-900 truncate">
                    {design.name}
                  </div>
                  <div className="text-xs text-neutral-500">
                    {design.labelSize.widthMm} × {design.labelSize.heightMm} mm
                    {design.labelSize.autoWidth ? ' (Continuous)' : ''} ·{' '}
                    {design.elements.length} element{design.elements.length === 1 ? '' : 's'}
                  </div>
                  <div className="text-[11px] text-neutral-400">
                    Updated {new Date(design.updatedAt).toLocaleString()}
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  <Button
                    variant="default"
                    size="sm"
                    className="flex-1"
                    onClick={() => handleLoad(design)}
                  >
                    Open in Editor
                  </Button>
                  <Button
                    variant="outline"
                    size="icon"
                    aria-label={`Delete ${design.name}`}
                    className="text-red-600 hover:bg-red-50"
                    onClick={() => {
                      deleteDesign(design.id);
                      toast.success(`Deleted "${design.name}"`);
                    }}
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </Button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
