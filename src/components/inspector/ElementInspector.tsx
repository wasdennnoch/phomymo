import {
  AlignCenter,
  AlignLeft,
  AlignRight,
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  Bold,
  Copy,
  Italic,
  Trash2,
  Underline,
} from 'lucide-react';
import {
  AVAILABLE_FONTS,
  ELEMENT_MIN_SIZES,
  type BarcodeFormat,
  type DitherAlgorithm,
  type DitherFill,
  type LabelElement,
  type ShapeType,
} from '@/core/schemas/label';
import { renderBarcodeCanvas, renderQrCanvas } from '@/core/rendering/barcode';
import { getEffectiveTextFontSize } from '@/core/rendering/textMetrics';
import { useDesignStore } from '@/stores/useDesignStore';
import { useEditorStore } from '@/stores/useEditorStore';
import { Button } from '@/components/ui/button';
import { Input, Label, Textarea } from '@/components/ui/input';
import { AppSelect } from '@/components/ui/select';
import { AppSlider } from '@/components/ui/slider';
import { AppSwitch } from '@/components/ui/switch';

const SHAPE_OPTIONS: Array<{ value: ShapeType; label: string }> = [
  { value: 'rectangle', label: 'Rectangle' },
  { value: 'ellipse', label: 'Ellipse' },
  { value: 'triangle', label: 'Triangle' },
  { value: 'line', label: 'Line' },
];

const FILL_OPTIONS: Array<{ value: DitherFill; label: string }> = [
  { value: 'black', label: 'Black' },
  { value: 'white', label: 'White' },
  { value: 'none', label: 'None' },
  { value: 'dither-25', label: '25% Dither' },
  { value: 'dither-50', label: '50% Dither' },
  { value: 'dither-75', label: '75% Dither' },
];

const STROKE_OPTIONS = [
  { value: 'none', label: 'None' },
  { value: 'black', label: 'Black' },
  { value: 'white', label: 'White' },
];

const BARCODE_FORMAT_OPTIONS: Array<{ value: BarcodeFormat; label: string }> = [
  { value: 'CODE128', label: 'CODE 128' },
  { value: 'EAN13', label: 'EAN-13' },
  { value: 'CODE39', label: 'CODE 39' },
  { value: 'UPCA', label: 'UPC-A' },
];

const QR_EC_OPTIONS = [
  { value: 'L', label: 'Low (7%)' },
  { value: 'M', label: 'Medium (15%)' },
  { value: 'Q', label: 'Quartile (25%)' },
  { value: 'H', label: 'High (30%)' },
];

const DITHER_OPTIONS: Array<{ value: DitherAlgorithm; label: string }> = [
  { value: 'floyd-steinberg', label: 'Floyd-Steinberg' },
  { value: 'atkinson', label: 'Atkinson' },
  { value: 'ordered', label: 'Ordered (Bayer)' },
  { value: 'threshold', label: 'Threshold (1-bit)' },
];

