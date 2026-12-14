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
  type BarcodeElement,
  type BarcodeFormat,
  type DitherAlgorithm,
  type DitherFill,
  type ImageElement,
  type LabelElement,
  type QrElement,
  type ShapeElement,
  type ShapeType,
  type TextElement,
} from '@/core/schemas/label';
import { renderBarcodeCanvas, renderQrCanvas } from '@/core/rendering/barcode';
import { getEffectiveTextFontSize } from '@/core/rendering/textMetrics';
import { Button } from '@/components/ui/button';
import { Input, Label, NumericInput, Textarea } from '@/components/ui/input';
import { AppSelect } from '@/components/ui/select';
import { AppSlider } from '@/components/ui/slider';
import { AppSwitch } from '@/components/ui/switch';

const FONT_OPTIONS = AVAILABLE_FONTS.map((f) => ({ value: f.value, label: f.label }));

const VERTICAL_ALIGN_OPTIONS = [
  { value: 'top', label: 'Top' },
  { value: 'middle', label: 'Middle' },
  { value: 'bottom', label: 'Bottom' },
];

const TEXT_COLOR_OPTIONS = [
  { value: 'black', label: 'Black' },
  { value: 'white', label: 'White' },
];

const TEXT_BG_OPTIONS = [
  { value: 'transparent', label: 'Transparent' },
  { value: 'white', label: 'White' },
  { value: 'black', label: 'Black' },
];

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

type UpdateElementFn = (patch: Partial<LabelElement>) => void;

