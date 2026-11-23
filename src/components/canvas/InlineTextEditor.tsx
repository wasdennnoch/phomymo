import { useEffect, useMemo, useRef } from 'react';
import type { TextElement } from '@/core/schemas/label';
import {
  buildFontString,
  calculateAutoScaleFontSize,
  getTextMeasureContext,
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

  // Compute the exact same font size as Konva's drawTextElement. Because cap-height is ~72% of
  // CSS font-size, an auto-fitted font's CSS line-box is taller than element.height; expand the
  // textarea vertically around the element center so glyphs align without top/bottom clipping.
  const layout = useMemo(() => {
    const ctx = getTextMeasureContext();
    let effectiveFontSize = element.fontSize;
    let lineCount = Math.max(1, element.text.split('\n').length);
    let measuredWidthPx = element.width;

    if (ctx) {
      effectiveFontSize = element.autoScale
        ? calculateAutoScaleFontSize(ctx, element, element.width, element.height)
        : element.fontSize;

      ctx.font = buildFontString(element, effectiveFontSize);
      const availW = Math.max(1, element.width - TEXT_HORIZONTAL_PADDING);
      const lines = wrapText(ctx, element.text, availW, element.noWrap || element.autoWidth);
      lineCount = Math.max(1, lines.length);
      const metrics = measureTextBlock(ctx, lines, effectiveFontSize);
      measuredWidthPx = Math.max(element.width, metrics.width + TEXT_HORIZONTAL_PADDING);
    }

    const fontSizePx = Math.max(8, effectiveFontSize * zoom);
    // System fonts have OpenType ascender+descender metrics up to ~1.25x fontSize;
    // size the textarea line-box generously so Chromium never clips top/bottom glyphs.
    const lineHeightRatio = 1.25;
    const minLineBoxHeight = Math.ceil(lineCount * fontSizePx * 1.3) + 8;
    const extraWidthPx = Math.max(24, Math.ceil(fontSizePx * 0.45));

    return {
      fontSizePx,
      lineHeightRatio,
      minLineBoxHeight,
      measuredWidthPx,
      extraWidthPx,
      isSingleLine: lineCount <= 1,
    };
  }, [
    element.text,
    element.width,
    element.height,
    element.autoScale,
    element.autoWidth,
    element.fontSize,
    element.fontFamily,
    element.fontWeight,
    element.fontStyle,
    element.noWrap,
    zoom,
  ]);

  const rawWidth = Math.max(40, layout.measuredWidthPx * zoom);
  const width = rawWidth + layout.extraWidthPx;
  const boxHeight = Math.max(24, element.height * zoom);
  const height = Math.max(boxHeight, layout.minLineBoxHeight);
  const padX = (TEXT_HORIZONTAL_PADDING / 2) * zoom;

  let left = stageX + element.x * zoom;
  if (element.align === 'center') {
    left -= (width - element.width * zoom) / 2;
  } else if (element.align === 'right') {
    left -= width - element.width * zoom;
  }

  // Center vertically when CSS line-box exceeds element.height; otherwise respect verticalAlign.
  let top = stageY + element.y * zoom - (height - boxHeight) / 2;
  let paddingTopPx = 0;
  if (height === boxHeight) {
    const contentH = layout.minLineBoxHeight;
    if (element.verticalAlign === 'middle') {
      paddingTopPx = Math.max(0, (boxHeight - contentH) / 2);
    } else if (element.verticalAlign === 'bottom') {
      paddingTopPx = Math.max(0, boxHeight - contentH);
    }
    top = stageY + element.y * zoom;
  }

  const preventWrap = element.autoWidth || element.noWrap || layout.isSingleLine;

  return (
    <textarea
      ref={textareaRef}
      data-testid="inline-text-editor"
      wrap={preventWrap ? 'off' : 'soft'}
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
        lineHeight: layout.lineHeightRatio,
        whiteSpace: preventWrap ? 'pre' : 'pre-wrap',
        paddingLeft: `${padX}px`,
        paddingRight: `${padX}px`,
        paddingTop: `${paddingTopPx}px`,
        paddingBottom: 0,
        fontFamily: element.fontFamily,
        fontWeight: element.fontWeight,
        fontStyle: element.fontStyle,
        textDecoration: element.textDecoration === 'underline' ? 'underline' : 'none',
        textAlign: element.align,
        color: element.color === 'white' ? '#ffffff' : '#000000',
        backgroundColor:
          element.background === 'black' ? 'rgba(0,0,0,0.92)' : 'rgba(255,255,255,0.94)',
        transform: element.rotation ? `rotate(${element.rotation}deg)` : undefined,
        transformOrigin: 'center center',
      }}
      className="z-30 box-border border-0 outline-2 outline-blue-600 shadow-md resize-none overflow-hidden"
    />
  );
}
