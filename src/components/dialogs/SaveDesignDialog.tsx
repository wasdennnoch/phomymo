import { useEffect, useState } from 'react';
import { Download, ImageDown, Save } from 'lucide-react';
import { toast } from 'sonner';
import { PX_PER_MM } from '@/core/schemas/label';
import { getPrinterDriver } from '@/core/printers/registry';
import {
  dpiToCanvasScale,
  preloadElementImages,
  renderElementsToCanvas,
} from '@/core/rendering/rasterizer';
import { useDesignStore } from '@/stores/useDesignStore';
import { useLibraryStore } from '@/stores/useLibraryStore';
import { usePrinterStore } from '@/stores/usePrinterStore';
import { AppDialog } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input, Label } from '@/components/ui/input';

export interface SaveDesignDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export function SaveDesignDialog({ open, onOpenChange }: SaveDesignDialogProps) {
  const currentDesignName = useDesignStore((s) => s.currentDesignName);
  const elements = useDesignStore((s) => s.elements);
  const labelSize = useDesignStore((s) => s.labelSize);
  const setDesignName = useDesignStore((s) => s.setDesignName);
  const saveDesign = useLibraryStore((s) => s.saveDesign);
  const exportDesignJson = useLibraryStore((s) => s.exportDesignJson);
  const printerId = usePrinterStore((s) => s.settings.printerId);
  const activeDpi = getPrinterDriver(printerId).definition.dpi;

  const [name, setName] = useState(currentDesignName);

  useEffect(() => {
    if (open) setName(currentDesignName);
  }, [open, currentDesignName]);

  const handleSave = () => {
    const trimmed = name.trim() || 'Untitled Label';
    setDesignName(trimmed);
    saveDesign(trimmed, labelSize, elements);
    toast.success(`Saved "${trimmed}"`);
    onOpenChange(false);
  };

  const handleDownloadJson = () => {
    const trimmed = name.trim() || 'label';
    const json = exportDesignJson(trimmed, labelSize, elements);
    const blob = new Blob([json], { type: 'application/json' });
    triggerDownload(blob, `${slugify(trimmed)}.phomymo.json`);
    toast.success('Exported JSON design');
  };

  const handleDownloadPng = async () => {
    const trimmed = name.trim() || 'label';
    const loaded = await preloadElementImages(elements);
    const canvas = renderElementsToCanvas(
      elements,
      labelSize.widthMm * PX_PER_MM,
      labelSize.heightMm * PX_PER_MM,
      labelSize.shape,
      loaded,
      dpiToCanvasScale(activeDpi)
    );
    canvas.toBlob((blob) => {
      if (!blob) return;
      triggerDownload(blob, `${slugify(trimmed)}.png`);
      toast.success(`Exported ${activeDpi} DPI PNG`);
    }, 'image/png');
  };

  return (
    <AppDialog
      open={open}
      onOpenChange={onOpenChange}
      title="Save & Export Label"
      description={`Save locally to this browser or export as JSON / ${activeDpi} DPI PNG.`}
    >
      <div className="space-y-4">
        <div className="space-y-1.5">
          <Label htmlFor="save-design-name">Design Name</Label>
          <Input
            id="save-design-name"
            value={name}
            onChange={(e) => setName(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') handleSave();
            }}
            placeholder="e.g. Kitchen Spice Jar"
          />
        </div>

        <div className="flex flex-col gap-2">
          <Button variant="default" size="md" onClick={handleSave} className="w-full">
            <Save className="h-4 w-4" /> Save to Browser Library
          </Button>
          <div className="grid grid-cols-2 gap-2">
            <Button variant="outline" size="md" onClick={handleDownloadJson}>
              <Download className="h-4 w-4" /> Export JSON
            </Button>
            <Button variant="outline" size="md" onClick={() => void handleDownloadPng()}>
              <ImageDown className="h-4 w-4" /> Export PNG
            </Button>
          </div>
        </div>
      </div>
    </AppDialog>
  );
}

function slugify(text: string): string {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '') || 'label';
}

function triggerDownload(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
