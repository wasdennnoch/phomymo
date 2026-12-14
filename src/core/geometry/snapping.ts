import { LABEL_LIMITS, PX_PER_MM, type LabelElement, type LabelSize } from '@/core/schemas/label';

export type NewElementPlacement = 'auto' | 'right' | 'below' | 'center';

export const SNAP_THRESHOLD = 6;
export const DEFAULT_CONTINUOUS_WIDTH_MM = 40;

export interface Bounds {
  left: number;
  top: number;
  right: number;
  bottom: number;
  centerX: number;
  centerY: number;
  width: number;
  height: number;
}

export interface AlignmentGuide {
  type: 'vertical' | 'horizontal';
  position: number;
}

export type ResizeHandle = 'nw' | 'n' | 'ne' | 'e' | 'se' | 's' | 'sw' | 'w';

export function getElementBounds(
  el: Pick<LabelElement, 'x' | 'y' | 'width' | 'height' | 'rotation'>
): Bounds {
  const cx = el.x + el.width / 2;
  const cy = el.y + el.height / 2;
  const rad = ((el.rotation || 0) * Math.PI) / 180;

  if (rad === 0) {
    return {
      left: el.x,
      top: el.y,
      right: el.x + el.width,
      bottom: el.y + el.height,
      centerX: cx,
      centerY: cy,
      width: el.width,
      height: el.height,
    };
  }

  const cos = Math.abs(Math.cos(rad));
  const sin = Math.abs(Math.sin(rad));
  const halfW = (el.width * cos + el.height * sin) / 2;
  const halfH = (el.width * sin + el.height * cos) / 2;

  return {
    left: cx - halfW,
    top: cy - halfH,
    right: cx + halfW,
    bottom: cy + halfH,
    centerX: cx,
    centerY: cy,
    width: halfW * 2,
    height: halfH * 2,
  };
}

export function getMultiElementBounds(elements: LabelElement[]): Bounds | null {
  if (elements.length === 0) return null;

  let left = Infinity;
  let top = Infinity;
  let right = -Infinity;
  let bottom = -Infinity;

  for (const el of elements) {
    const b = getElementBounds(el);
    if (b.left < left) left = b.left;
    if (b.top < top) top = b.top;
    if (b.right > right) right = b.right;
    if (b.bottom > bottom) bottom = b.bottom;
  }

  return {
    left,
    top,
    right,
    bottom,
    centerX: (left + right) / 2,
    centerY: (top + bottom) / 2,
    width: right - left,
    height: bottom - top,
  };
}

/**
 * Place newly added elements flush with the right edge of the rightmost item (or 0 when empty).
 */
export function getNextElementX(elements: LabelElement[]): number {
  if (elements.length === 0) return 0;
  let maxRight = 0;
  for (const el of elements) {
    const right = getElementBounds(el).right;
    if (right > maxRight) {
      maxRight = right;
    }
  }
  return Math.max(0, Math.round(maxRight));
}

export function getNextElementY(elements: LabelElement[]): number {
  if (elements.length === 0) return 0;
  let maxBottom = 0;
  for (const el of elements) {
    const bottom = getElementBounds(el).bottom;
    if (bottom > maxBottom) {
      maxBottom = bottom;
    }
  }
  return Math.max(0, Math.round(maxBottom));
}

export function resolveEffectivePlacement(
  placement: NewElementPlacement,
  labelSize: LabelSize
): Exclude<NewElementPlacement, 'auto'> {
  if (placement !== 'auto') return placement;
  return labelSize.autoWidth || labelSize.heightMm <= 16 ? 'right' : 'below';
}

export function getNextElementPosition(params: {
  elements: LabelElement[];
  width: number;
  height: number;
  labelSize: LabelSize;
  placement: NewElementPlacement;
}): { x: number; y: number } {
  const { elements, width, height, labelSize, placement } = params;
  const labelWidthPx = labelSize.widthMm * PX_PER_MM;
  const labelHeightPx = labelSize.heightMm * PX_PER_MM;
  const effective = resolveEffectivePlacement(placement, labelSize);

  if (effective === 'right') {
    return {
      x: getNextElementX(elements),
      y: Math.max(0, Math.round((labelHeightPx - height) / 2)),
    };
  }

  if (effective === 'below') {
    return {
      x: Math.max(0, Math.round((labelWidthPx - width) / 2)),
      y: getNextElementY(elements),
    };
  }

  return {
    x: Math.max(0, Math.round((labelWidthPx - width) / 2)),
    y: Math.max(0, Math.round((labelHeightPx - height) / 2)),
  };
}

