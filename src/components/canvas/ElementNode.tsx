import { useEffect, useMemo, useRef, useState } from 'react';
import { Group, Shape } from 'react-konva';
import type Konva from 'konva';
import type { LabelElement } from '@/core/schemas/label';
import { drawTextElement } from '@/core/rendering/textMetrics';
import {
  drawShapeElement,
  getCachedImage,
  loadImage,
  renderDitheredImageCanvas,
} from '@/core/rendering/rasterizer';
import { renderBarcodeCanvas, renderQrCanvas } from '@/core/rendering/barcode';

export interface ElementGeometryOverride {
  x: number;
  y: number;
  width: number;
  height: number;
  rotation: number;
}

export interface ElementNodeProps {
  element: LabelElement;
  override?: ElementGeometryOverride;
  draggable: boolean;
  hidden?: boolean;
  onSelect: (e: Konva.KonvaEventObject<MouseEvent | TouchEvent>) => void;
  onDoubleActivate: () => void;
  onDragStart: (e: Konva.KonvaEventObject<DragEvent>) => void;
  onDragMove: (e: Konva.KonvaEventObject<DragEvent>) => void;
  onDragEnd: (e: Konva.KonvaEventObject<DragEvent>) => void;
  onTransformStart: (e: Konva.KonvaEventObject<Event>) => void;
  onTransform: (e: Konva.KonvaEventObject<Event>) => void;
  onTransformEnd: (e: Konva.KonvaEventObject<Event>) => void;
  registerNode: (id: string, node: Konva.Group | null) => void;
}

export function ElementNode({
  element,
  override,
  draggable,
  hidden = false,
  onSelect,
  onDoubleActivate,
  onDragStart,
  onDragMove,
  onDragEnd,
  onTransformStart,
  onTransform,
  onTransformEnd,
  registerNode,
}: ElementNodeProps) {
  const groupRef = useRef<Konva.Group | null>(null);
  const [loadedImg, setLoadedImg] = useState<HTMLImageElement | null>(() =>
    element.type === 'image' ? getCachedImage(element.imageData) : null
  );

  const effectiveElement = useMemo(
    () => (override ? ({ ...element, ...override } as LabelElement) : element),
    [element, override]
  );

  useEffect(() => {
    registerNode(element.id, groupRef.current);
    return () => registerNode(element.id, null);
  }, [element.id, registerNode]);

  useEffect(() => {
    if (element.type !== 'image') return;
    let active = true;
    const cached = getCachedImage(element.imageData);
    if (cached) {
      setLoadedImg(cached);
      return;
    }
    loadImage(element.imageData)
      .then((img) => {
        if (active) setLoadedImg(img);
      })
      .catch(() => {
        if (active) setLoadedImg(null);
      });
    return () => {
      active = false;
    };
  }, [element.type, element.type === 'image' ? element.imageData : null]);

  const ditheredImageCanvas = useMemo(() => {
    if (effectiveElement.type !== 'image' || !loadedImg) return null;
    return renderDitheredImageCanvas(effectiveElement, loadedImg);
  }, [effectiveElement, loadedImg]);

  const codeResult = useMemo(() => {
    if (effectiveElement.type === 'barcode') {
      return renderBarcodeCanvas(effectiveElement);
    }
    if (effectiveElement.type === 'qr') {
      return renderQrCanvas(effectiveElement);
    }
    return null;
  }, [effectiveElement]);

  const { x, y, width, height, rotation } = effectiveElement;

  return (
    <Group
      ref={groupRef}
      id={element.id}
      name="label-element"
      x={x + width / 2}
      y={y + height / 2}
      offsetX={width / 2}
      offsetY={height / 2}
      width={width}
      height={height}
      rotation={rotation}
      draggable={draggable}
      visible={!hidden}
      onMouseDown={onSelect}
      onTouchStart={onSelect}
      onDblClick={onDoubleActivate}
      onDblTap={onDoubleActivate}
      onDragStart={onDragStart}
      onDragMove={onDragMove}
      onDragEnd={onDragEnd}
      onTransformStart={onTransformStart}
      onTransform={onTransform}
      onTransformEnd={onTransformEnd}
    >
      <Shape
        width={width}
        height={height}
        perfectDrawEnabled={false}
        sceneFunc={(context) => {
          const ctx = context._context as CanvasRenderingContext2D;
          if (effectiveElement.type === 'text') {
            drawTextElement(ctx, effectiveElement);
          } else if (effectiveElement.type === 'shape') {
            drawShapeElement(ctx, effectiveElement);
          } else if (effectiveElement.type === 'barcode') {
            if (codeResult?.canvas) {
              ctx.imageSmoothingEnabled = false;
              ctx.fillStyle = '#ffffff';
              ctx.fillRect(0, 0, width, height);
              ctx.drawImage(codeResult.canvas, 0, 0, width, height);
            } else {
              drawPlaceholder(ctx, width, height, codeResult?.error ?? 'Barcode error');
            }
          } else if (effectiveElement.type === 'qr') {
            if (codeResult?.canvas) {
              ctx.imageSmoothingEnabled = false;
              ctx.fillStyle = '#ffffff';
              ctx.fillRect(0, 0, width, height);
              const side = Math.min(width, height);
              ctx.drawImage(codeResult.canvas, (width - side) / 2, (height - side) / 2, side, side);
            } else {
              drawPlaceholder(ctx, width, height, codeResult?.error ?? 'QR error');
            }
          } else if (effectiveElement.type === 'image') {
            if (ditheredImageCanvas) {
              ctx.imageSmoothingEnabled = false;
              ctx.drawImage(ditheredImageCanvas, 0, 0, width, height);
            } else {
              drawPlaceholder(ctx, width, height, 'Loading…');
            }
          }
        }}
        hitFunc={(context, shape) => {
          context.beginPath();
          context.rect(0, 0, width, height);
          context.closePath();
          context.fillStrokeShape(shape);
        }}
      />
    </Group>
  );
}

function drawPlaceholder(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  message: string
) {
  ctx.save();
  ctx.fillStyle = '#fef2f2';
  ctx.fillRect(0, 0, width, height);
  ctx.strokeStyle = '#ef4444';
  ctx.lineWidth = 1;
  ctx.strokeRect(0.5, 0.5, width - 1, height - 1);
  ctx.fillStyle = '#b91c1c';
  ctx.font = '11px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(message, width / 2, height / 2, Math.max(10, width - 8));
  ctx.restore();
}
