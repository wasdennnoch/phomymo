import type { TextElement } from '@/core/schemas/label';

export interface TextBlockMetrics {
  width: number;
  height: number;
  firstAscent: number;
  lastDescent: number;
  lineHeight: number;
  lineCount: number;
}

export const TEXT_HORIZONTAL_PADDING = 4;
const LINE_HEIGHT_RATIO = 1.2;

export function buildFontString(
  el: Pick<TextElement, 'fontStyle' | 'fontWeight' | 'fontFamily'>,
  fontSize: number
): string {
  const style = el.fontStyle === 'italic' ? 'italic' : 'normal';
  const weight = el.fontWeight === 'bold' ? 'bold' : 'normal';
  return `${style} ${weight} ${fontSize}px ${el.fontFamily}`;
}

export function wrapText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  noWrap: boolean
): string[] {
  const paragraphs = text.split('\n');
  if (noWrap || maxWidth <= 0) {
    return paragraphs;
  }

  const lines: string[] = [];
  for (const paragraph of paragraphs) {
    if (paragraph === '') {
      lines.push('');
      continue;
    }

    const words = paragraph.split(' ');
    let currentLine: string | null = null;

    for (const word of words) {
      const candidate: string = currentLine === null ? word : `${currentLine} ${word}`;
      if (ctx.measureText(candidate).width <= maxWidth) {
        currentLine = candidate;
      } else if (currentLine === null || currentLine.trim() === '') {
        // Keep leading spaces attached to the first word instead of emitting a blank line.
        currentLine = candidate;
      } else {
        lines.push(currentLine);
        currentLine = word;
      }
    }
    if (currentLine !== null) {
      lines.push(currentLine);
    }
  }

  return lines.length > 0 ? lines : [''];
}

export function measureTextBlock(
  ctx: CanvasRenderingContext2D,
  lines: string[],
  fontSize: number
): TextBlockMetrics {
  const lineHeight = fontSize * LINE_HEIGHT_RATIO;
  const safeLines = lines.length > 0 ? lines : [''];

  ctx.textBaseline = 'alphabetic';

  let maxWidth = 0;
  let firstAscent = fontSize * 0.72;
  let lastDescent = fontSize * 0.2;

  for (let i = 0; i < safeLines.length; i++) {
    const line = safeLines[i];
    const m = ctx.measureText(line || ' ');
    if (m.width > maxWidth) {
      maxWidth = m.width;
    }

    if (i === 0 && typeof m.actualBoundingBoxAscent === 'number' && m.actualBoundingBoxAscent > 0) {
      firstAscent = m.actualBoundingBoxAscent;
    }
    if (i === safeLines.length - 1 && typeof m.actualBoundingBoxDescent === 'number') {
      lastDescent = Math.max(0, m.actualBoundingBoxDescent);
    }
  }

  const height = (safeLines.length - 1) * lineHeight + firstAscent + lastDescent;
  return {
    width: maxWidth,
    height,
    firstAscent,
    lastDescent,
    lineHeight,
    lineCount: safeLines.length,
  };
}

/**
 * Compute the alphabetic baseline Y coordinate of the first line so ink bounds
 * are vertically aligned symmetrically inside [0, boxHeight].
 */
export function computeTextVerticalStart(
  verticalAlign: TextElement['verticalAlign'],
  boxHeight: number,
  metrics: TextBlockMetrics
): number {
  if (verticalAlign === 'top') {
    return metrics.firstAscent;
  }
  if (verticalAlign === 'bottom') {
    return boxHeight - metrics.height + metrics.firstAscent;
  }
  return (boxHeight - metrics.height) / 2 + metrics.firstAscent;
}

/**
 * Binary-search the largest font size whose rendered glyph ink fits inside the box.
 * Uses zero vertical padding so auto-fitted text can fill the entire label height.
 */
export function calculateAutoScaleFontSize(
  ctx: CanvasRenderingContext2D,
  el: Pick<TextElement, 'text' | 'fontStyle' | 'fontWeight' | 'fontFamily' | 'noWrap'>,
  boxWidth: number,
  boxHeight: number
): number {
  const availableWidth = Math.max(1, boxWidth - TEXT_HORIZONTAL_PADDING);
  const availableHeight = Math.max(1, boxHeight);

  if (!el.text.trim()) {
    return Math.max(6, Math.round(availableHeight * 0.8));
  }

  let low = 6;
  // Cap height is ~72% of CSS font-size, so filling boxHeight requires fontSize > boxHeight.
  let high = Math.max(200, Math.ceil(availableHeight * 2));
  let best = low;

  while (low <= high) {
    const mid = Math.floor((low + high) / 2);
    ctx.font = buildFontString(el, mid);
    const lines = wrapText(ctx, el.text, availableWidth, el.noWrap);
    const metrics = measureTextBlock(ctx, lines, mid);

    if (metrics.width <= availableWidth && metrics.height <= availableHeight) {
      best = mid;
      low = mid + 1;
    } else {
      high = mid - 1;
    }
  }

  return best;
}

