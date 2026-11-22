import { useEffect, useMemo, useRef } from 'react';
import type { TextElement } from '@/core/schemas/label';
import {
  buildFontString,
  calculateAutoScaleFontSize,
  computeTextVerticalStart,
  measureTextBlock,
  TEXT_HORIZONTAL_PADDING,
  wrapText,
} from '@/core/rendering/textMetrics';

export interface InlineTextEditorProps {
  element: TextElement;
  stageX: number;
  stageY: number;
  zoom: number;
  onChange: (text: string) => void;
  onClose: () => void;
}

let sharedMeasureCtx: CanvasRenderingContext2D | null = null;
function getMeasureCtx(): CanvasRenderingContext2D | null {
  if (sharedMeasureCtx) return sharedMeasureCtx;
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  sharedMeasureCtx = canvas.getContext('2d');
  return sharedMeasureCtx;
}

export function InlineTextEditor({
  element,
  stageX,
  stageY,
  zoom,
  onChange,
  onClose,
}: InlineTextEditorProps) {
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);

  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.focus();
    el.select();
  }, [element.id]);

  // Compute the exact same font size and vertical offset as Konva's drawTextElement.
  const layout = useMemo(() => {
    const ctx = getMeasureCtx();
    let effectiveFontSize = element.fontSize;
    let paddingTopPx = 0;

    if (ctx) {
      effectiveFontSize = element.autoScale
        ? calculateAutoScaleFontSize(ctx, element, element.width, element.height)
        : element.fontSize;

      ctx.font = buildFontString(element, effectiveFontSize);
      const availW = Math.max(1, element.width - TEXT_HORIZONTAL_PADDING);
      const lines = wrapText(ctx, element.text, availW, element.noWrap);
      const metrics = measureTextBlock(ctx, lines, effectiveFontSize);
      const firstBaseline = computeTextVerticalStart(element.verticalAlign, element.height, metrics);
      // CSS line-box top sits roughly (lineHeight - firstAscent - lastDescent)/2 above the glyph top
      const inkTop = firstBaseline - metrics.firstAscent;
      const cssHalfLeading = Math.max(0, (metrics.lineHeight - effectiveFontSize) / 2);
      paddingTopPx = Math.max(0, (inkTop - cssHalfLeading) * zoom);
    }

    return {
      fontSizePx: Math.max(8, effectiveFontSize * zoom),
      paddingTopPx,
    };
  }, [
    element.text,
    element.width,
    element.height,
    element.autoScale,
    element.fontSize,
    element.fontFamily,
    element.fontWeight,
    element.fontStyle,
    element.noWrap,
    element.verticalAlign,
    zoom,
  ]);

  const left = stageX + element.x * zoom;
  const top = stageY + element.y * zoom;
  const width = Math.max(40, element.width * zoom);
  const height = Math.max(24, element.height * zoom);
  const padX = (TEXT_HORIZONTAL_PADDING / 2) * zoom;

  return (
    <textarea
      ref={textareaRef}
      data-testid="inline-text-editor"
      value={element.text}
      onChange={(e) => onChange(e.target.value)}
      onBlur={onClose}
      onKeyDown={(e) => {
        if (e.key === 'Escape') {
          e.preventDefault();
          onClose();
        }
        if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) {
          e.preventDefault();
          onClose();
        }
      }}
      style={{
        position: 'absolute',
        left: `${left}px`,
        top: `${top}px`,
        width: `${width}px`,
        height: `${height}px`,
        fontSize: `${layout.fontSizePx}px`,
        lineHeight: 1.2,
        paddingLeft: `${padX}px`,
        paddingRight: `${padX}px`,
        paddingTop: `${layout.paddingTopPx}px`,
        paddingBottom: 0,
        fontFamily: element.fontFamily,
        fontWeight: element.fontWeight,
        fontStyle: element.fontStyle,
        textDecoration: element.textDecoration === 'underline' ? 'underline' : 'none',
        textAlign: element.align,
        color: element.color === 'white' ? '#ffffff' : '#000000',
        backgroundColor:
          element.background === 'black' ? 'rgba(0,0,0,0.92)' : 'rgba(255,255,255,0.96)',
        transform: element.rotation ? `rotate(${element.rotation}deg)` : undefined,
        transformOrigin: 'center center',
      }}
      className="z-30 box-border border-2 border-blue-600 shadow-md outline-none resize-none overflow-hidden"
    />
  );
}
