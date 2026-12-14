import { describe, expect, it } from 'vitest';
import { classifyWheelGesture } from '../geometry/wheel';

describe('classifyWheelGesture', () => {
  it('treats trackpad pinch (ctrlKey + small pixel deltaY) as smooth zoom', () => {
    const zoomIn = classifyWheelGesture({
      deltaX: 0,
      deltaY: -10,
      deltaMode: 0,
      ctrlKey: true,
      metaKey: false,
    });
    expect(zoomIn.kind).toBe('zoom');
    if (zoomIn.kind === 'zoom') {
      expect(zoomIn.factor).toBeCloseTo(Math.exp(0.1), 5);
    }

    const zoomOut = classifyWheelGesture({
      deltaX: 0,
      deltaY: 12,
      deltaMode: 0,
      ctrlKey: true,
      metaKey: false,
    });
    expect(zoomOut.kind).toBe('zoom');
    if (zoomOut.kind === 'zoom') {
      expect(zoomOut.factor).toBeLessThan(1);
    }
  });

  it('treats discrete mouse wheel ticks (100/120px or line mode) as zoom', () => {
    expect(
      classifyWheelGesture({ deltaX: 0, deltaY: -120, deltaMode: 0, ctrlKey: false, metaKey: false })
    ).toEqual({ kind: 'zoom', factor: 1.12 });

    expect(
      classifyWheelGesture({ deltaX: 0, deltaY: 100, deltaMode: 0, ctrlKey: false, metaKey: false })
    ).toEqual({ kind: 'zoom', factor: 1 / 1.12 });

    expect(
      classifyWheelGesture({ deltaX: 0, deltaY: -3, deltaMode: 1, ctrlKey: false, metaKey: false })
    ).toEqual({ kind: 'zoom', factor: 1.12 });
  });

  it('treats two-finger trackpad swipes (horizontal or smooth vertical) as pan', () => {
    expect(
      classifyWheelGesture({ deltaX: 18, deltaY: -6, deltaMode: 0, ctrlKey: false, metaKey: false })
    ).toEqual({ kind: 'pan', dx: -18, dy: 6 });

    expect(
      classifyWheelGesture({ deltaX: 0, deltaY: 14, deltaMode: 0, ctrlKey: false, metaKey: false })
    ).toEqual({ kind: 'pan', dx: -0, dy: -14 });
  });

  it('keeps panning during an active touchpad session even if a vertical frame hits 100px', () => {
    expect(
      classifyWheelGesture(
        { deltaX: 0, deltaY: 100, deltaMode: 0, ctrlKey: false, metaKey: false },
        true
      )
    ).toEqual({ kind: 'pan', dx: -0, dy: -100 });
  });
});