/**
 * Compute the snug width needed to fit a text element's content without wasted horizontal space.
 * When autoScale is enabled, picks the largest font size that fits boxHeight first (wrapping
 * only on explicit newlines), then measures the resulting text width.
 */
export function calculateAutoTextWidth(
  ctx: CanvasRenderingContext2D,
  el: Pick<
    TextElement,
    'text' | 'fontSize' | 'fontStyle' | 'fontWeight' | 'fontFamily' | 'autoScale'
  >,
  boxHeight: number,
  minWidth = 32
): number {
  const lines = el.text.split('\n');
  const hasContent = el.text.trim().length > 0;
  if (!hasContent) {
    return Math.max(minWidth, 48);
  }

  let fontSize = el.fontSize;
  if (el.autoScale) {
    const availableHeight = Math.max(1, boxHeight);
    let low = 6;
    let high = Math.max(200, Math.ceil(availableHeight * 2));
    let best = low;
    while (low <= high) {
      const mid = Math.floor((low + high) / 2);
      ctx.font = buildFontString(el, mid);
      const metrics = measureTextBlock(ctx, lines, mid);
      if (metrics.height <= availableHeight) {
        best = mid;
        low = mid + 1;
      } else {
        high = mid - 1;
      }
    }
    fontSize = best;
  }

  ctx.font = buildFontString(el, fontSize);
  const metrics = measureTextBlock(ctx, lines, fontSize);
  return Math.max(minWidth, Math.ceil(metrics.width + TEXT_HORIZONTAL_PADDING + 2));
}

let sharedTextMeasureCtx: CanvasRenderingContext2D | null = null;
let didInitTextMeasureCtx = false;
export function getTextMeasureContext(): CanvasRenderingContext2D | null {
  if (didInitTextMeasureCtx) return sharedTextMeasureCtx;
  didInitTextMeasureCtx = true;
  if (typeof document === 'undefined') return null;
  try {
    const canvas = document.createElement('canvas');
    sharedTextMeasureCtx = canvas.getContext('2d');
  } catch {
    return null;
  }
  return sharedTextMeasureCtx;
}

export function getEffectiveTextFontSize(el: TextElement): number {
  if (!el.autoScale) return el.fontSize;
  const ctx = getTextMeasureContext();
  if (!ctx) return el.fontSize;
  return calculateAutoScaleFontSize(ctx, el, el.width, el.height);
}

/**
 * Shared text renderer used by both the interactive Konva canvas and the 203 DPI
 * thermal print rasterizer so preview and printed output match pixel-for-pixel.
 */
export function drawTextElement(
  ctx: CanvasRenderingContext2D,
  el: TextElement
): { effectiveFontSize: number } {
  const { width, height } = el;
  const effectiveFontSize = el.autoScale
    ? calculateAutoScaleFontSize(ctx, el, width, height)
    : el.fontSize;

  ctx.save();

  if (el.background === 'white' || el.background === 'black') {
    ctx.fillStyle = el.background === 'black' ? '#000000' : '#ffffff';
    ctx.fillRect(0, 0, width, height);
  }

  if (el.clipOverflow) {
    ctx.beginPath();
    ctx.rect(0, 0, width, height);
    ctx.clip();
  }

  ctx.font = buildFontString(el, effectiveFontSize);
  ctx.fillStyle = el.color === 'white' ? '#ffffff' : '#000000';
  ctx.textBaseline = 'alphabetic';

  const padX = TEXT_HORIZONTAL_PADDING / 2;
  const availableWidth = Math.max(1, width - TEXT_HORIZONTAL_PADDING);
  const lines = wrapText(ctx, el.text, availableWidth, el.noWrap);
  const metrics = measureTextBlock(ctx, lines, effectiveFontSize);
  const startY = computeTextVerticalStart(el.verticalAlign, height, metrics);

  ctx.textAlign = el.align;
  let anchorX = padX;
  if (el.align === 'center') {
    anchorX = width / 2;
  } else if (el.align === 'right') {
    anchorX = width - padX;
  }

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const baselineY = startY + i * metrics.lineHeight;
    ctx.fillText(line, anchorX, baselineY);

    if (el.textDecoration === 'underline' && line.length > 0) {
      const lineWidth = ctx.measureText(line).width;
      let ulX = anchorX;
      if (el.align === 'center') {
        ulX = anchorX - lineWidth / 2;
      } else if (el.align === 'right') {
        ulX = anchorX - lineWidth;
      }
      const ulThickness = Math.max(1, Math.round(effectiveFontSize / 16));
      const ulY = baselineY + Math.max(1, Math.round(effectiveFontSize * 0.1));
      ctx.fillRect(ulX, ulY, lineWidth, ulThickness);
    }
  }

  ctx.restore();
  return { effectiveFontSize };
}
