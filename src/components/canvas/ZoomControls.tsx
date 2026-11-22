import { Maximize2, Minus, Plus } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useEditorStore, ZOOM_MAX, ZOOM_MIN } from '@/stores/useEditorStore';

export interface ZoomControlsProps {
  onZoomStep: (direction: 'in' | 'out') => void;
  onFit: () => void;
}

export function ZoomControls({ onZoomStep, onFit }: ZoomControlsProps) {
  const zoom = useEditorStore((s) => s.zoom);
  const pct = Math.round(zoom * 100);

  return (
    <div
      data-testid="zoom-controls"
      className="absolute bottom-3 right-3 z-20 flex items-center gap-1 rounded-lg border border-neutral-200/90 bg-white/95 p-1 shadow-sm backdrop-blur-xs"
    >
      <Button
        variant="ghost"
        size="icon"
        aria-label="Zoom out"
        disabled={zoom <= ZOOM_MIN}
        onClick={() => onZoomStep('out')}
        className="h-7 w-7"
      >
        <Minus className="h-3.5 w-3.5" />
      </Button>
      <button
        type="button"
        onClick={onFit}
        title="Fit label to viewport"
        data-testid="zoom-level"
        className="min-w-12 rounded px-1.5 py-1 text-center text-xs font-medium text-neutral-700 hover:bg-neutral-100 cursor-pointer tabular-nums"
      >
        {pct}%
      </button>
      <Button
        variant="ghost"
        size="icon"
        aria-label="Zoom in"
        disabled={zoom >= ZOOM_MAX}
        onClick={() => onZoomStep('in')}
        className="h-7 w-7"
      >
        <Plus className="h-3.5 w-3.5" />
      </Button>
      <div className="h-4 w-px bg-neutral-200 mx-0.5" />
      <Button
        variant="ghost"
        size="icon"
        aria-label="Fit to view"
        title="Fit to view"
        onClick={onFit}
        className="h-7 w-7"
      >
        <Maximize2 className="h-3.5 w-3.5" />
      </Button>
    </div>
  );
}