const FONT_OPTIONS = AVAILABLE_FONTS.map((f) => ({ value: f.value, label: f.label }));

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
            Size: <span className="font-medium text-neutral-900">{labelSize.widthMm} × {labelSize.heightMm} mm</span>
          </div>
          <div>
            Mode:{' '}
            <span className="font-medium text-neutral-900">
              {labelSize.autoWidth ? 'Continuous (Auto-fit)' : labelSize.continuous ? 'Fixed Tape' : 'Die-Cut'}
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
  const minSize = ELEMENT_MIN_SIZES[selected.type];

  const barcodeStatus = selected.type === 'barcode' ? renderBarcodeCanvas(selected) : null;
  const qrStatus = selected.type === 'qr' ? renderQrCanvas(selected) : null;
  const displayedFontSize = selected.type === 'text' ? getEffectiveTextFontSize(selected) : 24;

  return (
    <div className="space-y-4 text-xs" data-testid="element-inspector">
      {selected.type === 'text' && (
        <div className="space-y-3">
          <div className="space-y-1">
            <Label htmlFor="prop-text-content">Text</Label>
            <Textarea
              id="prop-text-content"
              value={selected.text}
              onChange={(e) => update({ text: e.target.value })}
              rows={2}
            />
          </div>

          <div className="flex items-center justify-between py-0.5">
            <Label htmlFor="prop-auto-scale">Auto-fit text to box</Label>
            <AppSwitch
              id="prop-auto-scale"
              ariaLabel="Auto-fit text to box"
              checked={selected.autoScale}
              onCheckedChange={(checked) => {
                if (!checked) {
                  update({
                    autoScale: false,
                    fontSize: Math.min(400, Math.max(6, Math.round(displayedFontSize))),
                  });
                } else {
                  update({ autoScale: true });
                }
              }}
            />
          </div>

          <div className="flex items-center justify-between py-0.5">
            <Label htmlFor="prop-auto-width">Auto-fit width to content</Label>
            <AppSwitch
              id="prop-auto-width"
              ariaLabel="Auto-fit width to content"
              checked={selected.autoWidth}
              onCheckedChange={(checked) => update({ autoWidth: checked })}
            />
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div className="space-y-1">
              <Label htmlFor="prop-font-size">Font Size</Label>
              <Input
                id="prop-font-size"
                type="number"
                min={6}
                max={400}
                disabled={selected.autoScale}
                value={displayedFontSize}
                onChange={(e) => {
                  const val = Number(e.target.value);
                  if (Number.isFinite(val) && val >= 6) update({ fontSize: Math.min(400, val) });
                }}
              />
            </div>
            <div className="space-y-1">
              <Label>Style</Label>
              <div className="flex gap-1">
                <Button
                  size="icon"
                  aria-label="Bold"
                  active={selected.fontWeight === 'bold'}
                  onClick={() =>
                    update({ fontWeight: selected.fontWeight === 'bold' ? 'normal' : 'bold' })
                  }
                >
                  <Bold className="h-3.5 w-3.5" />
                </Button>
                <Button
                  size="icon"
                  aria-label="Italic"
                  active={selected.fontStyle === 'italic'}
                  onClick={() =>
                    update({ fontStyle: selected.fontStyle === 'italic' ? 'normal' : 'italic' })
                  }
                >
                  <Italic className="h-3.5 w-3.5" />
                </Button>
                <Button
                  size="icon"
                  aria-label="Underline"
                  active={selected.textDecoration === 'underline'}
                  onClick={() =>
                    update({
                      textDecoration: selected.textDecoration === 'underline' ? 'none' : 'underline',
                    })
                  }
                >
                  <Underline className="h-3.5 w-3.5" />
                </Button>
              </div>
            </div>
          </div>

          <div className="space-y-1">
            <Label>Font</Label>
            <AppSelect
              ariaLabel="Font family"
              value={selected.fontFamily}
              options={FONT_OPTIONS}
              onValueChange={(val) => update({ fontFamily: val })}
            />
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div className="space-y-1">
              <Label>Horizontal Align</Label>
              <div className="flex gap-1">
                <Button
                  size="icon"
                  aria-label="Align left"
                  active={selected.align === 'left'}
                  onClick={() => update({ align: 'left' })}
                >
                  <AlignLeft className="h-3.5 w-3.5" />
                </Button>
                <Button
                  size="icon"
                  aria-label="Align center"
                  active={selected.align === 'center'}
                  onClick={() => update({ align: 'center' })}
                >
                  <AlignCenter className="h-3.5 w-3.5" />
                </Button>
                <Button
                  size="icon"
                  aria-label="Align right"
                  active={selected.align === 'right'}
                  onClick={() => update({ align: 'right' })}
                >
                  <AlignRight className="h-3.5 w-3.5" />
                </Button>
              </div>
            </div>
            <div className="space-y-1">
              <Label>Vertical Align</Label>
              <AppSelect
                ariaLabel="Vertical align"
                value={selected.verticalAlign}
                options={[
                  { value: 'top', label: 'Top' },
                  { value: 'middle', label: 'Middle' },
                  { value: 'bottom', label: 'Bottom' },
                ]}
                onValueChange={(val) =>
                  update({ verticalAlign: val as 'top' | 'middle' | 'bottom' })
                }
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div className="space-y-1">
              <Label>Text Color</Label>
              <AppSelect
                ariaLabel="Text color"
                value={selected.color}
                options={[
                  { value: 'black', label: 'Black' },
                  { value: 'white', label: 'White' },
                ]}
                onValueChange={(val) => update({ color: val as 'black' | 'white' })}
              />
            </div>
            <div className="space-y-1">
              <Label>Background</Label>
              <AppSelect
                ariaLabel="Text background"
                value={selected.background}
                options={[
                  { value: 'transparent', label: 'Transparent' },
                  { value: 'white', label: 'White' },
                  { value: 'black', label: 'Black' },
                ]}
                onValueChange={(val) =>
                  update({ background: val as 'transparent' | 'white' | 'black' })
                }
              />
            </div>
          </div>

          <div className="flex items-center justify-between py-0.5">
            <Label htmlFor="prop-no-wrap">Single line (No wrap)</Label>
            <AppSwitch
              id="prop-no-wrap"
              checked={selected.noWrap}
              onCheckedChange={(checked) => update({ noWrap: checked })}
            />
          </div>
        </div>
      )}

      {selected.type === 'shape' && (
        <div className="space-y-3">
          <div className="space-y-1">
            <Label>Shape Type</Label>
            <AppSelect
              ariaLabel="Shape type"
              value={selected.shapeType}
              options={SHAPE_OPTIONS}
              onValueChange={(val) => update({ shapeType: val as ShapeType })}
            />
          </div>

          {selected.shapeType !== 'line' && (
            <div className="space-y-1">
              <Label>Fill</Label>
              <AppSelect
                ariaLabel="Shape fill"
                value={selected.fill}
                options={FILL_OPTIONS}
                onValueChange={(val) => update({ fill: val as DitherFill })}
              />
            </div>
          )}

          <div className="grid grid-cols-2 gap-2">
            <div className="space-y-1">
              <Label>Stroke</Label>
              <AppSelect
                ariaLabel="Shape stroke"
                value={selected.stroke}
                options={STROKE_OPTIONS}
                onValueChange={(val) => update({ stroke: val as 'none' | 'black' | 'white' })}
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="prop-stroke-width">Stroke px</Label>
              <Input
                id="prop-stroke-width"
                type="number"
                min={1}
                max={20}
                value={selected.strokeWidth}
                onChange={(e) => {
                  const val = Number(e.target.value);
                  if (Number.isFinite(val)) update({ strokeWidth: Math.max(1, Math.min(20, val)) });
                }}
              />
            </div>
          </div>

          {selected.shapeType === 'rectangle' && (
            <div className="space-y-1">
              <div className="flex justify-between">
                <Label>Corner Radius</Label>
                <span className="text-neutral-500 tabular-nums">{selected.cornerRadius}px</span>
              </div>
              <AppSlider
                ariaLabel="Corner radius"
                value={selected.cornerRadius}
                min={0}
                max={40}
                onValueChange={(val) => update({ cornerRadius: val })}
              />
            </div>
          )}
        </div>
      )}

      {selected.type === 'barcode' && (
        <div className="space-y-3">
          <div className="space-y-1">
            <Label htmlFor="prop-barcode-data">Barcode Data</Label>
            <Input
              id="prop-barcode-data"
              value={selected.barcodeData}
              onChange={(e) => update({ barcodeData: e.target.value })}
            />
          </div>
          <div className="space-y-1">
            <Label>Format</Label>
            <AppSelect
              ariaLabel="Barcode format"
              value={selected.barcodeFormat}
              options={BARCODE_FORMAT_OPTIONS}
              onValueChange={(val) => update({ barcodeFormat: val as BarcodeFormat })}
            />
          </div>
          <div className="flex items-center justify-between py-0.5">
            <Label htmlFor="prop-barcode-text">Show human-readable text</Label>
            <AppSwitch
              id="prop-barcode-text"
              checked={selected.showText}
              onCheckedChange={(checked) => update({ showText: checked })}
            />
          </div>
          {barcodeStatus?.error && (
            <div className="flex items-start gap-2 rounded-md border border-red-200 bg-red-50 p-2 text-red-700">
              <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
              <span>{barcodeStatus.error}</span>
            </div>
          )}
          {!barcodeStatus?.error && barcodeStatus?.tooSmall && (
            <div className="flex items-start gap-2 rounded-md border border-amber-200 bg-amber-50 p-2 text-amber-800">
              <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
              <span>Barcode may be too narrow to scan reliably. Widen the element.</span>
            </div>
          )}
        </div>
      )}

      {selected.type === 'qr' && (
        <div className="space-y-3">
          <div className="space-y-1">
            <Label htmlFor="prop-qr-data">QR Content</Label>
            <Textarea
              id="prop-qr-data"
              value={selected.qrData}
              onChange={(e) => update({ qrData: e.target.value })}
              rows={2}
            />
          </div>
          <div className="space-y-1">
            <Label>Error Correction</Label>
            <AppSelect
              ariaLabel="QR error correction"
              value={selected.errorCorrection}
              options={QR_EC_OPTIONS}
              onValueChange={(val) => update({ errorCorrection: val as 'L' | 'M' | 'Q' | 'H' })}
            />
          </div>
          {qrStatus?.error && (
            <div className="flex items-start gap-2 rounded-md border border-red-200 bg-red-50 p-2 text-red-700">
              <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
              <span>{qrStatus.error}</span>
            </div>
          )}
          {!qrStatus?.error && qrStatus?.tooSmall && (
            <div className="flex items-start gap-2 rounded-md border border-amber-200 bg-amber-50 p-2 text-amber-800">
              <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
              <span>QR code is very small and may not scan cleanly on 12mm tape.</span>
            </div>
          )}
        </div>
      )}

      {selected.type === 'image' && (
        <div className="space-y-3">
          <div className="space-y-1">
            <Label>Dithering</Label>
            <AppSelect
              ariaLabel="Image dithering algorithm"
              value={selected.dither}
              options={DITHER_OPTIONS}
              onValueChange={(val) => update({ dither: val as DitherAlgorithm })}
            />
          </div>

          <div className="space-y-1">
            <div className="flex justify-between">
              <Label>Brightness</Label>
              <span className="text-neutral-500 tabular-nums">{selected.brightness}</span>
            </div>
            <AppSlider
              ariaLabel="Brightness"
              value={selected.brightness}
              min={-100}
              max={100}
              onValueChange={(val) => update({ brightness: val })}
            />
          </div>

          <div className="space-y-1">
            <div className="flex justify-between">
              <Label>Contrast</Label>
              <span className="text-neutral-500 tabular-nums">{selected.contrast}</span>
            </div>
            <AppSlider
              ariaLabel="Contrast"
              value={selected.contrast}
              min={-100}
              max={100}
              onValueChange={(val) => update({ contrast: val })}
            />
          </div>

          <div className="flex items-center justify-between py-0.5">
            <Label htmlFor="prop-lock-ar">Lock aspect ratio</Label>
            <AppSwitch
              id="prop-lock-ar"
              checked={selected.lockAspectRatio}
              onCheckedChange={(checked) => update({ lockAspectRatio: checked })}
            />
          </div>
        </div>
      )}

      {/* Position, Size & Actions (shared for all elements) */}
      <div className="border-t border-neutral-200 pt-3 space-y-3">
        <div className="font-semibold text-neutral-700">Position & Size (px)</div>
        <div className="grid grid-cols-2 gap-2">
          <div className="space-y-1">
            <Label htmlFor="prop-x">X</Label>
            <Input
              id="prop-x"
              type="number"
              value={Math.round(selected.x)}
              onChange={(e) => {
                const val = Number(e.target.value);
                if (Number.isFinite(val)) update({ x: val });
              }}
            />
          </div>
          <div className="space-y-1">
            <Label htmlFor="prop-y">Y</Label>
            <Input
              id="prop-y"
              type="number"
              value={Math.round(selected.y)}
              onChange={(e) => {
                const val = Number(e.target.value);
                if (Number.isFinite(val)) update({ y: val });
              }}
            />
          </div>
          <div className="space-y-1">
            <Label htmlFor="prop-w">Width</Label>
            <Input
              id="prop-w"
              type="number"
              min={minSize.width}
              value={Math.round(selected.width)}
              onChange={(e) => {
                const val = Number(e.target.value);
                if (Number.isFinite(val)) update({ width: Math.max(minSize.width, val) });
              }}
            />
          </div>
          <div className="space-y-1">
            <Label htmlFor="prop-h">Height</Label>
            <Input
              id="prop-h"
              type="number"
              min={minSize.height}
              value={Math.round(selected.height)}
              onChange={(e) => {
                const val = Number(e.target.value);
                if (Number.isFinite(val)) update({ height: Math.max(minSize.height, val) });
              }}
            />
          </div>
        </div>

        <div className="space-y-1">
          <Label htmlFor="prop-rotation">Rotation (°)</Label>
          <Input
            id="prop-rotation"
            type="number"
            min={-360}
            max={360}
            value={Math.round(selected.rotation)}
            onChange={(e) => {
              const val = Number(e.target.value);
              if (Number.isFinite(val)) update({ rotation: ((val % 360) + 360) % 360 });
            }}
          />
        </div>

        <div className="flex items-center gap-1.5 pt-1">
          <Button
            variant="outline"
            size="sm"
            className="flex-1"
            title="Bring forward"
            onClick={() => reorderElement(selected.id, 'forward')}
          >
            <ArrowUp className="h-3.5 w-3.5" /> Forward
          </Button>
          <Button
            variant="outline"
            size="sm"
            className="flex-1"
            title="Send backward"
            onClick={() => reorderElement(selected.id, 'backward')}
          >
            <ArrowDown className="h-3.5 w-3.5" /> Back
          </Button>
        </div>

        <div className="flex items-center gap-1.5">
          <Button
            variant="outline"
            size="sm"
            className="flex-1"
            onClick={() => {
              const clones = duplicateElements([selected.id]);
              select(clones);
            }}
          >
            <Copy className="h-3.5 w-3.5" /> Duplicate
          </Button>
          <Button
            variant="destructive"
            size="sm"
            className="flex-1"
            onClick={() => {
              deleteElements([selected.id]);
              clearSelection();
            }}
          >
            <Trash2 className="h-3.5 w-3.5" /> Delete
          </Button>
        </div>
      </div>
    </div>
  );
}