export function calculateAutoWidthMm(
  elements: LabelElement[],
  minWidthMm = LABEL_LIMITS.minWidthMm,
  maxWidthMm = LABEL_LIMITS.maxWidthMm
): number {
  if (elements.length === 0) {
    return DEFAULT_CONTINUOUS_WIDTH_MM;
  }
  let maxRight = 0;
  for (const el of elements) {
    const right = getElementBounds(el).right;
    if (right > maxRight) {
      maxRight = right;
    }
  }
  const mm = Math.ceil(maxRight / PX_PER_MM);
  return Math.max(minWidthMm, Math.min(maxWidthMm, mm));
}

function collectSnapTargets(
  elements: LabelElement[],
  excludeIds: Set<string>,
  labelWidth: number,
  labelHeight: number,
  autoWidth: boolean
): { xTargets: number[]; yTargets: number[] } {
  // Omit dynamic right/center label edges in Continuous auto-width mode so resizing rightward doesn't ratchet.
  const xTargets = autoWidth ? [0] : [0, labelWidth / 2, labelWidth];
  const yTargets = [0, labelHeight / 2, labelHeight];

  for (const el of elements) {
    if (excludeIds.has(el.id)) continue;
    const b = getElementBounds(el);
    xTargets.push(b.left, b.centerX, b.right);
    yTargets.push(b.top, b.centerY, b.bottom);
  }

  return { xTargets, yTargets };
}

function findClosestTarget(value: number, targets: number[], threshold: number): number | null {
  let best: number | null = null;
  let bestDist = threshold + 1;
  for (const t of targets) {
    const d = Math.abs(value - t);
    if (d <= threshold && d < bestDist) {
      bestDist = d;
      best = t;
    }
  }
  return best;
}

export interface MoveSnapInput {
  x: number;
  y: number;
  width: number;
  height: number;
  excludeIds: string[];
  elements: LabelElement[];
  labelWidth: number;
  labelHeight: number;
  autoWidth: boolean;
  threshold?: number;
}

export function detectMoveSnap(input: MoveSnapInput): {
  x: number;
  y: number;
  guides: AlignmentGuide[];
} {
  const threshold = input.threshold ?? SNAP_THRESHOLD;
  const { xTargets, yTargets } = collectSnapTargets(
    input.elements,
    new Set(input.excludeIds),
    input.labelWidth,
    input.labelHeight,
    input.autoWidth
  );

  const guides: AlignmentGuide[] = [];
  let snappedX = input.x;
  let snappedY = input.y;

  const xCandidates = [
    { pos: input.x, offset: 0 },
    { pos: input.x + input.width / 2, offset: -input.width / 2 },
    { pos: input.x + input.width, offset: -input.width },
  ];

  let bestXDist = threshold + 1;
  let bestXSnap: { newX: number; guide: number } | null = null;
  for (const cand of xCandidates) {
    const target = findClosestTarget(cand.pos, xTargets, threshold);
    if (target !== null) {
      const dist = Math.abs(cand.pos - target);
      if (dist < bestXDist) {
        bestXDist = dist;
        bestXSnap = { newX: target + cand.offset, guide: target };
      }
    }
  }
  if (bestXSnap) {
    snappedX = bestXSnap.newX;
    guides.push({ type: 'vertical', position: bestXSnap.guide });
  }

  const yCandidates = [
    { pos: input.y, offset: 0 },
    { pos: input.y + input.height / 2, offset: -input.height / 2 },
    { pos: input.y + input.height, offset: -input.height },
  ];

  let bestYDist = threshold + 1;
  let bestYSnap: { newY: number; guide: number } | null = null;
  for (const cand of yCandidates) {
    const target = findClosestTarget(cand.pos, yTargets, threshold);
    if (target !== null) {
      const dist = Math.abs(cand.pos - target);
      if (dist < bestYDist) {
        bestYDist = dist;
        bestYSnap = { newY: target + cand.offset, guide: target };
      }
    }
  }
  if (bestYSnap) {
    snappedY = bestYSnap.newY;
    guides.push({ type: 'horizontal', position: bestYSnap.guide });
  }

  return { x: snappedX, y: snappedY, guides };
}

export interface ResizeSnapInput {
  x: number;
  y: number;
  width: number;
  height: number;
  handle: ResizeHandle;
  excludeIds: string[];
  elements: LabelElement[];
  labelWidth: number;
  labelHeight: number;
  autoWidth: boolean;
  minWidth: number;
  minHeight: number;
  lockAspectRatio?: boolean;
  aspectRatio?: number;
  threshold?: number;
}