export function TextSection({
  element,
  update,
}: {
  element: TextElement;
  update: UpdateElementFn;
}) {
  const displayedFontSize = getEffectiveTextFontSize(element);

  return (
    <div className="space-y-3">
      <div className="space-y-1">
        <Label htmlFor="prop-text-content">Text</Label>
        <Textarea
          id="prop-text-content"
          value={element.text}
          onChange={(e) => update({ text: e.target.value })}
          rows={2}
        />
      </div>

      <div className="flex items-center justify-between py-0.5">
        <Label htmlFor="prop-auto-scale">Auto-fit text to box</Label>
        <AppSwitch
          id="prop-auto-scale"
          ariaLabel="Auto-fit text to box"
          checked={element.autoScale}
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
          checked={element.autoWidth}
          onCheckedChange={(checked) => update({ autoWidth: checked })}
        />
      </div>

      <div className="grid grid-cols-2 gap-2">
        <div className="space-y-1">
          <Label htmlFor="prop-font-size">Font Size</Label>
          <NumericInput
            id="prop-font-size"
            min={6}
            max={400}
            disabled={element.autoScale}
            value={displayedFontSize}
            onValueChange={(val) => update({ fontSize: val })}
          />
        </div>
        <div className="space-y-1">
          <Label>Style</Label>
          <div className="flex gap-1">
            <Button
              size="icon"
              aria-label="Bold"
              active={element.fontWeight === 'bold'}
              onClick={() =>
                update({ fontWeight: element.fontWeight === 'bold' ? 'normal' : 'bold' })
              }
            >
              <Bold className="h-3.5 w-3.5" />
            </Button>
            <Button
              size="icon"
              aria-label="Italic"
              active={element.fontStyle === 'italic'}
              onClick={() =>
                update({ fontStyle: element.fontStyle === 'italic' ? 'normal' : 'italic' })
              }
            >
              <Italic className="h-3.5 w-3.5" />
            </Button>
            <Button
              size="icon"
              aria-label="Underline"
              active={element.textDecoration === 'underline'}
              onClick={() =>
                update({
                  textDecoration: element.textDecoration === 'underline' ? 'none' : 'underline',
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
          value={element.fontFamily}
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
              active={element.align === 'left'}
              onClick={() => update({ align: 'left' })}
            >
              <AlignLeft className="h-3.5 w-3.5" />
            </Button>
            <Button
              size="icon"
              aria-label="Align center"
              active={element.align === 'center'}
              onClick={() => update({ align: 'center' })}
            >
              <AlignCenter className="h-3.5 w-3.5" />
            </Button>
            <Button
              size="icon"
              aria-label="Align right"
              active={element.align === 'right'}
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
            value={element.verticalAlign}
            options={VERTICAL_ALIGN_OPTIONS}
            onValueChange={(val) => update({ verticalAlign: val as 'top' | 'middle' | 'bottom' })}
          />
        </div>
      </div>

      <div className="grid grid-cols-2 gap-2">
        <div className="space-y-1">
          <Label>Text Color</Label>
          <AppSelect
            ariaLabel="Text color"
            value={element.color}
            options={TEXT_COLOR_OPTIONS}
            onValueChange={(val) => update({ color: val as 'black' | 'white' })}
          />
        </div>
        <div className="space-y-1">
          <Label>Background</Label>
          <AppSelect
            ariaLabel="Text background"
            value={element.background}
            options={TEXT_BG_OPTIONS}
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
          checked={element.noWrap}
          onCheckedChange={(checked) => update({ noWrap: checked })}
        />
      </div>
    </div>
  );
}

export function ShapeSection({
  element,
  update,
}: {
  element: ShapeElement;
  update: UpdateElementFn;
}) {
  return (
    <div className="space-y-3">
      <div className="space-y-1">
        <Label>Shape Type</Label>
        <AppSelect
          ariaLabel="Shape type"
          value={element.shapeType}
          options={SHAPE_OPTIONS}
          onValueChange={(val) => update({ shapeType: val as ShapeType })}
        />
      </div>

      {element.shapeType !== 'line' && (
        <div className="space-y-1">
          <Label>Fill</Label>
          <AppSelect
            ariaLabel="Shape fill"
            value={element.fill}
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
            value={element.stroke}
            options={STROKE_OPTIONS}
            onValueChange={(val) => update({ stroke: val as 'none' | 'black' | 'white' })}
          />
        </div>
        <div className="space-y-1">
          <Label htmlFor="prop-stroke-width">Stroke px</Label>
          <NumericInput
            id="prop-stroke-width"
            min={1}
            max={20}
            value={element.strokeWidth}
            onValueChange={(val) => update({ strokeWidth: val })}
          />
        </div>
      </div>

      {element.shapeType === 'rectangle' && (
        <div className="space-y-1">
          <div className="flex justify-between">
            <Label>Corner Radius</Label>
            <span className="text-neutral-500 tabular-nums">{element.cornerRadius}px</span>
          </div>
          <AppSlider
            ariaLabel="Corner radius"
            value={element.cornerRadius}
            min={0}
            max={40}
            onValueChange={(val) => update({ cornerRadius: val })}
          />
        </div>
      )}
    </div>
  );
}

export function BarcodeSection({
  element,
  update,
}: {
  element: BarcodeElement;
  update: UpdateElementFn;
}) {
  const barcodeStatus = renderBarcodeCanvas(element);

  return (
    <div className="space-y-3">
      <div className="space-y-1">
        <Label htmlFor="prop-barcode-data">Barcode Data</Label>
        <Input
          id="prop-barcode-data"
          value={element.barcodeData}
          onChange={(e) => update({ barcodeData: e.target.value })}
        />
      </div>
      <div className="space-y-1">
        <Label>Format</Label>
        <AppSelect
          ariaLabel="Barcode format"
          value={element.barcodeFormat}
          options={BARCODE_FORMAT_OPTIONS}
          onValueChange={(val) => update({ barcodeFormat: val as BarcodeFormat })}
        />
      </div>
      <div className="flex items-center justify-between py-0.5">
        <Label htmlFor="prop-barcode-text">Show human-readable text</Label>
        <AppSwitch
          id="prop-barcode-text"
          checked={element.showText}
          onCheckedChange={(checked) => update({ showText: checked })}
        />
      </div>
      {barcodeStatus.error && (
        <div className="flex items-start gap-2 rounded-md border border-red-200 bg-red-50 p-2 text-red-700">
          <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
          <span>{barcodeStatus.error}</span>
        </div>
      )}
      {!barcodeStatus.error && barcodeStatus.tooSmall && (
        <div className="flex items-start gap-2 rounded-md border border-amber-200 bg-amber-50 p-2 text-amber-800">
          <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
          <span>Barcode may be too narrow to scan reliably. Widen the element.</span>
        </div>
      )}
    </div>
  );
}

export function QrSection({
  element,
  update,
}: {
  element: QrElement;
  update: UpdateElementFn;
}) {
  const qrStatus = renderQrCanvas(element);

  return (
    <div className="space-y-3">
      <div className="space-y-1">
        <Label htmlFor="prop-qr-data">QR Content</Label>
        <Textarea
          id="prop-qr-data"
          value={element.qrData}
          onChange={(e) => update({ qrData: e.target.value })}
          rows={2}
        />
      </div>
      <div className="space-y-1">
        <Label>Error Correction</Label>
        <AppSelect
          ariaLabel="QR error correction"
          value={element.errorCorrection}
          options={QR_EC_OPTIONS}
          onValueChange={(val) => update({ errorCorrection: val as 'L' | 'M' | 'Q' | 'H' })}
        />
      </div>
      {qrStatus.error && (
        <div className="flex items-start gap-2 rounded-md border border-red-200 bg-red-50 p-2 text-red-700">
          <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
          <span>{qrStatus.error}</span>
        </div>
      )}
      {!qrStatus.error && qrStatus.tooSmall && (
        <div className="flex items-start gap-2 rounded-md border border-amber-200 bg-amber-50 p-2 text-amber-800">
          <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
          <span>QR code is very small and may not scan cleanly.</span>
        </div>
      )}
    </div>
  );
}

export function ImageSection({
  element,
  update,
}: {
  element: ImageElement;
  update: UpdateElementFn;
}) {
  return (
    <div className="space-y-3">
      <div className="space-y-1">
        <Label>Dithering</Label>
        <AppSelect
          ariaLabel="Image dithering algorithm"
          value={element.dither}
          options={DITHER_OPTIONS}
          onValueChange={(val) => update({ dither: val as DitherAlgorithm })}
        />
      </div>

      <div className="space-y-1">
        <div className="flex justify-between">
          <Label>Brightness</Label>
          <span className="text-neutral-500 tabular-nums">{element.brightness}</span>
        </div>
        <AppSlider
          ariaLabel="Brightness"
          value={element.brightness}
          min={-100}
          max={100}
          onValueChange={(val) => update({ brightness: val })}
        />
      </div>

      <div className="space-y-1">
        <div className="flex justify-between">
          <Label>Contrast</Label>
          <span className="text-neutral-500 tabular-nums">{element.contrast}</span>
        </div>
        <AppSlider
          ariaLabel="Contrast"
          value={element.contrast}
          min={-100}
          max={100}
          onValueChange={(val) => update({ contrast: val })}
        />
      </div>

      <div className="flex items-center justify-between py-0.5">
        <Label htmlFor="prop-lock-ar">Lock aspect ratio</Label>
        <AppSwitch
          id="prop-lock-ar"
          checked={element.lockAspectRatio}
          onCheckedChange={(checked) => update({ lockAspectRatio: checked })}
        />
      </div>
    </div>
  );
}

export function GeometrySection({
  element,
  update,
  onReorder,
  onDuplicate,
  onDelete,
}: {
  element: LabelElement;
  update: UpdateElementFn;
  onReorder: (direction: 'forward' | 'backward') => void;
  onDuplicate: () => void;
  onDelete: () => void;
}) {
  const minSize = ELEMENT_MIN_SIZES[element.type];

  return (
    <div className="border-t border-neutral-200 pt-3 space-y-3">
      <div className="font-semibold text-neutral-700">Position & Size (px)</div>
      <div className="grid grid-cols-2 gap-2">
        <div className="space-y-1">
          <Label htmlFor="prop-x">X</Label>
          <NumericInput
            id="prop-x"
            value={Math.round(element.x)}
            onValueChange={(val) => update({ x: val })}
          />
        </div>
        <div className="space-y-1">
          <Label htmlFor="prop-y">Y</Label>
          <NumericInput
            id="prop-y"
            value={Math.round(element.y)}
            onValueChange={(val) => update({ y: val })}
          />
        </div>
        <div className="space-y-1">
          <Label htmlFor="prop-w">Width</Label>
          <NumericInput
            id="prop-w"
            min={minSize.width}
            value={Math.round(element.width)}
            onValueChange={(val) => update({ width: val })}
          />
        </div>
        <div className="space-y-1">
          <Label htmlFor="prop-h">Height</Label>
          <NumericInput
            id="prop-h"
            min={minSize.height}
            value={Math.round(element.height)}
            onValueChange={(val) => update({ height: val })}
          />
        </div>
      </div>

      <div className="space-y-1">
        <Label htmlFor="prop-rotation">Rotation (°)</Label>
        <NumericInput
          id="prop-rotation"
          min={-360}
          max={360}
          value={Math.round(element.rotation)}
          onValueChange={(val) => update({ rotation: ((val % 360) + 360) % 360 })}
        />
      </div>

      <div className="flex items-center gap-1.5 pt-1">
        <Button
          variant="outline"
          size="sm"
          className="flex-1"
          title="Bring forward"
          onClick={() => onReorder('forward')}
        >
          <ArrowUp className="h-3.5 w-3.5" /> Forward
        </Button>
        <Button
          variant="outline"
          size="sm"
          className="flex-1"
          title="Send backward"
          onClick={() => onReorder('backward')}
        >
          <ArrowDown className="h-3.5 w-3.5" /> Back
        </Button>
      </div>

      <div className="flex items-center gap-1.5">
        <Button variant="outline" size="sm" className="flex-1" onClick={onDuplicate}>
          <Copy className="h-3.5 w-3.5" /> Duplicate
        </Button>
        <Button variant="destructive" size="sm" className="flex-1" onClick={onDelete}>
          <Trash2 className="h-3.5 w-3.5" /> Delete
        </Button>
      </div>
    </div>
  );
}
