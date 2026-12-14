export interface WheelLikeEvent {
  deltaX: number;
  deltaY: number;
  deltaMode: number;
  ctrlKey: boolean;
  metaKey: boolean;
}

export type WheelGesture =
  | { kind: 'zoom'; factor: number }
  | { kind: 'pan'; dx: number; dy: number };

const WHEEL_ZOOM_STEP = 1.12;
const PINCH_ZOOM_SENSITIVITY = 0.01;

function isDiscreteMouseWheel(evt: WheelLikeEvent): boolean {
  if (evt.deltaMode !== 0) return true;
  if (evt.deltaX !== 0 || evt.deltaY === 0) return false;
  const absY = Math.abs(evt.deltaY);
  return Number.isInteger(evt.deltaY) && absY >= 100 && (absY % 100 === 0 || absY % 120 === 0);
}

/**
 * Distinguish trackpad pinch-zoom, trackpad 2-finger panning, and discrete mouse wheel zoom.
 * Browsers synthesize `ctrlKey: true` on trackpad pinch gestures; two-finger trackpad scrolls
 * emit horizontal deltas or smooth pixel deltas, whereas notched mouse wheels emit line mode
 * or integer multiples of 100/120 with zero deltaX.
 */
export function classifyWheelGesture(
  evt: WheelLikeEvent,
  inTouchpadSession = false
): WheelGesture {
  if (evt.ctrlKey || evt.metaKey) {
    if (evt.deltaY === 0) {
      return { kind: 'zoom', factor: 1 };
    }
    const factor =
      evt.deltaMode !== 0 || Math.abs(evt.deltaY) >= 50
        ? evt.deltaY < 0
          ? WHEEL_ZOOM_STEP
          : 1 / WHEEL_ZOOM_STEP
        : Math.exp(-evt.deltaY * PINCH_ZOOM_SENSITIVITY);
    return { kind: 'zoom', factor };
  }

  if (!inTouchpadSession && isDiscreteMouseWheel(evt)) {
    const factor = evt.deltaY < 0 ? WHEEL_ZOOM_STEP : 1 / WHEEL_ZOOM_STEP;
    return { kind: 'zoom', factor };
  }

  return {
    kind: 'pan',
    dx: -evt.deltaX,
    dy: -evt.deltaY,
  };
}