export function detectResizeSnap(input: ResizeSnapInput): {
  x: number;
  y: number;
  width: number;
  height: number;
  guides: AlignmentGuide[];
} {
  const threshold = input.threshold ?? SNAP_THRESHOLD;
  const { xTargets, yTargets } = collectSnapTargets(
    input.elements,
    new Set(input.excludeIds),
    input.labelWidth,
    input.labelHeight,
    input.autoWidth
  );

  let left = input.x;
  let right = input.x + input.width;
  let top = input.y;
  let bottom = input.y + input.height;

  const movingLeft = input.handle.includes('w');
  const movingRight = input.handle.includes('e');
  const movingTop = input.handle.includes('n');
  const movingBottom = input.handle.includes('s');

  const guides: AlignmentGuide[] = [];
  let snappedX = false;
  let snappedY = false;

  if (movingLeft) {
    const target = findClosestTarget(left, xTargets, threshold);
    if (target !== null && right - target >= input.minWidth) {
      left = target;
      snappedX = true;
      guides.push({ type: 'vertical', position: target });
    }
  } else if (movingRight) {
    const target = findClosestTarget(right, xTargets, threshold);
    if (target !== null && target - left >= input.minWidth) {
      right = target;
      snappedX = true;
      guides.push({ type: 'vertical', position: target });
    }
  }

  if (movingTop) {
    const target = findClosestTarget(top, yTargets, threshold);
    if (target !== null && bottom - target >= input.minHeight) {
      top = target;
      snappedY = true;
      guides.push({ type: 'horizontal', position: target });
    }
  } else if (movingBottom) {
    const target = findClosestTarget(bottom, yTargets, threshold);
    if (target !== null && target - top >= input.minHeight) {
      bottom = target;
      snappedY = true;
      guides.push({ type: 'horizontal', position: target });
    }
  }

  let width = Math.max(input.minWidth, right - left);
  let height = Math.max(input.minHeight, bottom - top);

  if (input.lockAspectRatio && input.aspectRatio && input.aspectRatio > 0) {
    const ar = input.aspectRatio;
    const isCorner = (movingLeft || movingRight) && (movingTop || movingBottom);
    if (isCorner) {
      if (snappedY && !snappedX) {
        const newWidth = Math.max(input.minWidth, height * ar);
        if (movingLeft) left = right - newWidth;
        width = newWidth;
      } else {
        const newHeight = Math.max(input.minHeight, width / ar);
        if (movingTop) top = bottom - newHeight;
        height = newHeight;
      }
    }
  }

  return { x: left, y: top, width, height, guides };
}

export interface ClampBoundsInput {
  x: number;
  y: number;
  width: number;
  height: number;
  rotation?: number;
  labelWidth: number;
  labelHeight: number;
  autoWidth: boolean;
  minWidth?: number;
  minHeight?: number;
}

/**
 * Clamp element geometry inside the label area.
 * - Unrotated elements stay within [0, labelHeight] vertically and >= 0 horizontally
 *   (right edge is unrestricted up to maxWidthMm in Continuous auto-width mode).
 * - Rotated elements clamp their center point so empty bounding-box corners can
 *   intentionally extend past edges during rotation.
 */
export function clampElementToBounds(input: ClampBoundsInput): {
  x: number;
  y: number;
  width: number;
  height: number;
} {
  const maxContinuousPx = LABEL_LIMITS.maxWidthMm * PX_PER_MM;
  const rotation = (((input.rotation ?? 0) % 360) + 360) % 360;
  const isRotated = rotation >= 0.5 && rotation <= 359.5;

  if (isRotated) {
    let cx = input.x + input.width / 2;
    let cy = input.y + input.height / 2;
    const maxCx = input.autoWidth ? maxContinuousPx : input.labelWidth;
    cx = Math.max(0, Math.min(maxCx, cx));
    cy = Math.max(0, Math.min(input.labelHeight, cy));
    return {
      x: cx - input.width / 2,
      y: cy - input.height / 2,
      width: input.width,
      height: input.height,
    };
  }

  const maxW = input.autoWidth ? maxContinuousPx : input.labelWidth;
  const minW = Math.min(input.minWidth ?? 1, maxW);
  const minH = Math.min(input.minHeight ?? 1, input.labelHeight);

  const width = Math.max(minW, Math.min(maxW, input.width));
  const height = Math.max(minH, Math.min(input.labelHeight, input.height));

  const x = Math.max(0, Math.min(Math.max(0, maxW - width), input.x));
  const y = Math.max(0, Math.min(Math.max(0, input.labelHeight - height), input.y));

  return { x, y, width, height };
}
